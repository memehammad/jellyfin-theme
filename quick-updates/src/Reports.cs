using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Threading.Channels;
using MediaBrowser.Common.Api;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.MediaEncoding;
using MediaBrowser.Model.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>Somebody's word that a film or an episode is broken, and what the server found.</summary>
public sealed class Report
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid Item { get; set; }

    public string Title { get; set; } = string.Empty;

    /// <summary>"play", "sound" or "other".</summary>
    public string Kind { get; set; } = string.Empty;

    /// <summary>"checking", then "broken", "fine", "unsure", or "noted" where there is nothing to check.</summary>
    public string State { get; set; } = "checking";

    /// <summary>For the server's owner: what exactly was found.</summary>
    public string Detail { get; set; } = string.Empty;

    /// <summary>The languages of the sound.</summary>
    public string[] Sound { get; set; } = [];

    /// <summary>The languages that it could be in, for "sound".</summary>
    public List<Choice> Choices { get; set; } = [];

    /// <summary>Whether another version can be looked for: it came from a Sonarr or Radarr.</summary>
    public bool Can { get; set; }

    /// <summary>The way to another version, if there is one.</summary>
    public Swap? Swap { get; set; }

    /// <summary>Every time one was looked for.</summary>
    public List<Past> Past { get; set; } = [];

    /// <summary>Whether the server's owner has been told.</summary>
    public bool Told { get; set; }

    public List<Guid> People { get; set; } = [];

    /// <summary>Whether somebody has to do something: nothing is going on, and it is not solved.</summary>
    internal bool Needs => State switch
    {
        "checking" or "fine" => false,
        _ when Swap is { Over: false } or { State: "done" } => false,
        _ when Swap is { Over: true } => true,
        "noted" when Kind == "sound" => !Can && !Choices.Exists(c => c.Has && c.Own),
        _ => true,
    };

    public DateTime At { get; set; } = DateTime.UtcNow;
}

/// <summary>A language, and the number of its track in the file. Own: one that the title should have, not just one that the file has too.</summary>
public sealed record Choice(string Name, string Code, bool Has, int? Index, bool Own);

/// <summary>Somebody had another version looked for.</summary>
public sealed record Past(DateTime At, Guid By, string Key);

/// <summary>
/// Takes reports and looks at the files, one at a time. Here files are only read; Mender gets other versions. (Reading is what playing does too, so a program that streams the files may notice the damage by itself.)
/// </summary>
public sealed class Reports(IMediaEncoder encoder, IMediaSourceManager sources, IUserManager users, IUserDataManager seen, ILogger<Reports> logger) : BackgroundService
{
    private const int Most = 200, PerHour = 10, PerTitle = 3, PerDay = 5;
    private static readonly TimeSpan Fresh = TimeSpan.FromMinutes(30), Patience = TimeSpan.FromSeconds(25);
    private readonly object _lock = new();
    private readonly Channel<(Guid Report, string Path, long[] Points, bool Whole)> _work = Channel.CreateUnbounded<(Guid, string, long[], bool)>();
    private readonly ConcurrentDictionary<Guid, List<DateTime>> _asked = new();
    private List<Report>? _all;

    /// <summary>What happens with a file that turned out to be broken. Set by Mender.</summary>
    internal Func<Report, CancellationToken, Task<string>>? Broken { get; set; }

    /// <summary>The reports for which another version is on its way.</summary>
    internal List<Report> Open()
    {
        lock (_lock) return Load().Where(r => r.Swap is { Over: false }).Select(Copy).ToList();
    }

    internal Report? For(Guid item)
    {
        lock (_lock) return Load().Find(r => r.Item == item && r.Swap is { Over: false }) is { } r ? Copy(r) : null;
    }

    /// <summary>How far the swap is.</summary>
    internal void Keep(Guid id, Swap swap)
    {
        lock (_lock)
        {
            if (Load().Find(r => r.Id == id) is not { } report) return;
            var same = report.Swap is { } s && s.State == swap.State && s.Tried.Count == swap.Tried.Count && s.Step == swap.Step;
            report.Swap = swap.Copy();
            if (swap.New != Guid.Empty) report.Item = swap.New;
            if (!same) Save();
        }
    }

    /// <summary>Starts a swap, unless one is going on or there were too many. Says why not.</summary>
    internal string? Start(Guid id, Swap swap, bool owner)
    {
        lock (_lock)
        {
            var all = Load();
            if (all.Find(r => r.Id == id) is not { } report) return "gone";
            if (all.Exists(r => r.Swap is { Over: false } s && s.Key == swap.Key)) return null;
            if (!owner)
            {
                var past = all.SelectMany(r => r.Past).ToList();
                if (past.Count(p => p.Key == swap.Key && DateTime.UtcNow - p.At < TimeSpan.FromDays(14)) >= PerTitle) return "title";
                if (past.Count(p => p.By == swap.By && DateTime.UtcNow - p.At < TimeSpan.FromDays(1)) >= PerDay) return "person";
            }

            report.Swap = swap.Copy();
            report.Told = false;
            report.Past.RemoveAll(p => DateTime.UtcNow - p.At > TimeSpan.FromDays(14));
            report.Past.Add(new(DateTime.UtcNow, swap.By, swap.Key));
            Save();
            return null;
        }
    }

    internal void Set(Guid id, Action<Report> change)
    {
        lock (_lock)
        {
            if (Load().Find(r => r.Id == id) is not { } report) return;
            change(report);
            Save();
        }
    }

    private static string? Store => Plugin.Instance is { } p ? Path.Combine(p.DataFolderPath, "reports.json") : null;

    internal List<Report> All()
    {
        lock (_lock) return Load().Select(Copy).OrderByDescending(r => r.At).ToList();
    }

    internal Report? Get(Guid id)
    {
        lock (_lock) return Load().Find(r => r.Id == id) is { } r ? Copy(r) : null;
    }

    internal bool Remove(Guid id)
    {
        lock (_lock)
        {
            var gone = Load().RemoveAll(r => r.Id == id) > 0;
            if (gone) Save();
            return gone;
        }
    }

    /// <summary>A new report, or the one there is already for the same trouble. Null for somebody who reports too much.</summary>
    internal Report? Add(BaseItem item, string kind, Guid user)
    {
        var source = sources.GetStaticMediaSources(item, false, users.GetUserById(user)).FirstOrDefault();
        lock (_lock)
        {
            var all = Load();
            /* While another version is on its way, that is the answer to everything but "something else" */
            var report = (kind == "other" ? null : all.Find(r => r.Item == item.Id && r.Swap is { Over: false })) ?? all.Find(r => r.Item == item.Id && r.Kind == kind);
            if (report != null)
            {
                if (!report.People.Contains(user)) report.People.Add(user);
                if (report.State == "checking" || report.Swap is { Over: false } || (kind == "other" && report.Swap == null) || (kind == "play" && report.Swap == null && DateTime.UtcNow - report.At < Fresh))
                {
                    Save();
                    return Copy(report);
                }
            }

            var mine = _asked.GetOrAdd(user, _ => []);
            mine.RemoveAll(t => DateTime.UtcNow - t > TimeSpan.FromHours(1));
            if (mine.Count >= PerHour) return null;
            /* (Looking at the languages again is no new report) */
            if (report == null || kind != "sound") mine.Add(DateTime.UtcNow);
            if (report == null)
            {
                report = new Report { Item = item.Id, Kind = kind, People = [user] };
                all.Add(report);
                if (all.Count > Most) all.RemoveAt(0);
            }

            report.At = DateTime.UtcNow;
            (report.Swap, report.Told, report.Can, report.Choices) = (null, false, false, []);
            report.Title = item is MediaBrowser.Controller.Entities.TV.Episode e ? $"{e.SeriesName} S{e.ParentIndexNumber}:E{e.IndexNumber} {e.Name}" : item.Name;
            report.Sound = source?.MediaStreams?.Where(s => s.Type == MediaStreamType.Audio).Select(s => string.IsNullOrEmpty(s.Language) ? "und" : s.Language).Distinct().ToArray() ?? [];
            report.Detail = string.Empty;
            if (kind != "play")
            {
                report.State = "noted";
                if (kind == "sound") report.Detail = report.Sound.Length == 0 ? "The file has no sound." : "Sound in the file: " + string.Join(", ", report.Sound);
            }
            else if (string.IsNullOrEmpty(source?.Path))
            {
                report.State = "unsure";
                report.Detail = "Jellyfin knows no file for it.";
            }
            else
            {
                report.State = "checking";
                var length = source.RunTimeTicks ?? item.RunTimeTicks ?? 0;
                _work.Writer.TryWrite((report.Id, source.Path, Points(item, length, user), length > 0));
            }

            Save();
            return Copy(report);
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var (id, path, points, whole) in _work.Reader.ReadAllAsync(stoppingToken).ConfigureAwait(false))
            {
                (string State, string Detail) found;
                try
                {
                    found = await CheckAsync(path, points, stoppingToken).ConfigureAwait(false);
                    if (found.State == "fine" && !whole) found = ("unsure", "The start is fine. Jellyfin does not know how long it is, so the rest was not checked.");
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    logger.LogWarning(e, "Quick Updates: a reported file could not be checked");
                    found = ("unsure", "The check itself failed: " + e.Message);
                }

                if (found.State == "broken" && Broken is { } mend && Get(id) is { } broken)
                {
                    try { found.Detail += await mend(broken, stoppingToken).ConfigureAwait(false); }
                    catch (Exception e) when (e is not OperationCanceledException) { logger.LogError(e, "Quick Updates: no other version could be looked for"); }
                }

                lock (_lock)
                {
                    if (Load().Find(r => r.Id == id) is not { } report) continue;
                    (report.State, report.Detail) = found;
                    Save();
                    logger.LogInformation("Quick Updates: {Title} was reported. {State}: {Detail}", report.Title, report.State, report.Detail);
                }
            }
        }
        catch (OperationCanceledException)
        {
            /* Jellyfin stops */
        }
    }

    /// <summary>Where the person stopped comes first: that is where the trouble was.</summary>
    private long[] Points(BaseItem item, long length, Guid user)
    {
        const long Second = TimeSpan.TicksPerSecond;
        var points = new List<long>();
        var at = users.GetUserById(user) is { } u ? seen.GetUserData(u, item)?.PlaybackPositionTicks ?? 0 : 0;
        if (at > 0) points.Add(Math.Max(0, at - (4 * Second)));
        points.Add(0);
        if (length > 60 * Second) points.AddRange(new[] { .2, .4, .6, .8, .97 }.Select(p => (long)(length * p)));
        return points.ToArray();
    }

    private async Task<(string State, string Detail)> CheckAsync(string path, long[] points, CancellationToken ct)
    {
        var web = Uri.TryCreate(path, UriKind.Absolute, out var u) && u.Scheme is "http" or "https";
        if (!web && !Path.IsPathRooted(path)) return ("unsure", "Not a file or a web address.");
        if (!web && !File.Exists(path))
        {
            /* A disk that is not there makes every file look lost */
            return Directory.Exists(Path.GetDirectoryName(path)) ? ("broken", "The file is not there, or leads nowhere.") : ("unsure", "Its folder is not there. Is the disk or the mount away?");
        }

        var slow = 0;
        var odd = string.Empty;
        foreach (var point in points)
        {
            var (state, detail) = await ReadAsync(web ? path : "file:" + path, point, ct).ConfigureAwait(false);
            if (state == "broken")
            {
                /* Once can be bad luck */
                await Task.Delay(TimeSpan.FromSeconds(4), ct).ConfigureAwait(false);
                (state, detail) = await ReadAsync(web ? path : "file:" + path, point, ct).ConfigureAwait(false);
                if (state == "broken") return ("broken", $"At {TimeSpan.FromTicks(point):h\\:mm\\:ss}: {detail}");
                odd = $"At {TimeSpan.FromTicks(point):h\\:mm\\:ss} it could only be read the second time.";
            }

            if (state == "slow" && ++slow == 2) return ("unsure", "Reading takes too long. The server may be busy, or the source slow.");
            if (state == "odd") odd = $"At {TimeSpan.FromTicks(point):h\\:mm\\:ss}: {detail}";
        }

        return slow > 0 ? ("unsure", "One place took too long to read.") : odd.Length > 0 ? ("unsure", odd) : ("fine", $"Read without trouble at {points.Length} place{(points.Length == 1 ? string.Empty : "s")}.");
    }

    /// <summary>
    /// Reads ten seconds of the picture. Every packet is counted, which shows holes; only whole pictures are decoded, which
    /// shows rubbish and costs next to nothing.
    /// </summary>
    private async Task<(string State, string Detail)> ReadAsync(string path, long point, CancellationToken ct)
    {
        var start = new ProcessStartInfo(encoder.EncoderPath) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        foreach (var a in new[]
        {
            "-nostdin", "-hide_banner", "-v", "error", "-threads", "1", "-skip_frame", "nokey", "-ss", (point / (double)TimeSpan.TicksPerSecond).ToString("0.###", CultureInfo.InvariantCulture), "-t", "10", "-i", path,
            "-map", "0:v:0", "-c", "copy", "-f", "framecrc", "pipe:1", "-map", "0:v:0", "-f", "null", "-",
        }) start.ArgumentList.Add(a);

        using var ffmpeg = Process.Start(start) ?? throw new InvalidOperationException("ffmpeg did not start");
        try { ffmpeg.PriorityClass = ProcessPriorityClass.BelowNormal; } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { /* over already, or not allowed */ }
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(Patience);
        string packets, errors;
        try
        {
            var both = await Task.WhenAll(ffmpeg.StandardOutput.ReadToEndAsync(limit.Token), ffmpeg.StandardError.ReadToEndAsync(limit.Token)).ConfigureAwait(false);
            await ffmpeg.WaitForExitAsync(limit.Token).ConfigureAwait(false);
            (packets, errors) = (both[0], both[1]);
        }
        catch (OperationCanceledException)
        {
            try { ffmpeg.Kill(true); } catch (InvalidOperationException) { /* over already */ }
            ct.ThrowIfCancellationRequested();
            return ("slow", string.Empty);
        }

        return Judge(packets, errors, ffmpeg.ExitCode);
    }

    internal static (string State, string Detail) Judge(string packets, string errors, int code)
    {
        var first = errors.Split('\n', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? string.Empty;
        if (first.Length > 160) first = first[..160];
        double tick = 0, last = double.NaN, hole = 0;
        var count = 0;
        foreach (var line in packets.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            if (line.StartsWith("#tb 0:", StringComparison.Ordinal) && line[6..].Trim().Split('/') is [var n, var d]) tick = double.Parse(n, CultureInfo.InvariantCulture) / double.Parse(d, CultureInfo.InvariantCulture);
            if (line[0] == '#' || line.Split(',') is not [_, var dts, ..] || !double.TryParse(dts, CultureInfo.InvariantCulture, out var at)) continue;
            count++;
            if (!double.IsNaN(last)) hole = Math.Max(hole, (at - last) * tick);
            last = at;
        }

        if (errors.Contains("Input/output error", StringComparison.OrdinalIgnoreCase)) return ("broken", "Part of the file cannot be read.");
        /* A file that stops too early, or with zeros where a program filled a hole */
        if (errors.Contains("File ended prematurely", StringComparison.Ordinal)) return ("broken", "The end of the file is missing.");
        if (errors.Contains("invalid as first byte of an EBML number", StringComparison.Ordinal) || errors.Contains("Invalid NAL unit size (0 ", StringComparison.Ordinal)) return ("broken", "Part of the file is empty or damaged.");
        if (count == 0) return ("broken", "There is no picture. " + first);
        if (hole > 4) return ("broken", $"{hole:0} seconds are missing.");
        return code != 0 || first.Length > 0 ? ("odd", first) : ("fine", string.Empty);
    }

    private static Report Copy(Report r) => new() { Id = r.Id, Item = r.Item, Title = r.Title, Kind = r.Kind, State = r.State, Detail = r.Detail, Sound = r.Sound, Choices = [.. r.Choices], Can = r.Can, Swap = r.Swap?.Copy(), Past = [.. r.Past], Told = r.Told, People = [.. r.People], At = r.At };

    private List<Report> Load()
    {
        if (_all != null) return _all;
        try
        {
            _all = Store is { } f && File.Exists(f) ? JsonSerializer.Deserialize<List<Report>>(File.ReadAllText(f)) ?? [] : [];
        }
        catch (Exception e) when (e is JsonException or IOException)
        {
            logger.LogWarning(e, "Quick Updates: the reports could not be read");
            _all = [];
        }

        /* Jellyfin was stopped in the middle of a check */
        foreach (var r in _all.Where(r => r.State == "checking")) (r.State, r.Detail) = ("unsure", "Jellyfin was restarted during the check.");
        return _all;
    }

    private void Save()
    {
        if (Store is not { } f) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(f)!);
            File.WriteAllText(f + ".new", JsonSerializer.Serialize(_all));
            File.Move(f + ".new", f, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(e, "Quick Updates: the reports could not be saved");
        }
    }
}

/// <summary>Reports from the title pages.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/Reports")]
public sealed class ReportsController(Reports reports, Mender mender, Teller teller, ILibraryManager library, IUserManager users) : ControllerBase
{
    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    /// <summary>Whether this add-on is new enough to take reports.</summary>
    [HttpGet("On")]
    public ActionResult On() => Ok(new { On = true });

    [HttpPost]
    public async Task<ActionResult> Add([FromBody] Trouble trouble, CancellationToken ct)
    {
        if (trouble.Kind is not ("play" or "sound" or "other")) return BadRequest();
        if (users.GetUserById(Me) is not { } user) return Forbid();
        /* (Only what this person may see) */
        if (library.GetItemById<Video>(trouble.Item, user) is not { } item) return NotFound();
        if (reports.Add(item, trouble.Kind, Me) is not { } r) return StatusCode(429);
        if (trouble.Kind == "sound" && r.Swap is not { Over: false }) r = await mender.ChoicesAsync(r, item, ct).ConfigureAwait(false);
        return Ok(Brief(r));
    }

    /// <summary>Looks for another version: the person who reported the sound, in a language that was offered, or an administrator.</summary>
    [HttpPost("{id:guid}/Swap")]
    public async Task<ActionResult> Swap(Guid id, [FromBody] Wanted wanted, CancellationToken ct)
    {
        var owner = User.IsInRole("Administrator");
        if (reports.Get(id) is not { } r || (!owner && !r.People.Contains(Me))) return NotFound();
        var want = wanted.Language ?? string.Empty;
        if (!owner && (r.Kind != "sound" || want.Length == 0)) return Forbid();
        if (want.Length > 0 && !r.Choices.Exists(c => c.Own && c.Name == want)) return BadRequest();
        if (library.GetItemById<Video>(r.Item, users.GetUserById(Me)) is not { } item) return NotFound();
        var no = await mender.BeginAsync(r, item, want, Me, owner, ct).ConfigureAwait(false);
        /* Then a person has to look */
        if (!owner && no is ("title" or "lost")) reports.Set(id, x => (x.State, x.Told, x.Swap, x.Detail) = ("insisted", false, null, $"Wants it in {want}. " + (no == "title" ? "It was replaced three times in two weeks." : "It is in no Sonarr or Radarr.")));
        return no == null ? Ok(Brief(reports.Get(id) ?? r)) : StatusCode(no is "title" or "person" ? 429 : 409, new { Reason = no });
    }

    /// <summary>"It still doesn't work": then a person has to look, whatever the check said.</summary>
    [HttpPost("{id:guid}/Insist")]
    public ActionResult Insist(Guid id)
    {
        if (reports.Get(id) is not { } r || !r.People.Contains(Me)) return NotFound();
        reports.Set(id, x =>
        {
            if (x.State == "insisted" || x.Swap is { Over: false }) return;
            (x.State, x.Told, x.Swap) = ("insisted", false, null);
        });
        return Ok(Brief(reports.Get(id) ?? r));
    }

    /// <summary>Whether another version of this is on its way.</summary>
    [HttpGet("For/{item:guid}")]
    public ActionResult For(Guid item)
    {
        Response.Headers.CacheControl = "no-store";
        if (library.GetItemById<Video>(item, users.GetUserById(Me)) == null) return NotFound();
        return Ok(reports.For(item) is { } r ? Brief(r) : new { Id = (Guid?)null });
    }

    /// <summary>For administrators: what waits for them.</summary>
    [HttpGet("Waiting")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public ActionResult Waiting()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(reports.All().Where(r => r.Needs).Select(r => new { r.Id, r.Title, r.At }));
    }

    /// <summary>Tries the address for messages.</summary>
    [HttpPost("Test")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public async Task<ActionResult> Test([FromBody] Wanted address, CancellationToken ct) => Ok(new { Works = await teller.SendAsync(address.Language ?? string.Empty, "Jellyfin", "Reports that need you will show up here.", ct).ConfigureAwait(false) });

    /// <summary>How the check of one's own report goes.</summary>
    [HttpGet("{id:guid}")]
    public ActionResult Get(Guid id)
    {
        Response.Headers.CacheControl = "no-store";
        /* (Somebody else who waits for the same film may look too) */
        return reports.Get(id) is { } r && (r.People.Contains(Me) || (r.Swap != null && library.GetItemById<Video>(r.Item, users.GetUserById(Me)) != null)) ? Ok(Brief(r)) : NotFound();
    }

    /// <summary>All reports, for the settings page.</summary>
    [HttpGet]
    [Authorize(Policy = Policies.RequiresElevation)]
    public ActionResult All()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(reports.All().Select(r => new { r.Id, r.Item, r.Title, r.Kind, r.State, r.Detail, r.At, r.Needs, r.Can, r.Choices, Swap = r.Swap == null ? null : new { r.Swap.State, r.Swap.Progress, r.Swap.Want, r.Swap.Title }, People = r.People.Select(p => users.GetUserById(p)?.Username).Where(n => n != null) }));
    }

    /// <summary>Takes a report off the list. The film itself is not touched.</summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public ActionResult Remove(Guid id) => reports.Remove(id) ? NoContent() : NotFound();

    private static object Brief(Report r) => new { r.Id, r.State, r.Sound, r.Choices, r.Can, Swap = r.Swap == null ? null : new { r.Swap.State, r.Swap.Progress, r.Swap.Want, r.Swap.Track, New = r.Swap.State == "done" && r.Swap.New != Guid.Empty ? r.Swap.New.ToString("N") : null } };
}

/// <summary>What is reported.</summary>
public sealed record Trouble(Guid Item, string Kind);

/// <summary>The language that is wanted.</summary>
public sealed record Wanted(string? Language);
