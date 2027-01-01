using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Globalization;
using MediaBrowser.Model.IO;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>The way from one release of a film or an episode to another.</summary>
public sealed class Swap
{
    /// <summary>"searching", "loading", "landing", then "done", "none" (no other release), "stuck" or "lost" (not in Sonarr or Radarr).</summary>
    public string State { get; set; } = "searching";

    public double Progress { get; set; }

    /// <summary>The language it has to have, as Sonarr and Radarr call it. Empty: as it is now.</summary>
    public string Want { get; set; } = string.Empty;

    /// <summary>Languages that it may not lose: somebody else may watch it in them.</summary>
    public List<string> Keep { get; set; } = [];

    /// <summary>The number of the wanted track in the new file.</summary>
    public int? Track { get; set; }

    public string Title { get; set; } = string.Empty;

    public List<string> Tried { get; set; } = [];

    public string Kind { get; set; } = string.Empty;

    public string Service { get; set; } = string.Empty;

    /// <summary>Sonarr's or Radarr's number of the episode or film.</summary>
    public int Number { get; set; }

    /// <summary>And of the file that is to go.</summary>
    public int File { get; set; }

    public DateTime At { get; set; } = DateTime.UtcNow;

    public DateTime Step { get; set; } = DateTime.UtcNow;

    public Guid By { get; set; }

    /// <summary>The film or episode in Jellyfin once it is there.</summary>
    public Guid New { get; set; }

    public bool Over => State is "done" or "none" or "stuck" or "lost";

    internal string Key => $"{Kind}/{Service}/{Number}";

    internal Swap Copy() => (Swap)MemberwiseClone();
}

/// <summary>
/// Gets another release of something that is broken or in the wrong language, through the Sonarr or Radarr that it came from.
/// The old file stays until the new one is downloaded: Sonarr and Radarr swap the two when they import.
/// </summary>
public sealed class Mender(Watcher watcher, Library files, Reports reports, ILibraryManager library, IMediaSourceManager sources, IFileSystem disk, ILocalizationManager languages, ILogger<Mender> logger) : BackgroundService
{
    private const int Tries = 3;
    private static readonly TimeSpan Tick = TimeSpan.FromSeconds(3);
    /// <summary>Never worth having.</summary>
    private static readonly string[] Bad = ["Unknown", "WORKPRINT", "CAM", "TELESYNC", "TELECINE", "REGIONAL", "DVDSCR", "BR-DISK", "Raw-HD"];

    /// <summary>The Sonarr or Radarr that a file came from, its number there, and the title's own language.</summary>
    internal async Task<(Watcher.Service Service, int Number, int File, string Language)?> FindAsync(Video item, CancellationToken ct)
    {
        foreach (var service in watcher.Services.Where(s => s.Kind == (item is Episode ? "Sonarr" : "Radarr")))
        {
            try
            {
                if (item is Episode e)
                {
                    if (e.Series is not { } show || e.IndexNumber is not { } number || e.ParentIndexNumber is not { } season) continue;
                    var tvdb = show.GetProviderId(MetadataProvider.Tvdb);
                    var tmdb = show.GetProviderId(MetadataProvider.Tmdb);
                    var all = await watcher.SendAsync(service, HttpMethod.Get, "series" + (int.TryParse(tvdb, out var id) ? "?tvdbId=" + id : string.Empty), null, ct).ConfigureAwait(false);
                    foreach (var s in all.EnumerateArray().Where(s => id > 0 || Watcher.Number(s, "tmdbId")?.ToString(CultureInfo.InvariantCulture) == tmdb))
                    {
                        var parts = await watcher.SendAsync(service, HttpMethod.Get, $"episode?seriesId={Watcher.Number(s, "id")}&seasonNumber={season}", null, ct).ConfigureAwait(false);
                        var part = parts.EnumerateArray().FirstOrDefault(p => Watcher.Number(p, "episodeNumber") == number);
                        if (part.ValueKind != JsonValueKind.Object || Watcher.Number(part, "episodeFileId") is not (> 0 and var file)) continue;
                        var there = await watcher.SendAsync(service, HttpMethod.Get, "episodefile/" + file, null, ct).ConfigureAwait(false);
                        if (Same(Watcher.Text(there, "path"), item.Path, service)) return (service, Watcher.Number(part, "id")!.Value, file, Language(s));
                    }
                }
                else if (int.TryParse(item.GetProviderId(MetadataProvider.Tmdb), out var tmdb))
                {
                    var all = await watcher.SendAsync(service, HttpMethod.Get, "movie?tmdbId=" + tmdb, null, ct).ConfigureAwait(false);
                    foreach (var m in all.EnumerateArray())
                    {
                        if (m.TryGetProperty("movieFile", out var file) && Watcher.Number(file, "id") is { } number && Same(Watcher.Text(file, "path"), item.Path, service)) return (service, Watcher.Number(m, "id")!.Value, number, Language(m));
                    }
                }
            }
            catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException || (e is TaskCanceledException && !ct.IsCancellationRequested))
            {
                logger.LogWarning("Quick Updates: {Kind} {Name} could not say whether {Path} is its own: {Reason}", service.Kind, service.Name, item.Path, e.Message);
            }
        }

        return null;
    }

    /// <summary>The languages somebody can want here: a second language's library has only that one.</summary>
    internal List<string> Languages(BaseItem item, string own)
    {
        var second = library.GetCollectionFolders(item).Any(f => Second.Theirs(f.Name));
        if (second) return [Name(Second.Settings.SecondMark) ?? Second.Settings.SecondName];
        return own.Length == 0 || own == "English" ? ["English"] : ["English", own];
    }

    /// <summary>Whether one of a file's sound tracks says that it is in a language.</summary>
    internal bool Has(IEnumerable<string> codes, string language) => codes.Any(c => Name(c) is { } n && (n.Equals(language, StringComparison.OrdinalIgnoreCase) || n.StartsWith(language + ";", StringComparison.OrdinalIgnoreCase) || n.StartsWith(language + ",", StringComparison.OrdinalIgnoreCase)));

    /// <summary>What a file's sound could be, and what it is.</summary>
    internal async Task<Report> ChoicesAsync(Report report, Video item, CancellationToken ct)
    {
        var at = await FindAsync(item, ct).ConfigureAwait(false);
        var tracks = sources.GetStaticMediaSources(item, false).FirstOrDefault()?.MediaStreams?.Where(s => s.Type == MediaStreamType.Audio).ToArray() ?? [];
        var choices = Languages(item, at?.Language ?? string.Empty).Select(name =>
        {
            var track = tracks.FirstOrDefault(t => Has([t.Language ?? string.Empty], name));
            return new Choice(name, languages.FindLanguageInfo(name)?.TwoLetterISOLanguageName ?? string.Empty, track != null, track?.Index, true);
        }).ToList();
        foreach (var track in tracks)
        {
            if (Name(track.Language ?? string.Empty) is not { } other || choices.Exists(c => c.Name == other || Has([track.Language!], c.Name))) continue;
            choices.Add(new(other, languages.FindLanguageInfo(track.Language!)?.TwoLetterISOLanguageName ?? string.Empty, true, track.Index, false));
        }

        reports.Set(report.Id, r => (r.Can, r.Choices) = (at != null, choices));
        return reports.Get(report.Id) ?? report;
    }

    /// <summary>Starts looking for another version. Null if it does, else why not.</summary>
    internal async Task<string?> BeginAsync(Report report, Video item, string want, Guid by, bool owner, CancellationToken ct)
    {
        if (await FindAsync(item, ct).ConfigureAwait(false) is not { } at) return "lost";
        return reports.Start(report.Id, new() { Kind = at.Service.Kind, Service = at.Service.Name, Number = at.Number, File = at.File, Want = want, Keep = owner || want.Length == 0 ? [] : report.Choices.Where(c => c.Own && c.Has && c.Name != want).Select(c => c.Name).ToList(), By = by }, owner);
    }

    /// <summary>For a file that turned out to be broken. Says what else the owner should know.</summary>
    private async Task<string> MendAsync(Report report, CancellationToken ct)
    {
        if (library.GetItemById(report.Item) is not Video item) return string.Empty;
        return await BeginAsync(report, item, string.Empty, report.People.LastOrDefault(), false, ct).ConfigureAwait(false) switch
        {
            null => string.Empty,
            "title" => " It was replaced three times in two weeks, so it waits for you.",
            "person" => " This person had five things replaced today, so it waits for you.",
            _ => " It is in no Sonarr or Radarr, so nothing else was looked for.",
        };
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        reports.Broken = MendAsync;
        using var timer = new PeriodicTimer(Tick);
        var work = new ConcurrentDictionary<Guid, Task>();
        using var one = new SemaphoreSlim(1, 1);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
            {
                foreach (var (id, task) in work) if (task.IsCompleted) work.TryRemove(id, out _);
                /* One search at a time, but a slow one holds up no download */
                foreach (var report in reports.Open()) _ = work.GetOrAdd(report.Id, _ => StepAsync(report, one, stoppingToken));
            }
        }
        catch (OperationCanceledException)
        {
            /* Jellyfin stops. It goes on from the list of reports the next time */
        }
    }

    private async Task StepAsync(Report report, SemaphoreSlim one, CancellationToken ct)
    {
        var swap = report.Swap!;
        try
        {
            if (watcher.Services.FirstOrDefault(s => s.Kind == swap.Kind && s.Name == swap.Service) is not { } service)
            {
                /* (Right after the start they are not known yet) */
                if (DateTime.UtcNow - swap.Step > TimeSpan.FromMinutes(5)) swap.State = "lost";
            }
            else if (swap.State == "searching")
            {
                await one.WaitAsync(ct).ConfigureAwait(false);
                try { await SearchAsync(service, swap, ct).ConfigureAwait(false); } finally { one.Release(); }
            }
            else
            {
                await FollowAsync(service, swap, report, ct).ConfigureAwait(false);
            }
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or KeyNotFoundException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Quick Updates: another version of {Title} has to wait: {Reason}", report.Title, e.Message);
            if (DateTime.UtcNow - swap.Step > TimeSpan.FromMinutes(15)) swap.State = "stuck";
            else await Task.Delay(TimeSpan.FromSeconds(20), ct).ConfigureAwait(false);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogError(e, "Quick Updates: another version of {Title} failed", report.Title);
            swap.State = "stuck";
        }

        reports.Keep(report.Id, swap);
    }

    private async Task SearchAsync(Watcher.Service service, Swap swap, CancellationToken ct)
    {
        var show = service.Kind == "Sonarr";
        if (swap.Tried.Count >= Tries) { swap.State = "none"; return; }
        var file = await watcher.SendAsync(service, HttpMethod.Get, (show ? "episodefile/" : "moviefile/") + swap.File, null, ct).ConfigureAwait(false);
        var history = await HistoryAsync(service, swap, ct).ConfigureAwait(false);
        var past = history.Select(h => Watcher.Text(h, "sourceTitle")).Append(Watcher.Text(file, "sceneName")).Concat(swap.Tried).Where(t => t.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var title = await watcher.SendAsync(service, HttpMethod.Get, show ? "series/" + Watcher.Number(file, "seriesId") : "movie/" + swap.Number, null, ct).ConfigureAwait(false);
        var profile = await watcher.SendAsync(service, HttpMethod.Get, "qualityprofile/" + Watcher.Number(title, "qualityProfileId"), null, ct).ConfigureAwait(false);
        var ranks = Ranks(profile);
        var now = Quality(file);
        var (rank, score) = (ranks.GetValueOrDefault(now, -1), Watcher.Number(file, "customFormatScore") ?? 0);

        var list = await watcher.SendAsync(service, HttpMethod.Get, $"release?{(show ? "episodeId" : "movieId")}={swap.Number}", null, ct, slow: true).ConfigureAwait(false);
        var good = list.EnumerateArray().Where(r => Fits(r, swap, past)).Select(r =>
        {
            var to = ranks.GetValueOrDefault(Quality(r), -1);
            var points = Watcher.Number(r, "customFormatScore") ?? 0;
            /* What is not worse is swapped by Sonarr and Radarr themselves. The same quality first: it plays as well as the old one did */
            return (Release: r, To: to, Easy: to > rank || (to == rank && points >= score), Same: to == rank);
        }).OrderByDescending(r => r.Easy).ThenByDescending(r => r.Same).ThenByDescending(r => r.Easy ? 0 : r.To).ThenBy(r => Watcher.Number(r.Release, "releaseWeight") ?? int.MaxValue).ToArray();

        logger.LogInformation("Quick Updates: {Count} of {All} releases would do instead of {Name}", good.Length, list.GetArrayLength(), Watcher.Text(file, "relativePath"));
        swap.Step = DateTime.UtcNow;
        if (good.Length == 0) { swap.State = "none"; return; }
        var pick = good[0].Release;
        swap.Title = Watcher.Text(pick, "title");
        swap.Tried.Add(swap.Title);
        await watcher.SendAsync(service, HttpMethod.Post, "release", new { guid = Watcher.Text(pick, "guid"), indexerId = Watcher.Number(pick, "indexerId") }, ct, slow: true).ConfigureAwait(false);
        logger.LogInformation("Quick Updates: {Title} is on its way instead", swap.Title);
        (swap.State, swap.Progress) = ("loading", 0);
    }

    private bool Fits(JsonElement release, Swap swap, HashSet<string> past)
    {
        if (past.Contains(Watcher.Text(release, "title")) || Bad.Contains(Quality(release))) return false;
        if (!release.TryGetProperty("downloadAllowed", out var may) || may.ValueKind != JsonValueKind.True) return false;
        if (release.TryGetProperty("fullSeason", out var season) && season.ValueKind == JsonValueKind.True) return false;
        if (release.TryGetProperty("mappedEpisodeInfo", out var parts) && parts.ValueKind == JsonValueKind.Array && parts.GetArrayLength() != 1) return false;
        /* Sonarr and Radarr say no to everything while there is a file. Any other "no" counts: too large, blocked, unwanted */
        if (release.TryGetProperty("rejections", out var no) && no.ValueKind == JsonValueKind.Array
            && no.EnumerateArray().Any(r => (r.ValueKind == JsonValueKind.Object ? Watcher.Text(r, "reason") : r.ToString()) is var why && !why.StartsWith("Existing file", StringComparison.OrdinalIgnoreCase) && !why.StartsWith("Not an upgrade", StringComparison.OrdinalIgnoreCase)
                /* (A wish goes over the profile's language, which would be the title's own) */
                && !(swap.Want.Length > 0 && why.Contains("is wanted, but found", StringComparison.OrdinalIgnoreCase)))) return false;
        if (swap.Want.Length == 0) return true;
        var spoken = release.TryGetProperty("languages", out var l) && l.ValueKind == JsonValueKind.Array ? l.EnumerateArray().Select(x => Watcher.Text(x, "name")).ToHashSet(StringComparer.OrdinalIgnoreCase) : [];
        return spoken.Contains(swap.Want) && swap.Keep.TrueForAll(spoken.Contains);
    }

    private async Task FollowAsync(Watcher.Service service, Swap swap, Report report, CancellationToken ct)
    {
        var show = service.Kind == "Sonarr";
        await watcher.SendAsync(service, HttpMethod.Post, "command", new { name = "RefreshMonitoredDownloads" }, ct).ConfigureAwait(false);
        await Task.Delay(700, ct).ConfigureAwait(false);
        var own = await watcher.SendAsync(service, HttpMethod.Get, (show ? "episode/" : "movie/") + swap.Number, null, ct).ConfigureAwait(false);
        var file = Watcher.Number(own, show ? "episodeFileId" : "movieFileId") ?? 0;
        if (file > 0 && file != swap.File)
        {
            await LandAsync(service, swap, report, file, ct).ConfigureAwait(false);
            return;
        }

        var queue = await watcher.SendAsync(service, HttpMethod.Get, "queue?page=1&pageSize=1000", null, ct).ConfigureAwait(false);
        var row = queue.GetProperty("records").EnumerateArray().FirstOrDefault(r => Watcher.Number(r, show ? "episodeId" : "movieId") == swap.Number && Watcher.Text(r, "title") == swap.Title);
        if (row.ValueKind != JsonValueKind.Object)
        {
            /* Taken off the list without a new file: that one failed */
            if (DateTime.UtcNow - swap.Step < TimeSpan.FromSeconds(60)) return;
            logger.LogInformation("Quick Updates: {Title} did not arrive", swap.Title);
            (swap.State, swap.Progress, swap.Step) = ("searching", 0, DateTime.UtcNow);
            return;
        }

        var (size, left) = (row.TryGetProperty("size", out var s) ? s.GetDouble() : 0, row.TryGetProperty("sizeleft", out var l) ? l.GetDouble() : 0);
        var done = Watcher.Text(row, "status") == "completed";
        var progress = size > 0 ? Math.Round(Math.Clamp((size - left) / size * 100, 0, 100), 1) : 0;
        if (progress != swap.Progress || done != (swap.State == "landing")) swap.Step = DateTime.UtcNow;
        (swap.Progress, swap.State) = (progress, done ? "landing" : "loading");
        if (done && Watcher.Text(row, "trackedDownloadState") is "importPending" or "importBlocked")
        {
            var why = row.TryGetProperty("statusMessages", out var notes) && notes.ValueKind == JsonValueKind.Array
                ? notes.EnumerateArray().Where(n => n.TryGetProperty("messages", out _)).SelectMany(n => n.GetProperty("messages").EnumerateArray()).Select(m => m.GetString() ?? string.Empty).ToArray() : [];
            /* (Only if that is all there is against it: the old file is not given up for one that cannot be used) */
            if (why.Length > 0 && why.All(w => w.StartsWith("Not an upgrade", StringComparison.OrdinalIgnoreCase) || w.StartsWith("Not a Custom Format upgrade", StringComparison.OrdinalIgnoreCase) || w.StartsWith("Not a quality revision upgrade", StringComparison.OrdinalIgnoreCase)))
            {
                /* The new one is here, complete, and only counts as less than the old. Now the old one can go */
                logger.LogInformation("Quick Updates: the old file of {Title} makes room for {New}", report.Title, swap.Title);
                if (swap.File > 0) await watcher.SendAsync(service, HttpMethod.Delete, (show ? "episodefile/" : "moviefile/") + swap.File, null, ct).ConfigureAwait(false);
                swap.Step = DateTime.UtcNow;
                return;
            }
        }

        if (DateTime.UtcNow - swap.Step > (swap.State == "landing" ? TimeSpan.FromMinutes(10) : TimeSpan.FromHours(6))) swap.State = "stuck";
    }

    /// <summary>The new file is in its folder. Jellyfin gets it at once, and it is looked at whether it is what was wanted.</summary>
    private async Task LandAsync(Watcher.Service service, Swap swap, Report report, int file, CancellationToken ct)
    {
        var show = service.Kind == "Sonarr";
        swap.State = "landing";
        var there = await watcher.SendAsync(service, HttpMethod.Get, (show ? "episodefile/" : "moviefile/") + file, null, ct).ConfigureAwait(false);
        var path = files.Find(Watcher.Text(there, "path"), service.Maps)?.Path;
        var old = library.GetItemById(report.Item);
        if (path != null && old is { IsFileProtocol: true } && old.Path != path && !System.IO.File.Exists(old.Path))
        {
            /* Only the entry: the file is gone. Before the new one comes, so that it takes over how far people are */
            library.DeleteItem(old, new DeleteOptions { DeleteFileLocation = false }, false);
        }

        if (path == null || (library.FindByPath(path, false) == null && !await files.AddAsync(Watcher.Text(there, "path"), service.Maps, ct).ConfigureAwait(false)) || library.FindByPath(path, false) is not Video item)
        {
            if (DateTime.UtcNow - swap.Step > TimeSpan.FromMinutes(3)) { swap.State = "done"; await ForgetAsync(service, swap, ct).ConfigureAwait(false); }
            return;
        }

        if (old?.Id == item.Id)
        {
            /* The same name as before: Jellyfin still knows the old one's tracks */
            await item.RefreshMetadata(new MetadataRefreshOptions(new DirectoryService(disk)) { MetadataRefreshMode = MetadataRefreshMode.FullRefresh, ForceSave = true }, ct).ConfigureAwait(false);
        }

        await ForgetAsync(service, swap, ct).ConfigureAwait(false);
        swap.New = item.Id;
        swap.File = file;
        var tracks = sources.GetStaticMediaSources(item, false).FirstOrDefault()?.MediaStreams?.Where(s => s.Type == MediaStreamType.Audio).ToArray() ?? [];
        var sound = tracks.Select(s => s.Language ?? string.Empty).ToArray();
        swap.Track = swap.Want.Length == 0 ? null : tracks.FirstOrDefault(s => Has([s.Language ?? string.Empty], swap.Want))?.Index;
        /* A release can say more than it has. Tracks without a language are given the benefit of the doubt */
        if (swap.Want.Length > 0 && sound.Length > 0 && !Has(sound, swap.Want) && sound.All(c => Name(c) != null))
        {
            logger.LogInformation("Quick Updates: {Title} is not in {Language} after all", swap.Title, swap.Want);
            (swap.State, swap.Progress, swap.Step) = ("searching", 0, DateTime.UtcNow);
            return;
        }

        swap.State = "done";
        logger.LogInformation("Quick Updates: {Title} has another version: {New}", report.Title, swap.Title);
    }

    /// <summary>Blocks the old release, so that it does not come back.</summary>
    private async Task ForgetAsync(Watcher.Service service, Swap swap, CancellationToken ct)
    {
        try
        {
            var all = await HistoryAsync(service, swap, ct).ConfigureAwait(false);
            string Of(string kind, string id) => all.Where(h => Watcher.Text(h, "eventType") == kind && h.TryGetProperty("data", out var d) && Watcher.Text(d, "fileId") == id).Select(h => Watcher.Text(h, "downloadId")).FirstOrDefault() ?? string.Empty;
            var load = Of("downloadFolderImported", swap.File.ToString(CultureInfo.InvariantCulture));
            if (load.Length == 0) return;
            var grab = all.FirstOrDefault(h => Watcher.Text(h, "eventType") == "grabbed" && Watcher.Text(h, "downloadId") == load);
            /* (A season in one piece: the other episodes are fine) */
            if (grab.ValueKind != JsonValueKind.Object || (grab.TryGetProperty("data", out var data) && Watcher.Text(data, "releaseType") == "SeasonPack")) return;
            await watcher.SendAsync(service, HttpMethod.Post, "history/failed/" + Watcher.Number(grab, "id"), null, ct).ConfigureAwait(false);
        }
        catch (HttpRequestException e)
        {
            logger.LogInformation("Quick Updates: the old release could not be blocked: {Reason}", e.Message);
        }
    }

    private async Task<JsonElement[]> HistoryAsync(Watcher.Service service, Swap swap, CancellationToken ct)
    {
        if (service.Kind == "Radarr") return (await watcher.SendAsync(service, HttpMethod.Get, "history/movie?movieId=" + swap.Number, null, ct).ConfigureAwait(false)).EnumerateArray().ToArray();
        var page = await watcher.SendAsync(service, HttpMethod.Get, $"history?page=1&pageSize=200&sortKey=date&sortDirection=descending&episodeId={swap.Number}", null, ct).ConfigureAwait(false);
        return page.GetProperty("records").EnumerateArray().Where(h => Watcher.Number(h, "episodeId") == swap.Number).ToArray();
    }

    private bool Same(string arr, string jellyfin, Watcher.Service service) => arr.Length > 0 && files.Find(arr, service.Maps)?.Path is { } path && path == jellyfin;

    private string? Name(string code) => code.Length is 2 or 3 && code != "und" ? languages.FindLanguageInfo(code)?.DisplayName is { Length: > 0 } n ? n : null : null;

    private static string Language(JsonElement title) => title.TryGetProperty("originalLanguage", out var l) && l.ValueKind == JsonValueKind.Object ? Watcher.Text(l, "name") : string.Empty;

    private static string Quality(JsonElement of) => of.TryGetProperty("quality", out var q) && q.TryGetProperty("quality", out var inner) ? Watcher.Text(inner, "name") : string.Empty;

    /// <summary>The order of a profile. Qualities in a group are worth the same.</summary>
    private static Dictionary<string, int> Ranks(JsonElement profile)
    {
        var ranks = new Dictionary<string, int>();
        var at = 0;
        foreach (var item in profile.GetProperty("items").EnumerateArray())
        {
            if (item.TryGetProperty("quality", out var q) && q.ValueKind == JsonValueKind.Object) ranks[Watcher.Text(q, "name")] = at;
            if (item.TryGetProperty("items", out var group)) foreach (var g in group.EnumerateArray()) if (g.TryGetProperty("quality", out var n)) ranks[Watcher.Text(n, "name")] = at;
            at++;
        }

        return ranks;
    }
}
