using System.Collections;
using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json;
using MediaBrowser.Common.Plugins;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>
/// Sonarr and Radarr look at the download program once a minute. While somebody has a page open that waits for a
/// download, they are asked to look every few seconds. Without anybody waiting only new files are asked for.
/// </summary>
public sealed class Watcher(IPluginManager plugins, Library library, Second second, ILogger<Watcher> logger) : BackgroundService
{
    private static readonly Guid Enhanced = new("f69e946a-4b3c-4e9a-8f0a-8d7c1b2c4d9b");
    private static readonly TimeSpan Tick = TimeSpan.FromMilliseconds(500);
    /// <summary>At least this long between two looks, however many ask. The pages set the pace: they ask less often the longer it takes.</summary>
    private static readonly TimeSpan Rest = TimeSpan.FromMilliseconds(1500);
    private static readonly TimeSpan Alone = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan Interest = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan Stale = TimeSpan.FromSeconds(30);
    private readonly HttpClient _http = new(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(5) }) { Timeout = TimeSpan.FromSeconds(15) };
    /// <summary>A search asks every indexer, which can take minutes.</summary>
    private readonly HttpClient _slow = new() { Timeout = TimeSpan.FromMinutes(4) };
    private readonly Dictionary<string, Service> _services = [];
    private long _asked = -(long)Interest.TotalMilliseconds, _library;
    private volatile bool _on;
    /// <summary>The keys that the second Seerr uses. Asked for beside everything else, so that nothing waits when it is down.</summary>
    private Task<HashSet<string>>? _others;
    private long _othersAt = long.MinValue / 2;
    private volatile IReadOnlyList<Download> _downloads = [];
    private volatile IReadOnlyList<Search> _searches = [];
    /// <summary>The titles that pages wait for: when each was asked for first and last.</summary>
    private readonly ConcurrentDictionary<string, (long First, long Last)> _titles = new();

    /// <summary>Every Sonarr and Radarr there is.</summary>
    internal IReadOnlyList<Service> Services { get; private set; } = [];

    private bool Watched => Environment.TickCount64 - Interlocked.Read(ref _asked) < Interest.TotalMilliseconds;

    /// <summary>A page asks for news, which also says that somebody is waiting.</summary>
    internal News Ask(HashSet<string> titles)
    {
        var now = Environment.TickCount64;
        foreach (var title in titles.Where(t => int.TryParse(t.AsSpan(t.IndexOf(':') + 1), out var n) && n > 0)) _titles.AddOrUpdate(title, (now, now), (_, t) => (now - t.Last > 300_000 ? now : t.First, now));
        Interlocked.Exchange(ref _asked, now);
        bool Wanted(string source, int id) => titles.Contains((source == "Sonarr" ? "tv:" : "movie:") + id);
        return new(_on, Interlocked.Read(ref _library), _downloads.Where(d => Wanted(d.Source, d.TmdbId)).ToList(), _searches.Where(s => Wanted(s.Source, s.TmdbId)).ToList());
    }

    public override void Dispose()
    {
        _http.Dispose();
        _slow.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Tick);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
            {
                try
                {
                    Refresh();
                    if (Watched && _others is not { IsCompleted: false } && Environment.TickCount64 - _othersAt > 60_000)
                    {
                        _othersAt = Environment.TickCount64;
                        var last = _others is { IsCompletedSuccessfully: true } ? _others.Result : null;
                        var next = second.ServicesAsync(stoppingToken);
                        /* (The first time there is nothing better than to wait a moment) */
                        if (last == null) await Task.WhenAny(next, Task.Delay(3000, stoppingToken)).ConfigureAwait(false);
                        _others = next;
                    }

                    foreach (var service in _services.Values)
                    {
                        if (service.Work is { IsCompleted: false }) continue;
                        /* Somebody has asked since the last look */
                        var gap = Watched && Interlocked.Read(ref _asked) > service.Began ? Rest : Alone;
                        if (service.Failures > 0) gap = TimeSpan.FromSeconds(Math.Min(300, 10 * Math.Pow(2, service.Failures)));
                        if (Environment.TickCount64 - service.Ended >= gap.TotalMilliseconds) service.Work = LookAsync(service, Watched, stoppingToken);
                    }

                    _downloads = _services.Values.SelectMany(s => s.Downloads).ToList();
                    _searches = _services.Values.SelectMany(s => s.Searches).ToList();
                    foreach (var old in _titles.Where(t => Environment.TickCount64 - t.Value.Last > 600_000).ToArray()) _titles.TryRemove(old);
                    /* Right after somebody came the downloads are from before, until they have been asked for */
                    _on = _services.Count > 0 && _services.Values.All(s => s.Failures == 0 && Environment.TickCount64 - s.Read < Stale.TotalMilliseconds);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    logger.LogWarning(e, "Quick Updates: a look at the settings failed");
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    /// <summary>The services as Jellyfin Enhanced has them now.</summary>
    private void Refresh()
    {
        var config = (plugins.GetPlugin(Enhanced)?.Instance as IHasPluginConfiguration)?.Configuration;
        var now = new HashSet<string>();
        foreach (var kind in new[] { "Sonarr", "Radarr" })
        {
            if (config?.GetType().GetMethod($"GetEnabled{kind}Instances", Type.EmptyTypes)?.Invoke(config, null) is not IEnumerable list) continue;
            foreach (var one in list)
            {
                string Read(string name) => (one.GetType().GetProperty(name)?.GetValue(one) as string)?.Trim() ?? string.Empty;
                var (url, key, maps) = (Read("Url").TrimEnd('/'), Read("ApiKey"), Read("PathMappings"));
                if (key.Length == 0 || !Uri.TryCreate(url, UriKind.Absolute, out var address) || address.Scheme is not ("http" or "https")) continue;
                var id = $"{kind}\n{url}\n{key}\n{maps}\n{Read("Name")}";
                if (now.Add(id) && !_services.ContainsKey(id)) _services[id] = new(kind, Read("Name"), url, key, maps);
            }
        }

        foreach (var id in _services.Keys.Where(k => !now.Contains(k)).ToArray()) _services.Remove(id);
        if (Services.Count != _services.Count || !Services.SequenceEqual(_services.Values)) Services = _services.Values.ToList();
    }

    private async Task LookAsync(Service service, bool watched, CancellationToken ct)
    {
        service.Began = Environment.TickCount64;
        try
        {
            /* The searches first: what one of them has found is in the queue or the history by then, and does not count as not found */
            var searches = watched ? await SeekAsync(service, ct).ConfigureAwait(false) : null;
            if (watched) await QueueAsync(service, ct).ConfigureAwait(false);
            await FilesAsync(service, ct).ConfigureAwait(false);
            if (searches != null) service.Searches = searches.Select(s => s.State == "none" && service.Grabbed.TryGetValue(s.TmdbId, out var at) && Environment.TickCount64 - at < 60_000 ? s with { State = "searching" } : s).ToList();
            service.Failures = 0;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
        {
            if (ct.IsCancellationRequested) return;
            if (service.Failures++ == 0) logger.LogWarning("Quick Updates: {Kind} at {Url} did not answer as expected: {Reason}", service.Kind, service.Url, e.Message);
            if (service.Failures > 10) service.Failures = 10;
        }
        finally
        {
            service.Ended = Environment.TickCount64;
        }
    }

    internal async Task<JsonElement> SendAsync(Service service, HttpMethod method, string path, object? body, CancellationToken ct, bool slow = false)
    {
        using var ask = new HttpRequestMessage(method, service.Url + "/api/v3/" + path);
        ask.Headers.Add("X-Api-Key", service.Key);
        if (body != null) ask.Content = JsonContent.Create(body);
        using var answer = await (slow ? _slow : _http).SendAsync(ask, ct).ConfigureAwait(false);
        answer.EnsureSuccessStatusCode();
        var text = await answer.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        return text.Length > 0 ? JsonSerializer.Deserialize<JsonElement>(text) : default;
    }

    /// <summary>For each title that somebody waits for: whether it is being looked for, was not found, or is not out yet.</summary>
    private async Task<IReadOnlyList<Search>> SeekAsync(Service service, CancellationToken ct)
    {
        try
        {
            var (show, now) = (service.Kind == "Sonarr", Environment.TickCount64);
            var prefix = show ? "tv:" : "movie:";
            var wanted = _titles.Where(t => now - t.Value.Last < Interest.TotalMilliseconds && t.Key.StartsWith(prefix, StringComparison.Ordinal) && int.TryParse(t.Key.AsSpan(prefix.Length), out _))
                .Select(t => (Id: int.Parse(t.Key.AsSpan(prefix.Length), System.Globalization.CultureInfo.InvariantCulture), t.Value.First)).Take(200).ToArray();
            if (wanted.Length == 0) return [];
            var others = _others is { IsCompletedSuccessfully: true } && _others.Result.Contains(service.Key);
            /* Searches that run or stand in line. They say which films or which show they are for */
            var busy = new HashSet<int>();
            var commands = await SendAsync(service, HttpMethod.Get, "command", null, ct).ConfigureAwait(false);
            foreach (var c in commands.EnumerateArray())
            {
                if (!Text(c, "name").EndsWith("Search", StringComparison.Ordinal) || Text(c, "status") is not ("queued" or "started") || !c.TryGetProperty("body", out var body)) continue;
                if (show) { if (Number(body, "seriesId") is { } one) busy.Add(one); }
                else if (body.TryGetProperty("movieIds", out var ids) && ids.ValueKind == JsonValueKind.Array) busy.UnionWith(ids.EnumerateArray().Where(i => i.ValueKind == JsonValueKind.Number).Select(i => i.GetInt32()));
            }

            var found = new List<Search>();
            foreach (var (id, first) in wanted)
            {
                service.Sought.TryGetValue(id, out var last);
                var ended = last != null && last.Busy && !busy.Contains(last.Own);
                /* What is settled is asked again once a minute. Something new has to get here from Seerr first */
                var wait = last == null || ended || last.State == "searching" ? 0 : last.State == "unknown" && now - first < 120_000 ? 3_000 : 60_000;
                if (last is { Busy: false, Own: > 0 } && busy.Contains(last.Own)) last = last with { State = "searching", Busy = true };
                else if (last is not { Busy: true } || ended)
                {
                    if (last == null || now - last.At >= wait) last = await TitleAsync(service, id, busy, ct).ConfigureAwait(false);
                }

                service.Sought[id] = last!;
                found.Add(new(service.Kind, id, last!.State, last.Date, others));
            }

            foreach (var old in service.Sought.Keys.Where(k => !_titles.ContainsKey(prefix + k)).ToArray()) service.Sought.Remove(old);
            return found;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            /* The rest matters more */
            logger.LogDebug("Quick Updates: {Kind} at {Url} did not say what it is looking for: {Reason}", service.Kind, service.Url, e.Message);
            return [];
        }
    }

    private async Task<Sought> TitleAsync(Service service, int id, HashSet<int> busy, CancellationToken ct)
    {
        var (show, now, clock) = (service.Kind == "Sonarr", Environment.TickCount64, DateTime.UtcNow);
        JsonElement title = default;
        if (!show) title = (await SendAsync(service, HttpMethod.Get, "movie?tmdbId=" + id, null, ct).ConfigureAwait(false)).EnumerateArray().FirstOrDefault();
        else
        {
            /* Sonarr can't be asked by this number: the whole list, kept for a while */
            if (service.Shows == null || (now - service.ShowsAt > 5_000 && !service.Shows.ContainsKey(id)) || now - service.ShowsAt > 600_000)
            {
                var all = await SendAsync(service, HttpMethod.Get, "series", null, ct).ConfigureAwait(false);
                service.Shows = all.EnumerateArray().Where(x => Number(x, "tmdbId") is > 0 && Number(x, "id") is > 0).GroupBy(x => Number(x, "tmdbId")!.Value).ToDictionary(g => g.Key, g => (Number(g.First(), "id")!.Value, Date(g.First(), "added")));
                service.ShowsAt = now;
            }
        }

        var (own, added) = show ? service.Shows!.GetValueOrDefault(id) : (Number(title, "id") ?? 0, Date(title, "added"));
        if (own <= 0) return new(0, "unknown", null, false, now);
        if (busy.Contains(own)) return new(own, "searching", null, true, now);
        /* Just added: its search comes in a moment */
        var open = clock - (added ?? DateTime.MinValue) < TimeSpan.FromMinutes(1) ? "searching" : "none";
        if (!show)
        {
            if (title.TryGetProperty("hasFile", out var has) && has.ValueKind == JsonValueKind.True) return new(own, "landed", null, false, now);
            if (title.TryGetProperty("isAvailable", out var can) && can.ValueKind == JsonValueKind.False)
                return new(own, "soon", new[] { Date(title, "digitalRelease"), Date(title, "physicalRelease") }.Where(d => d > clock).Min(), false, now);
            return new(own, Date(title, "lastSearchTime") != null ? "none" : open, null, false, now);
        }

        var episodes = (await SendAsync(service, HttpMethod.Get, "episode?seriesId=" + own, null, ct).ConfigureAwait(false)).EnumerateArray().ToArray();
        var files = episodes.Any(e => e.TryGetProperty("hasFile", out var f) && f.ValueKind == JsonValueKind.True);
        episodes = episodes.Where(e => e.TryGetProperty("monitored", out var m) && m.ValueKind == JsonValueKind.True && !(e.TryGetProperty("hasFile", out var f) && f.ValueKind == JsonValueKind.True)).ToArray();
        var missing = episodes.Where(e => Date(e, "airDateUtc") <= clock).ToArray();
        if (missing.Length > 0) return new(own, missing.Any(e => Date(e, "lastSearchTime") != null) ? "none" : open, null, false, now);
        /* Nothing that is out is missing. Without any episode Sonarr is still reading about it */
        var next = episodes.Select(e => Date(e, "airDateUtc")).Where(d => d > clock).Min();
        return new(own, episodes.Length > 0 || (open == "none" && !files) ? "more" : files ? "landed" : "searching", next, false, now);
    }

    private static DateTime? Date(JsonElement of, string name) => DateTime.TryParse(Text(of, name), System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var date) ? date : null;

    /// <summary>What is being downloaded, after Sonarr or Radarr has looked again.</summary>
    private async Task QueueAsync(Service service, CancellationToken ct)
    {
        if (service.Loading)
        {
            var command = await SendAsync(service, HttpMethod.Post, "command", new { name = "RefreshMonitoredDownloads" }, ct).ConfigureAwait(false);
            var id = command.GetProperty("id").GetInt32();
            /* It is done in a moment, unless the download program is slow */
            for (var i = 0; i < 15 && Text(command, "status") is "queued" or "started"; i++)
            {
                await Task.Delay(i < 5 ? 150 : 700, ct).ConfigureAwait(false);
                command = await SendAsync(service, HttpMethod.Get, "command/" + id, null, ct).ConfigureAwait(false);
            }
        }

        var show = service.Kind == "Sonarr";
        var others = _others is { IsCompletedSuccessfully: true } && _others.Result.Contains(service.Key);
        var queue = await SendAsync(service, HttpMethod.Get, "queue?page=1&pageSize=1000" + (show ? "&includeEpisode=true" : string.Empty), null, ct).ConfigureAwait(false);
        var rows = queue.GetProperty("records").EnumerateArray().ToArray();
        var downloads = new List<Download>();
        foreach (var row in rows)
        {
            if (Number(row, show ? "seriesId" : "movieId") is not (> 0 and var own)) continue;
            if (!service.Numbers.TryGetValue(own, out var tmdb))
            {
                var title = await SendAsync(service, HttpMethod.Get, (show ? "series/" : "movie/") + own, null, ct).ConfigureAwait(false);
                service.Numbers[own] = tmdb = Number(title, "tmdbId") ?? 0;
            }

            if (tmdb <= 0) continue;
            JsonElement? episode = show && row.TryGetProperty("episode", out var e) ? e : null;
            var (size, left) = (row.TryGetProperty("size", out var s) ? s.GetDouble() : 0, row.TryGetProperty("sizeleft", out var l) ? l.GetDouble() : 0);
            downloads.Add(new(service.Kind, service.Name, tmdb, episode is { } n ? Number(n, "seasonNumber") : null, episode is { } m ? Number(m, "episodeNumber") : null,
                State(row), size > 0 ? Math.Round(Math.Clamp((size - left) / size * 100, 0, 100), 2) : 0, (long)size, Text(row, "timeleft") is { Length: > 0 } time ? time : null, others));
        }

        /* A download that needs a person, or stands still, is left to the look of every minute */
        var moving = downloads.Where(d => d.Status is not ("Warning" or "Failed" or "Paused" or "Delayed")).ToArray();
        var state = string.Join('|', downloads);
        if (state != service.State)
        {
            service.Changed = Environment.TickCount64;
            service.State = state;
        }

        service.Downloads = downloads;
        service.Read = Environment.TickCount64;
        service.Loading = moving.Length > 0 && Environment.TickCount64 - service.Changed < TimeSpan.FromMinutes(5).TotalMilliseconds;
    }

    /// <summary>What was put into the folders since the last time.</summary>
    private async Task FilesAsync(Service service, CancellationToken ct)
    {
        if (service.Since is not { } since)
        {
            /* From here on: the newest entry there is, by the service's own clock */
            var last = await SendAsync(service, HttpMethod.Get, "history?page=1&pageSize=1&sortKey=date&sortDirection=descending", null, ct).ConfigureAwait(false);
            var first = last.GetProperty("records").EnumerateArray().FirstOrDefault();
            service.Since = first.ValueKind == JsonValueKind.Object ? first.GetProperty("date").GetDateTime() : DateTime.UtcNow.AddMinutes(-1);
            service.LastId = first.ValueKind == JsonValueKind.Object ? first.GetProperty("id").GetInt32() : 0;
            return;
        }

        var news = await SendAsync(service, HttpMethod.Get, "history/since?date=" + Uri.EscapeDataString(since.ToUniversalTime().ToString("O")), null, ct).ConfigureAwait(false);
        var fresh = news.EnumerateArray().Where(r => r.GetProperty("id").GetInt32() > service.LastId).OrderBy(r => r.GetProperty("id").GetInt32()).ToArray();
        if (fresh.Length > 0)
        {
            service.LastId = fresh[^1].GetProperty("id").GetInt32();
            service.Since = fresh.Max(r => r.GetProperty("date").GetDateTime()).AddSeconds(-5);
            /* Something was just sent to the download program */
            foreach (var row in fresh.Where(r => Text(r, "eventType") == "grabbed"))
            {
                if (Number(row, service.Kind == "Sonarr" ? "seriesId" : "movieId") is { } own && service.Sought.FirstOrDefault(s => s.Value.Own == own) is { Value: not null } sought) service.Grabbed[sought.Key] = Environment.TickCount64;
            }

            if (fresh.Any(r => Text(r, "eventType") == "grabbed")) { service.Changed = Environment.TickCount64; service.Loading = true; }
        }

        foreach (var row in fresh.Where(r => Text(r, "eventType") == "downloadFolderImported"))
        {
            var path = row.TryGetProperty("data", out var data) ? Text(data, "importedPath") : string.Empty;
            if (path.Length > 0) service.Files.Add((path, Environment.TickCount64));
        }

        foreach (var file in service.Files.ToArray())
        {
            /* Given up after a minute: then it comes with Jellyfin's own look */
            var late = Environment.TickCount64 - file.At > 60_000;
            if (!late && !await library.AddAsync(file.Path, service.Maps, ct).ConfigureAwait(false)) continue;
            service.Files.Remove(file);
            if (late) { logger.LogInformation("Quick Updates: {Path} is in none of Jellyfin's libraries, or not readable yet", file.Path); continue; }
            Interlocked.Increment(ref _library);
        }
    }

    /// <summary>In Jellyfin Enhanced's words, which the theme knows.</summary>
    private static string State(JsonElement row) => (Text(row, "trackedDownloadState"), Text(row, "trackedDownloadStatus"), Text(row, "status")) switch
    {
        ("failed" or "failedPending", _, _) or (_, _, "failed") => "Failed",
        ("importBlocked", _, _) or (_, "error" or "warning", _) or (_, _, "warning" or "downloadClientUnavailable") => "Warning",
        ("importing", _, _) => "Importing",
        (_, _, "completed") => "Completed",
        (_, _, "paused") => "Paused",
        (_, _, "delay") => "Delayed",
        (_, _, "downloading") => "Downloading",
        _ => "Queued",
    };

    internal static int? Number(JsonElement of, string name) => of.ValueKind == JsonValueKind.Object && of.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : null;

    internal static string Text(JsonElement of, string name) => of.ValueKind == JsonValueKind.Object && of.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()! : string.Empty;

    internal sealed record Sought(int Own, string State, DateTime? Date, bool Busy, long At);

    internal sealed class Service(string kind, string name, string url, string key, string maps)
    {
        public string Kind { get; } = kind;

        public string Name { get; } = name;

        public string Url { get; } = url;

        public string Key { get; } = key;

        /// <summary>Jellyfin's folder and the service's, as "jellyfin|service".</summary>
        public (string Jellyfin, string Arr)[] Maps { get; } = maps.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(line => line.Split('|', StringSplitOptions.TrimEntries)).Where(p => p.Length == 2 && p[0].Length > 0 && p[1].Length > 0)
            .Select(p => (p[0].TrimEnd('/', '\\'), p[1].TrimEnd('/', '\\'))).OrderByDescending(p => p.Item2.Length).ToArray();

        /// <summary>The TMDB numbers of its films or shows, by its own.</summary>
        public Dictionary<int, int> Numbers { get; } = [];

        public IReadOnlyList<Download> Downloads { get; set; } = [];

        public IReadOnlyList<Search> Searches { get; set; } = [];

        /// <summary>What is known about the titles that somebody waits for, by TMDB number.</summary>
        public Dictionary<int, Sought> Sought { get; } = [];

        /// <summary>When a copy of them was last sent to the download program.</summary>
        public Dictionary<int, long> Grabbed { get; } = [];

        /// <summary>Sonarr's own numbers and dates by TMDB number.</summary>
        public Dictionary<int, (int Own, DateTime? Added)>? Shows { get; set; }

        public long ShowsAt { get; set; }

        /// <summary>When the downloads were asked for.</summary>
        public long Read { get; set; } = long.MinValue / 2;

        public List<(string Path, long At)> Files { get; } = [];

        public Task? Work { get; set; }

        public long Began { get; set; }

        public long Ended { get; set; }

        public long Changed { get; set; }

        public int Failures { get; set; }

        public int LastId { get; set; }

        public bool Loading { get; set; }

        public string State { get; set; } = string.Empty;

        public DateTime? Since { get; set; }
    }
}
