using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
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

    /// <summary>The list, as <see cref="Shelf"/> has it.</summary>
    public string List { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string NameDe { get; set; } = string.Empty;

    /// <summary>Who made the list. Empty if nobody is to be named.</summary>
    public string By { get; set; } = string.Empty;

    /// <summary>Where the list was published, which is then named in place of its maker.</summary>
    public string From { get; set; } = string.Empty;

    /// <summary>For a week to come: the films that are to be there by then, by TMDB's numbers.</summary>
    public List<int> Wanted { get; set; } = [];

    /// <summary>How many of them were requested.</summary>
    public int Asked { get; set; }

    /// <summary>Whether all requests for it are made.</summary>
    public bool Ready { get; set; }

    /// <summary>The picks. None yet for a week to come. Behind them are others for people who can't see one of those.</summary>
    public List<Pick> Titles { get; set; } = [];
}

/// <summary>
/// A few films for the week, the same for everybody, out of a list that somebody made by hand (<see cref="Shelf.All"/>, read from
/// MDBList). Lists that the key's owner brought in there, from Letterboxd say, go first. What is shown is only what the libraries have.
/// If it is switched on, the films that next week's list lacks are requested two days before.
/// </summary>
public sealed partial class Picks(Second second, First first, ILibraryManager library, IUserManager users, ILogger<Picks> logger) : BackgroundService
{
    internal const int Shown = 7;
    private const int Least = 6, Spare = 33, Kept = 120, Longest = 1000, Tried = 40, Looked = 30;
    private const float Good = 6.5f;
    private static readonly TimeSpan Hour = TimeSpan.FromHours(5);
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(30), BaseAddress = new Uri("https://api.mdblist.com/") };
    private readonly object _lock = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private List<Shelf> _own = [];
    private (DateTime At, string Key) _ownAt;
    private List<Week>? _all;

    /// <summary>Why there are no new picks, for the settings page.</summary>
    internal string Trouble { get; private set; } = string.Empty;

    internal static bool On => Second.Settings.Picks && Second.Settings.ListsKey.Trim().Length > 0;

    private static string? Store => Plugin.Instance is { } p ? Path.Combine(p.DataFolderPath, "picks.json") : null;

    public override void Dispose()
    {
        _one.Dispose();
        _http.Dispose();
        base.Dispose();
    }

    /// <summary>The Friday morning that began this week, in the server's time.</summary>
    internal static DateTime Begin(DateTime now)
    {
        var day = (now - Hour).Date;
        return day.AddDays(-(((int)day.DayOfWeek - (int)DayOfWeek.Friday + 7) % 7)) + Hour;
    }

    /// <summary>The newest week. Last week's stays while MDBList does not answer, but not for long.</summary>
    internal Week? Now()
    {
        lock (_lock) return Load().LastOrDefault(w => w.Titles.Count > 0 && w.Start <= DateTime.Now) is { } w && w.Start > Begin(DateTime.Now).AddDays(-15) ? w : null;
    }

    /// <summary>The week to come, if its films are being looked for.</summary>
    internal Week? Next()
    {
        lock (_lock) return Load().Find(w => w.Start == Begin(DateTime.Now).AddDays(7));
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
                if (On)
                {
                    try
                    {
                        if (Now()?.Start != Begin(DateTime.Now)) fine = await MakeAsync(null, stoppingToken).ConfigureAwait(false);
                        /* (From Wednesday: two days are enough, and the list is not chosen long before) */
                        if (Second.Settings.PicksAdd && DateTime.Now >= Begin(DateTime.Now).AddDays(5) && Next() is not { Ready: true }) fine &= await PlanAsync(stoppingToken).ConfigureAwait(false);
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
    /// <param name="wanted">A list's id. Null: one whose turn it is.</param>
    internal async Task<bool> MakeAsync(string? wanted, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (await ShelvesAsync(ct).ConfigureAwait(false) is not { } shelves) return false;
            var start = Begin(DateTime.Now);
            var (before, used) = Before();
            var films = Have(BaseItemKind.Movie);
            var shows = Have(BaseItemKind.Series);

            var plan = wanted == null ? before.Find(w => w.Start == start && w.Titles.Count == 0) : null;
            foreach (var shelf in (wanted == null ? shelves.Where(l => l.Id == plan?.List).Concat(Turn(shelves, before, start)) : shelves.Where(l => l.Id == wanted)).Take(Tried))
            {
                var (status, body) = await TitlesAsync(shelf, ct).ConfigureAwait(false);
                /* (One that was taken away or made private meanwhile) */
                if (status is 403 or 404) continue;
                if (status != 200) return false;
                var titles = Choose(shelf, Ids(body?["movies"]), films, used, start, shelf.Id == plan?.List ? plan.Wanted : []);
                if (titles.Count < Least) titles = Choose(shelf, Ids(body?["shows"]), shows, used, start, []);
                if (titles.Count < Least) continue;
                var week = await NewAsync(shelf, start, ct).ConfigureAwait(false);
                week.Titles = titles;
                Put(week);
                Trouble = string.Empty;
                logger.LogInformation("Backstage: this week's picks are from the list \"{Name}\" ({Id}), {Count} titles to choose from", shelf.Name, shelf.Id, titles.Count);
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

    /// <summary>Chooses next week's list and its films, and requests those that are missing. What it can't get is made up for on Friday from what is there.</summary>
    internal async Task<bool> PlanAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!first.On)
            {
                Trouble = "seerr";
                return false;
            }

            if (await first.Line.TagsAsync(ct).ConfigureAwait(false) is not { } radarr) return Away();
            /* Without its tag a film would be downloaded, so then nothing is requested */
            if (Tag(radarr.Tags) is not { } stream)
            {
                Trouble = "tag";
                return false;
            }

            if (await ShelvesAsync(ct).ConfigureAwait(false) is not { } shelves) return false;
            var start = Begin(DateTime.Now).AddDays(7);
            var (before, used) = Before();
            /* (One that was begun, when Seerr went away in between) */
            var week = before.Find(w => w.Start == start);
            if (week != null && !shelves.Any(l => l.Id == week.List)) week = null;
            var have = Have(BaseItemKind.Movie);
            foreach (var shelf in (week != null ? shelves.Where(l => l.Id == week.List) : Turn(shelves, before, start)).Take(Tried))
            {
                var (status, body) = await TitlesAsync(shelf, ct).ConfigureAwait(false);
                if (status is 403 or 404) continue;
                if (status != 200) return false;
                var found = Ids(body?["movies"]).Where(id => !used.TryGetValue(id, out var at) || at == start || at < start.AddDays(-180)).ToList();
                if (found.Count < Shown) continue;
                week ??= await NewAsync(shelf, start, ct).ConfigureAwait(false);
                var there = Fit(shelf, found, have).ToDictionary(f => f.Id);
                var rows = new HashSet<string>(week.Wanted.Where(there.ContainsKey).Select(id => there[id].Row).Where(r => r.Length > 0), StringComparer.OrdinalIgnoreCase);
                foreach (var id in Mix(found).Where(id => !week.Wanted.Contains(id)).Take(Looked))
                {
                    if (week.Wanted.Count >= Shown) break;
                    string row;
                    if (there.TryGetValue(id, out var own)) row = own.Row;
                    /* (There, but not for everybody, or not good enough) */
                    else if (have.ContainsKey(id)) continue;
                    else
                    {
                        var (got, film) = await first.Line.SendAsync(HttpMethod.Get, $"movie/{id}", null, null, ct).ConfigureAwait(false);
                        if (got == 404) continue;
                        if (got != 200 || film == null) return Away();
                        if (!Gettable(film, shelf.Own)) continue;
                        row = Second.Text(film["collection"]?["name"]);
                        if (row.Length > 0 && rows.Contains(row)) continue;
                        var wish = new JsonObject { ["mediaType"] = "movie", ["mediaId"] = id, ["is4k"] = false };
                        /* (As the owner of Seerr, who is always its first account) */
                        await first.Line.RuleAsync(wish, film, false, 1, ct).ConfigureAwait(false);
                        /* (Seerr takes the tags of a request in place of Radarr's usual ones) */
                        var tags = (wish["tags"] as JsonArray)?.Select(Second.Number).ToHashSet() ?? [.. radarr.Usual];
                        tags.ExceptWith(radarr.Tags.Where(t => t.Name.Contains("download", StringComparison.OrdinalIgnoreCase)).Select(t => t.Id));
                        tags.Add(stream);
                        wish["serverId"] = radarr.Server;
                        wish["tags"] = new JsonArray(tags.Select(t => (JsonNode?)t).ToArray());
                        (got, _) = await first.Line.SendAsync(HttpMethod.Post, "request", null, wish, ct).ConfigureAwait(false);
                        if (got >= 500) return Away();
                        if (got is not (200 or 201)) continue;
                        week.Asked++;
                    }

                    if (row.Length > 0 && !rows.Add(row)) continue;
                    week.Wanted.Add(id);
                    Put(week);
                }

                week.Ready = true;
                Put(week);
                if (Trouble is "seerr" or "tag") Trouble = string.Empty;
                logger.LogInformation("Backstage: next week's picks are from the list \"{Name}\" ({Id}), {Count} films requested", shelf.Name, shelf.Id, week.Asked);
                return true;
            }

            return false;
        }
        finally
        {
            _one.Release();
        }

        bool Away()
        {
            Trouble = "seerr";
            return false;
        }
    }

    /// <summary>The tag for streams: the one that is entered, or the only one that has the word in it.</summary>
    private static int? Tag(List<(int Id, string Name)> tags)
    {
        var name = Second.Settings.StreamTag.Trim();
        if (name.Length == 0) return null;
        var like = tags.Where(t => t.Name.Equals(name, StringComparison.OrdinalIgnoreCase)).ToList();
        if (like.Count == 0) like = tags.Where(t => t.Name.Contains(name, StringComparison.OrdinalIgnoreCase) && !t.Name.Contains("download", StringComparison.OrdinalIgnoreCase)).ToList();
        return like.Count == 1 ? like[0].Id : null;
    }

    /// <summary>Whether a film is worth a request: nobody asked for it or took it away before, it has been out long enough to be found, and people liked it. (Who brought in a list of their own knows what is on it.)</summary>
    private static bool Gettable(JsonNode film, bool own)
    {
        double Value(string name) => film[name] is JsonValue v && v.TryGetValue<double>(out var n) ? n : 0;
        return Second.Number(film["mediaInfo"]?["status"]) is 0 or 1 && !Line.Yes(film["adult"])
            && DateTime.TryParse(Second.Text(film["releaseDate"]), CultureInfo.InvariantCulture, out var date) && date < DateTime.UtcNow.AddDays(-120)
            && (own || (Value("voteAverage") >= Good && Value("voteCount") >= 1000));
    }

    /// <summary>The weeks there were, and when each title was last on.</summary>
    private (List<Week> Weeks, Dictionary<int, DateTime> Used) Before()
    {
        List<Week> before;
        lock (_lock) before = [.. Load()];
        var used = new Dictionary<int, DateTime>();
        foreach (var w in before) foreach (var id in w.Titles.Count > 0 ? w.Titles.Take(Shown).Select(t => t.Tmdb) : w.Wanted) used[id] = w.Start;
        return (before, used);
    }

    /// <summary>A week with this list, and no titles yet.</summary>
    private async Task<Week> NewAsync(Shelf shelf, DateTime start, CancellationToken ct)
    {
        var by = string.Empty;
        if (shelf.From.Length == 0)
        {
            var (_, list) = await AskAsync("lists/" + shelf.Id, ct).ConfigureAwait(false);
            by = Second.Text((list is JsonArray { Count: > 0 } all ? all[0] : list as JsonObject)?["user_name"]).Trim();
            /* (Some names there are made from an e-mail address) */
            if (by.Contains('@', StringComparison.Ordinal) || by.EndsWith("-com", StringComparison.OrdinalIgnoreCase)) by = string.Empty;
        }

        return new() { Start = start, List = shelf.Id, Name = shelf.Name, NameDe = shelf.NameDe, By = by, From = shelf.From };
    }

    private void Put(Week week)
    {
        lock (_lock)
        {
            var all = Load();
            all.RemoveAll(w => w.Start == week.Start);
            all.Add(week);
            all.Sort((a, b) => a.Start.CompareTo(b.Start));
            if (all.Count > Kept) all.RemoveRange(0, all.Count - Kept);
            Save();
        }
    }

    private Task<(int Status, JsonNode? Body)> TitlesAsync(Shelf shelf, CancellationToken ct)
        => AskAsync($"{(shelf.Own ? "external/lists/" + shelf.Id[1..] : "lists/" + shelf.Id)}/items?limit={Longest}", ct);

    private static List<int> Ids(JsonNode? titles) => (titles as JsonArray)?.Where(t => Second.Number(t?["adult"]) == 0)
        .Select(t => Second.Number(t?["ids"]?["tmdb"]) is > 0 and var id ? id : Second.Number(t?["id"])).Where(id => id > 0).Distinct().ToList() ?? [];

    /// <summary>Asks MDBList. The key is part of the address, so addresses are not logged.</summary>
    private async Task<(int Status, JsonNode? Body)> AskAsync(string path, CancellationToken ct)
    {
        try
        {
            using var answer = await _http.GetAsync(new Uri($"{path}{(path.Contains('?', StringComparison.Ordinal) ? '&' : '?')}apikey={Uri.EscapeDataString(Second.Settings.ListsKey.Trim())}", UriKind.Relative), ct).ConfigureAwait(false);
            var status = (int)answer.StatusCode;
            Trouble = status switch { 200 when Trouble is "nokey" or "key" or "limit" or "away" => string.Empty, 200 or 403 or 404 => Trouble, 401 => "key", 429 => "limit", _ => "away" };
            return (status, status == 200 ? JsonNode.Parse(await answer.Content.ReadAsStringAsync(ct).ConfigureAwait(false)) : null);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            Trouble = "away";
            return (502, null);
        }
    }

    /// <summary>The lists there are. Those in the account are asked for once a day. Null: no answer.</summary>
    internal async Task<IReadOnlyList<Shelf>?> ShelvesAsync(CancellationToken ct, bool anew = false)
    {
        var key = Second.Settings.ListsKey.Trim();
        if (key.Length == 0)
        {
            Trouble = "nokey";
            return null;
        }

        if (anew || _ownAt.Key != key || DateTime.UtcNow - _ownAt.At > TimeSpan.FromHours(20))
        {
            var (status, all) = await AskAsync("external/lists/user", ct).ConfigureAwait(false);
            if (status is not (200 or 403 or 404)) return null;
            var own = new List<Shelf>();
            foreach (var l in all as JsonArray ?? [])
            {
                var (id, name, site) = (Second.Number(l?["id"]), Second.Text(l?["name"]).Trim(), Second.Text(l?["source"]));
                site = site.Length == 0 ? "MDBList" : site.Equals("imdb", StringComparison.OrdinalIgnoreCase) ? "IMDb" : char.ToUpperInvariant(site[0]) + site[1..];
                if (id > 0 && name.Length > 0) own.Add(new("e" + id.ToString(CultureInfo.InvariantCulture), name, name, Season(name), site, true));
            }

            (_own, _ownAt) = (own, (DateTime.UtcNow, key));
        }

        var not = Second.Settings.ListsNot.Split('\n', StringSplitOptions.TrimEntries);
        return _own.Concat(Shelf.All).Where(l => !not.Contains(l.Id)).ToList();
    }

    private static string Season(string name) => Christmas().IsMatch(name) ? "christmas" : Halloween().IsMatch(name) ? "halloween" : Valentine().IsMatch(name) ? "valentine" : string.Empty;

    [GeneratedRegex(@"christmas|xmas|x-mas|weihnacht|holiday season", RegexOptions.IgnoreCase)]
    private static partial Regex Christmas();

    [GeneratedRegex(@"hallowe.?en|spooky season", RegexOptions.IgnoreCase)]
    private static partial Regex Halloween();

    [GeneratedRegex(@"valentine", RegexOptions.IgnoreCase)]
    private static partial Regex Valentine();

    /// <summary>The lists in the order in which they are tried: a season's first, then the owner's own, then the others. Each comes back after a year at the earliest, as long as others are left.</summary>
    private static IEnumerable<Shelf> Turn(IReadOnlyList<Shelf> shelves, List<Week> before, DateTime start)
    {
        /* (A week counts by its Sunday) */
        var day = start.AddDays(2);
        var number = (day.Month * 100) + day.Day;
        /* -1: another time of the year. 1: now. 0: always */
        int Season(Shelf l) => l.Time switch
        {
            "christmas" => number is >= 1129 and <= 1226 ? 1 : -1,
            "halloween" => number is >= 1016 and <= 1031 ? 1 : -1,
            "valentine" => number is >= 208 and <= 217 ? 1 : -1,
            "summer" => number is >= 701 and <= 831 ? 1 : -1,
            "autumn" => number is >= 925 and <= 1115 ? 1 : -1,
            _ => 0,
        };
        DateTime Last(Shelf l) => before.LastOrDefault(w => w.List == l.Id)?.Start ?? DateTime.MinValue;
        return shelves.Select(l => (List: l, Season: Season(l), Last: Last(l), Luck: Random.Shared.Next()))
            .Where(x => x.Season >= 0 && x.Last != start)
            .OrderBy(x => x.Last > start.AddDays(-360) ? x.Last : DateTime.MinValue)
            .ThenByDescending(x => x.Season).ThenByDescending(x => x.List.Own).ThenBy(x => x.Luck)
            .Select(x => x.List).ToList();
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

    /// <summary>What of a list is there for most people, in its order.</summary>
    private List<(int Id, List<Guid> Items, string Row)> Fit(Shelf shelf, List<int> found, Dictionary<int, List<BaseItem>> have)
    {
        var (theirs, anime) = (second.Libraries(), second.Anime());
        var fit = new List<(int Id, List<Guid> Items, string Row)>();
        foreach (var id in found.Where(have.ContainsKey))
        {
            /* (The lists hold a dud now and then) */
            if (!shelf.Own && have[id][0].CommunityRating is < Good) continue;
            var copies = new List<(bool Theirs, Guid Id)>();
            foreach (var item in have[id])
            {
                var folders = library.GetCollectionFolders(item).Select(f => f.Id).ToList();
                if (folders.Count == 0 || folders.Any(anime.Contains)) continue;
                copies.Add((folders.All(theirs.Contains), item.Id));
            }

            /* (What is there in the second language only would be missing for most) */
            if (!copies.Exists(c => !c.Theirs)) continue;
            fit.Add((id, copies.OrderBy(c => c.Theirs).Select(c => c.Id).ToList(), (have[id][0] as Movie)?.CollectionName ?? string.Empty));
        }

        return fit;
    }

    /// <summary>Three from the top of a list, four from further down, then all others.</summary>
    private static IEnumerable<T> Mix<T>(List<T> all)
    {
        var (known, rest) = (all.Take(10).ToArray(), all.Skip(10).ToArray());
        Random.Shared.Shuffle(known);
        Random.Shared.Shuffle(rest);
        return known.Take(3).Concat(rest.Take(4)).Concat(known.Skip(3)).Concat(rest.Skip(4));
    }

    /// <summary>The week's titles, in the list's order: first those that were got for it. None that was on lately, and one of a series of films only, as long as there are others.</summary>
    private List<Pick> Choose(Shelf shelf, List<int> found, Dictionary<int, List<BaseItem>> have, Dictionary<int, DateTime> used, DateTime start, List<int> wanted)
    {
        var fit = Fit(shelf, found, have);
        var fresh = fit.Where(f => !used.TryGetValue(f.Id, out var at) || at == start || at < start.AddDays(-180)).ToList();
        if (fresh.Count < Least) fresh = fit;
        var (taken, later, rows) = (new List<(int Id, List<Guid> Items, string Row)>(), new List<(int Id, List<Guid> Items, string Row)>(), new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        foreach (var one in Mix(fresh).OrderByDescending(f => wanted.Contains(f.Id)))
        {
            if (taken.Count < Shown && (one.Row.Length == 0 || rows.Add(one.Row))) taken.Add(one);
            else later.Add(one);
        }

        return taken.OrderBy(t => found.IndexOf(t.Id)).Concat(later.Take(Spare)).Select(t => new Pick { Tmdb = t.Id, Items = t.Items }).ToList();
    }

    private List<Week> Load()
    {
        if (_all != null) return _all;
        if (Store is not { } f || !File.Exists(f)) return _all = [];
        try
        {
            _all = JsonSerializer.Deserialize<List<Week>>(File.ReadAllText(f)) ?? [];
            /* (A list that got a better name in an update) */
            foreach (var w in _all) if (Array.Find(Shelf.All, l => l.Id == w.List) is { } shelf) (w.Name, w.NameDe) = (shelf.Name, shelf.NameDe);
            return _all;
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

    /// <summary>This week's list, and its titles as Jellyfin's own numbers.</summary>
    [HttpGet]
    public ActionResult Get()
    {
        Response.Headers.CacheControl = "no-store";
        if (!Picks.On || picks.Now() is not { } week) return Ok(new { On = false });
        return Ok(new { On = true, week.Name, week.NameDe, week.By, week.From, Next = week.Start.AddDays(7).ToUniversalTime(), Items = picks.For(week, Me).Select(i => i.ToString("N")) });
    }

    /// <summary>For the settings page: the lists there are, and whether something is in the way.</summary>
    [HttpGet("Lists")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public async Task<ActionResult> All(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var all = await picks.ShelvesAsync(ct, true).ConfigureAwait(false);
        var now = picks.Now();
        var next = picks.Next();
        return Ok(new { Now = now?.List, now?.Name, By = now?.From is { Length: > 0 } from ? from : now?.By, Next = next?.Name, next?.Asked, picks.Trouble, Lists = all?.Select(l => new { l.Id, l.Name, l.Own }) ?? [] });
    }

    /// <summary>Another list for this week.</summary>
    /// <param name="list">Its id. Empty: any.</param>
    [HttpPost("Switch")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public async Task<ActionResult> Switch([FromQuery] string? list, CancellationToken ct)
        => Ok(new { Works = await picks.MakeAsync(string.IsNullOrEmpty(list) ? null : list, ct).ConfigureAwait(false), picks.Trouble });
}
