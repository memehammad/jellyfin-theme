using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Jellyfin.Data.Enums;
using MediaBrowser.Common.Api;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>What a week can be about.</summary>
/// <param name="Words">TMDB's keywords, by their exact names. A film needs one of them. Empty: the filter alone decides.</param>
/// <param name="Filter">More for Seerr's "discover", as it is written in an address.</param>
/// <param name="From">A season, from this day to the other (month * 100 + day). Goes first then, and is left out otherwise.</param>
/// <param name="Many">What "Filter" is asked with, one after the other, such as languages.</param>
/// <param name="Shows">Shows that have ended, with this many episodes at most, instead of films.</param>
internal sealed record Theme(string Key, string En, string De, string LineEn, string LineDe, string[] Words, string Filter = "", int From = 0, int To = 0, string[]? Many = null, int Shows = 0);

/// <summary>A title of a week, with every copy of it that is in the libraries.</summary>
public sealed class Pick
{
    public int Tmdb { get; set; }

    public List<Guid> Items { get; set; } = [];
}

/// <summary>One week.</summary>
public sealed class Week
{
    public DateTime Start { get; set; }

    public string Theme { get; set; } = string.Empty;

    /// <summary>The picks, and behind them others for people who can't see one of those.</summary>
    public List<Pick> Titles { get; set; } = [];
}

/// <summary>
/// A few films for the week, the same for everybody. The theme and what belongs to it come from TMDB (asked through the usual
/// Seerr, so without a key of its own); what is shown is only what the libraries have.
/// </summary>
public sealed class Picks(First first, Second second, ILibraryManager library, IUserManager users, ILogger<Picks> logger) : BackgroundService
{
    internal const int Shown = 7;
    private const int Least = 6, Spare = 33, Pages = 5, Kept = 60;
    private static readonly TimeSpan Hour = TimeSpan.FromHours(5);

    internal static readonly Theme[] Themes =
    [
        new("heist", "The perfect plan", "Der perfekte Plan", "Heists, and everything that goes wrong with them.", "Raubzüge, und alles, was dabei schiefgeht.", ["heist", "bank robbery"], "voteCountGte=400"),
        new("time", "Turn back time", "Zeit zurückdrehen", "Time travel, time loops and second chances.", "Zeitreisen, Zeitschleifen und zweite Chancen.", ["time travel", "time loop"], "voteCountGte=400"),
        new("true", "It really happened", "Wirklich passiert", "Based on true stories.", "Nach wahren Begebenheiten.", ["based on true story"], "voteCountGte=800&voteAverageGte=7"),
        new("twist", "Didn’t see that coming", "Damit rechnet keiner", "Films with a twist. Don’t look them up first.", "Filme mit Wendung. Am besten nichts vorher nachlesen.", ["plot twist", "twist ending"], "voteCountGte=400"),
        new("space", "Far from home", "Weit weg von zu Hause", "Space, and the people lost in it.", "Das All und die Menschen, die sich darin verlieren.", ["outer space", "space travel", "astronaut"], "voteCountGte=600"),
        new("short", "Done in 95 minutes", "In 95 Minuten fertig", "Great films that still let you go to bed on time.", "Großartige Filme, nach denen du trotzdem rechtzeitig ins Bett kommst.", [], "withRuntimeGte=60&withRuntimeLte=95&voteAverageGte=7&voteCountGte=1000"),
        new("friends", "Better together", "Zusammen ist besser", "Comedies about friendship, good on any evening.", "Komödien über Freundschaft, gut für jeden Abend.", ["friendship", "best friend", "buddy comedy"], "genre=35&voteCountGte=600&voteAverageGte=6.5"),
        new("whodunit", "Who did it?", "Wer war’s?", "Murder mysteries to solve along with.", "Krimis zum Mitraten.", ["whodunit", "murder mystery", "detective"], "genre=9648&voteCountGte=400"),
        new("road", "Get in the car", "Steig ein", "Road trips, planned and otherwise.", "Roadtrips, geplante und andere.", ["road trip"], "voteCountGte=300"),
        new("revenge", "They’ll regret it", "Das werden sie bereuen", "Revenge, served in every way.", "Rache in allen Varianten.", ["revenge"], "voteCountGte=1000&voteAverageGte=7"),
        new("survive", "Make it out alive", "Lebend rauskommen", "Survival against the odds.", "Überleben, obwohl alles dagegen spricht.", ["survival"], "voteCountGte=800&voteAverageGte=6.5"),
        new("spies", "Trust no one", "Trau niemandem", "Spies, secrets and double agents.", "Spione, Geheimnisse und Doppelagenten.", ["spy", "espionage", "secret agent"], "voteCountGte=600"),
        new("dystopia", "Tomorrow went wrong", "Morgen ging schief", "Dark futures, hopefully not ours.", "Düstere Zukunft, hoffentlich nicht unsere.", ["dystopia"], "voteCountGte=800&voteAverageGte=6.5"),
        new("machines", "It’s alive", "Es lebt", "Robots, AI and what they want.", "Roboter, KI und was sie wollen.", ["artificial intelligence (a.i.)", "robot", "android"], "voteCountGte=600"),
        new("court", "Objection!", "Einspruch!", "Courtroom dramas.", "Dramen im Gerichtssaal.", ["courtroom", "trial", "lawyer"], "genre=18&voteCountGte=300&voteAverageGte=6.5"),
        new("music", "Turn it up", "Mach lauter", "Films about music and the people who make it.", "Filme über Musik und die Menschen dahinter.", ["musician", "band", "rock band", "singer"], "voteCountGte=300&voteAverageGte=6.5"),
        new("mind", "Wait, what?", "Moment, was?", "Films that mess with your head.", "Filme, die dir den Kopf verdrehen.", ["surrealism", "alternate reality", "simulated reality", "dreams", "memory loss"], "voteCountGte=600&voteAverageGte=7"),
        new("gems", "Hidden gems", "Geheimtipps", "Few people know them. Those who do love them.", "Kaum jemand kennt sie. Wer sie kennt, liebt sie.", [], "voteAverageGte=7.3&voteCountGte=150&voteCountLte=1500&withRuntimeGte=70"),
        new("world", "Subtitles on", "Untertitel an", "Some of the best films made in other languages.", "Einige der besten Filme aus aller Welt.", [], "voteAverageGte=7.3&voteCountGte=500", Many: ["language=ko", "language=ja", "language=fr", "language=es", "language=it", "language=da"]),
        new("drawn", "Drawn by hand, loved by all", "Gezeichnet und geliebt", "Animated films, not only for children.", "Animationsfilme, nicht nur für Kinder.", [], "genre=16&voteAverageGte=7.5&voteCountGte=1000"),
        new("classics", "Older than you think", "Älter als du denkst", "Classics from before 1980 that still hold up.", "Klassiker von vor 1980, die immer noch überzeugen.", [], "primaryReleaseDateLte=1979-12-31&voteAverageGte=7.5&voteCountGte=800"),
        new("eighties", "Back to the 80s", "Zurück in die 80er", "Big hair, bigger films.", "Große Frisuren, noch größere Filme.", [], "primaryReleaseDateGte=1980-01-01&primaryReleaseDateLte=1989-12-31&voteAverageGte=6.8&voteCountGte=1500"),
        new("nineties", "Back to the 90s", "Zurück in die 90er", "The films people still quote.", "Filme, die noch heute zitiert werden.", [], "primaryReleaseDateGte=1990-01-01&primaryReleaseDateLte=1999-12-31&voteAverageGte=7&voteCountGte=2500"),
        new("weekend", "Done in a weekend", "An einem Wochenende", "Short shows with a real ending.", "Kurze Serien mit einem richtigen Ende.", [], "voteAverageGte=7.5&voteCountGte=200", Shows: 12),
        new("love", "Be mine", "Nur mit dir", "Love stories for Valentine’s week.", "Liebesgeschichten zum Valentinstag.", [], "genre=10749&voteAverageGte=7&voteCountGte=1000", 207, 214),
        new("summer", "Long, hot days", "Lange, heiße Tage", "Summer films, best with the window open.", "Sommerfilme, am besten bei offenem Fenster.", ["summer vacation", "summer", "beach"], "voteCountGte=300&voteAverageGte=6.3", 701, 820),
        new("horror", "Lights off", "Licht aus", "Horror for the nights before Halloween.", "Horror für die Nächte vor Halloween.", [], "genre=27&voteAverageGte=6.5&voteCountGte=1000", 1016, 1031),
        new("christmas", "Home for Christmas", "Weihnachten zu Hause", "Christmas films, the good ones.", "Weihnachtsfilme, und zwar die guten.", ["christmas"], "voteCountGte=300&voteAverageGte=6.2", 1129, 1225),
    ];

    private readonly object _lock = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private readonly Dictionary<string, int> _words = new(StringComparer.Ordinal);
    private List<Week>? _all;

    /// <summary>Why there are no new picks, for the settings page.</summary>
    internal string Trouble { get; private set; } = string.Empty;

    private static string? Store => Plugin.Instance is { } p ? Path.Combine(p.DataFolderPath, "picks.json") : null;

    public override void Dispose()
    {
        _one.Dispose();
        base.Dispose();
    }

    /// <summary>The Friday morning that began this week, in the server's time.</summary>
    internal static DateTime Begin(DateTime now)
    {
        var day = (now - Hour).Date;
        return day.AddDays(-(((int)day.DayOfWeek - (int)DayOfWeek.Friday + 7) % 7)) + Hour;
    }

    /// <summary>The newest week. Last week's stays while Seerr does not answer, but not for long.</summary>
    internal Week? Now()
    {
        lock (_lock) return Load().LastOrDefault() is { } w && w.Start > Begin(DateTime.Now).AddDays(-15) ? w : null;
    }

    /// <summary>What somebody sees of it: the same as everybody else, except for what they can't see.</summary>
    internal List<Guid> For(Week week, Guid who)
    {
        if (users.GetUserById(who) is not { } user) return [];
        var turned = Second.Settings.SecondFirst.Split('\n').Any(l => Guid.TryParse(l, out var id) && id == who);
        var seen = new List<Guid>();
        foreach (var title in week.Titles)
        {
            /* (The usual language's copy stands first) */
            var copies = turned ? Enumerable.Reverse(title.Items) : title.Items;
            if (copies.FirstOrDefault(c => library.GetItemById(c) is { } i && i.IsVisibleStandalone(user)) is { } id && id != Guid.Empty) seen.Add(id);
            if (seen.Count == Shown) break;
        }

        return seen;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            /* (After a start Jellyfin has enough to do) */
            await Task.Delay(TimeSpan.FromSeconds(40), stoppingToken).ConfigureAwait(false);
            while (true)
            {
                var fine = true;
                if (Second.Settings.Picks && Now()?.Start != Begin(DateTime.Now))
                {
                    try
                    {
                        fine = await MakeAsync(null, stoppingToken).ConfigureAwait(false);
                    }
                    catch (Exception e) when (!stoppingToken.IsCancellationRequested)
                    {
                        fine = false;
                        logger.LogWarning(e, "Backstage: this week's picks could not be made");
                    }
                }

                await Task.Delay(fine ? TimeSpan.FromMinutes(5) : TimeSpan.FromMinutes(30), stoppingToken).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException)
        {
            /* Jellyfin stops */
        }
    }

    /// <summary>Makes this week's picks, or makes them anew.</summary>
    /// <param name="wanted">A theme's key. Null: one whose turn it is.</param>
    internal async Task<bool> MakeAsync(string? wanted, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!first.On)
            {
                Trouble = "seerr";
                return false;
            }

            var start = Begin(DateTime.Now);
            List<Week> before;
            lock (_lock) before = [.. Load()];
            var used = new Dictionary<int, DateTime>();
            foreach (var w in before) foreach (var t in w.Titles.Take(Shown)) used[t.Tmdb] = w.Start;
            var films = Have(BaseItemKind.Movie);
            Dictionary<int, List<BaseItem>>? shows = null;

            foreach (var theme in wanted == null ? Turn(before, start) : Themes.Where(t => t.Key == wanted))
            {
                var have = theme.Shows > 0 ? shows ??= Have(BaseItemKind.Series) : films;
                if (await AskAsync(theme, have, ct).ConfigureAwait(false) is not { } found)
                {
                    Trouble = "seerr";
                    return false;
                }

                var titles = Choose(found, have, used, start);
                if (titles.Count < Least) continue;
                lock (_lock)
                {
                    var all = Load();
                    all.RemoveAll(w => w.Start == start);
                    all.Add(new Week { Start = start, Theme = theme.Key, Titles = titles });
                    if (all.Count > Kept) all.RemoveRange(0, all.Count - Kept);
                    Save();
                }

                Trouble = string.Empty;
                logger.LogInformation("Backstage: this week's picks are \"{Theme}\", {Count} titles to choose from", theme.En, titles.Count);
                return true;
            }

            Trouble = "few";
            return false;
        }
        finally
        {
            _one.Release();
        }
    }

    /// <summary>The themes in the order in which they are tried: a season's first, then those that have not been on for longest, mixed.</summary>
    private static IEnumerable<Theme> Turn(List<Week> before, DateTime start)
    {
        /* (The days of the week that are evenings: a week counts by its Sunday) */
        var day = start.AddDays(2);
        var number = (day.Month * 100) + day.Day;
        DateTime Last(Theme t) => before.LastOrDefault(w => w.Theme == t.Key)?.Start ?? DateTime.MinValue;
        var season = Themes.Where(t => t.From > 0 && number >= t.From && number <= t.To && Last(t) < start.AddDays(-10));
        var usual = Themes.Where(t => t.From == 0 && Last(t) != start).ToArray();
        Random.Shared.Shuffle(usual);
        /* A theme comes back after a third of a year at the earliest, as long as others are left */
        return season.Concat(usual.OrderBy(t => Last(t) < start.AddDays(-120) ? DateTime.MinValue : Last(t)));
    }

    /// <summary>What the libraries have, by TMDB's numbers. The second language's copies come last, anime is left out: not everybody sees it.</summary>
    private Dictionary<int, List<BaseItem>> Have(BaseItemKind kind)
    {
        var all = new Dictionary<int, List<BaseItem>>();
        foreach (var item in library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false }))
        {
            if (!int.TryParse(item.GetProviderId(MetadataProvider.Tmdb), NumberStyles.None, CultureInfo.InvariantCulture, out var id)) continue;
            if (!all.TryGetValue(id, out var copies)) all[id] = copies = [];
            copies.Add(item);
        }

        return all;
    }

    /// <summary>The titles that belong to a theme and are in the libraries, the best known first. Null when Seerr does not answer.</summary>
    private async Task<List<int>?> AskAsync(Theme theme, Dictionary<int, List<BaseItem>> have, CancellationToken ct)
    {
        var asks = new List<string>();
        foreach (var word in theme.Words)
        {
            if (await WordAsync(word, ct).ConfigureAwait(false) is not { } id) return null;
            if (id > 0) asks.Add($"{theme.Filter}&keywords={id}");
        }

        if (theme.Words.Length == 0) asks.AddRange(theme.Many?.Select(m => $"{theme.Filter}&{m}") ?? [theme.Filter]);
        var found = new Dictionary<int, int>();
        foreach (var ask in asks)
        {
            for (var page = 1; page <= Pages; page++)
            {
                var (status, body) = await first.Line.SendAsync(HttpMethod.Get, $"discover/{(theme.Shows > 0 ? "tv" : "movies")}?page={page}&sortBy=vote_count.desc&{ask}", null, null, ct).ConfigureAwait(false);
                if (status != 200 || body?["results"] is not JsonArray results) return null;
                foreach (var r in results) if (Second.Number(r?["id"]) is > 0 and var id && have.ContainsKey(id)) found[id] = Second.Number(r!["voteCount"]);
                if (page >= Second.Number(body["totalPages"])) break;
            }
        }

        return found.OrderByDescending(f => f.Value).Select(f => f.Key).ToList();
    }

    /// <summary>TMDB's number for a keyword. 0: it has none of that name. Null: no answer.</summary>
    private async Task<int?> WordAsync(string word, CancellationToken ct)
    {
        if (_words.TryGetValue(word, out var known)) return known;
        var (status, body) = await first.Line.SendAsync(HttpMethod.Get, $"search/keyword?query={Uri.EscapeDataString(word)}&page=1", null, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray results) return null;
        return _words[word] = results.Where(r => Second.Text(r?["name"]).Equals(word, StringComparison.OrdinalIgnoreCase)).Select(r => Second.Number(r!["id"])).FirstOrDefault();
    }

    /// <summary>Some that most people know and some that fewer do, none that was on lately, and one of a series of films only.</summary>
    private List<Pick> Choose(List<int> found, Dictionary<int, List<BaseItem>> have, Dictionary<int, DateTime> used, DateTime start)
    {
        var (theirs, anime) = (second.Libraries(), second.Anime());
        var fit = new List<(int Id, List<Guid> Items, string Row)>();
        foreach (var id in found)
        {
            var copies = new List<(bool Theirs, Guid Id)>();
            foreach (var item in have[id])
            {
                if (item is Series s && (s.Status != SeriesStatus.Ended || Episodes(s) is 0 or > 12)) continue;
                var folders = library.GetCollectionFolders(item).Select(f => f.Id).ToList();
                if (folders.Count == 0 || folders.Any(anime.Contains)) continue;
                copies.Add((folders.All(theirs.Contains), item.Id));
            }

            /* (What is there in the second language only would be missing for most) */
            if (!copies.Exists(c => !c.Theirs)) continue;
            fit.Add((id, copies.OrderBy(c => c.Theirs).Select(c => c.Id).ToList(), (have[id][0] as Movie)?.CollectionName ?? string.Empty));
        }

        var fresh = fit.Where(f => !used.TryGetValue(f.Id, out var at) || at == start || at < start.AddDays(-180)).ToList();
        if (fresh.Count < Least) fresh = fit;
        var known = fresh.Take(10).ToArray();
        var rest = fresh.Skip(10).Take(30).ToArray();
        Random.Shared.Shuffle(known);
        Random.Shared.Shuffle(rest);
        var (taken, later, rows) = (new List<(int Id, List<Guid> Items, string Row)>(), new List<(int Id, List<Guid> Items, string Row)>(), new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        foreach (var one in known.Take(3).Concat(rest.Take(4)).Concat(known.Skip(3)).Concat(rest.Skip(4)))
        {
            if (taken.Count < Shown && (one.Row.Length == 0 || rows.Add(one.Row))) taken.Add(one);
            else later.Add(one);
        }

        return taken.OrderBy(t => found.IndexOf(t.Id)).Concat(later.Take(Spare)).Select(t => new Pick { Tmdb = t.Id, Items = t.Items }).ToList();
    }

    private int Episodes(Series show) => library.GetCount(new InternalItemsQuery { IncludeItemTypes = [BaseItemKind.Episode], AncestorIds = [show.Id], Recursive = true, IsVirtualItem = false, ParentIndexNumberNotEquals = 0 });

    private List<Week> Load()
    {
        if (_all != null) return _all;
        if (Store is not { } f || !File.Exists(f)) return _all = [];
        try
        {
            return _all = JsonSerializer.Deserialize<List<Week>>(File.ReadAllText(f)) ?? [];
        }
        catch (JsonException e)
        {
            logger.LogWarning(e, "Backstage: the weekly picks could not be read, so they start anew");
            return _all = [];
        }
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
            logger.LogWarning(e, "Backstage: the weekly picks could not be saved");
        }
    }
}

/// <summary>For the row on the home page, and the settings page.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/Picks")]
public sealed class PicksController(Picks picks) : ControllerBase
{
    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    /// <summary>This week's theme, and its titles as Jellyfin's own numbers.</summary>
    [HttpGet]
    public ActionResult Get([FromQuery] string? language)
    {
        Response.Headers.CacheControl = "no-store";
        if (!Second.Settings.Picks || picks.Now() is not { } week || Array.Find(Picks.Themes, t => t.Key == week.Theme) is not { } theme) return Ok(new { On = false });
        var german = language?.StartsWith("de", StringComparison.OrdinalIgnoreCase) == true;
        return Ok(new
        {
            On = true,
            Name = german ? theme.De : theme.En,
            Line = german ? theme.LineDe : theme.LineEn,
            Next = week.Start.AddDays(7).ToUniversalTime(),
            Items = picks.For(week, Me).Select(i => i.ToString("N")),
        });
    }

    /// <summary>The themes there are, and whether something is in the way.</summary>
    [HttpGet("Themes")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public ActionResult All()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(new { Now = picks.Now()?.Theme, picks.Trouble, Themes = Picks.Themes.Select(t => new { t.Key, Name = t.En, Line = t.LineEn }) });
    }

    /// <summary>Another theme for this week.</summary>
    /// <param name="theme">Its key. Empty: any.</param>
    [HttpPost("Switch")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public async Task<ActionResult> Switch([FromQuery] string? theme, CancellationToken ct)
        => Ok(new { Works = await picks.MakeAsync(string.IsNullOrEmpty(theme) ? null : theme, ct).ConfigureAwait(false), picks.Trouble });
}
