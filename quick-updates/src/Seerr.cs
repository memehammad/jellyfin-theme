using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Configuration;
using MediaBrowser.Model.Globalization;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>A person's account in a Seerr, and what it may do there.</summary>
public sealed record Account(int Id, long Rights)
{
    internal bool Any(long rights) => (Rights & (2 | rights)) != 0;

    /// <summary>Whoever decides about requests there, or may choose server and folder. Seerr leaves its own rules out for them.</summary>
    internal bool Manages => Any(16 | 8192);

    internal bool MayAsk(bool show) => Any(32 | (show ? 524288 : 262144));

    internal bool NeedsNoYes(bool show) => Any(16 | 128 | (show ? 512 : 256));
}

/// <summary>Talks to one Seerr. Its key stays here, and Seerr itself decides what the person who asks may do.</summary>
public sealed class Line(Func<(string Url, string Key)> at, string name, ILogger logger) : IDisposable
{
    private static readonly TimeSpan Keep = TimeSpan.FromMinutes(10);
    private readonly HttpClient _http = new(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(5), AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
    private readonly ConcurrentDictionary<string, (string Name, string? Poster, string? Date, string? Year)> _titles = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private Dictionary<Guid, Account> _users = [];
    private HashSet<string> _keys = [];
    private string _from = string.Empty;
    private long _usersAt = long.MinValue / 2, _keysAt = long.MinValue / 2, _mainAt = long.MinValue / 2, _rulesAt = long.MinValue / 2;
    private (bool Parts, bool Specials) _main = (true, false);
    private JsonArray? _rules;

    public void Dispose()
    {
        _http.Dispose();
        _one.Dispose();
    }

    /// <summary>Asks Seerr, as somebody or as its owner.</summary>
    internal async Task<(int Status, JsonNode? Body)> SendAsync(HttpMethod method, string path, int? user, object? body, CancellationToken ct, string? url = null, string? key = null)
    {
        var (usual, own) = at();
        using var ask = new HttpRequestMessage(method, (url ?? usual).Trim().TrimEnd('/') + "/api/v1/" + path);
        ask.Headers.TryAddWithoutValidation("X-Api-Key", (key ?? own).Trim());
        if (user is { } id) ask.Headers.Add("X-Api-User", id.ToString(CultureInfo.InvariantCulture));
        if (body != null) ask.Content = JsonContent.Create(body);
        try
        {
            using var answer = await _http.SendAsync(ask, ct).ConfigureAwait(false);
            var text = await answer.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            return ((int)answer.StatusCode, text.Length > 0 ? JsonNode.Parse(text) : null);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Backstage: {Which} Seerr did not answer as expected: {Reason}", name, e.Message);
            return (502, null);
        }
    }

    /// <summary>The person's account there, or null without one.</summary>
    internal async Task<Account?> WhoAsync(Guid jellyfin, bool make, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            Fresh();
            var age = Environment.TickCount64 - _usersAt;
            /* Somebody it does not know can have got an account a moment ago */
            if (age > Keep.TotalMilliseconds || (!_users.ContainsKey(jellyfin) && age > 15_000)) await ReadUsersAsync(ct).ConfigureAwait(false);
            if (_users.TryGetValue(jellyfin, out var known)) return known;
            if (!make) return null;
            var (status, _) = await SendAsync(HttpMethod.Post, "user/import-from-jellyfin", null, new { jellyfinUserIds = new[] { jellyfin.ToString("N") } }, ct).ConfigureAwait(false);
            if (status is < 200 or > 299) return null;
            await ReadUsersAsync(ct).ConfigureAwait(false);
            return _users.GetValueOrDefault(jellyfin);
        }
        finally
        {
            _one.Release();
        }
    }

    /// <summary>The keys of the Sonarrs and Radarrs that it uses: so a download is known to be one of its own.</summary>
    internal async Task<HashSet<string>> ServicesAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            Fresh();
            if (Environment.TickCount64 - _keysAt < (_keys.Count > 0 ? Keep.TotalMilliseconds : 60_000)) return _keys;
            _keysAt = Environment.TickCount64;
            var keys = new HashSet<string>();
            foreach (var kind in new[] { "radarr", "sonarr" })
            {
                var (_, list) = await SendAsync(HttpMethod.Get, "settings/" + kind, null, null, ct).ConfigureAwait(false);
                if (list is JsonArray all) keys.UnionWith(all.Select(s => Second.Text(s?["apiKey"])).Where(k => k.Length > 0));
            }

            if (keys.Count > 0) _keys = keys;
            return _keys;
        }
        finally
        {
            _one.Release();
        }
    }

    /// <summary>A title's name and picture, asked for once.</summary>
    internal async Task<(string Name, string? Poster, string? Date, string? Year)> TitleAsync(string type, int id, CancellationToken ct)
    {
        var key = type + id;
        if (_titles.TryGetValue(key, out var known)) return known;
        var (status, d) = await SendAsync(HttpMethod.Get, $"{type}/{id}", null, null, ct).ConfigureAwait(false);
        if (status != 200 || d == null) return (string.Empty, null, null, null);
        var date = Second.Text(d["releaseDate"] ?? d["firstAirDate"]);
        var poster = Second.Text(d["posterPath"]);
        known = (Second.Text(d["title"] ?? d["name"]), poster.Length > 0 ? "https://image.tmdb.org/t/p/w342" + poster : null, date.Length > 0 ? date : null, date.Length >= 4 ? date[..4] : null);
        if (_titles.Count > 2000) _titles.Clear();
        return _titles[key] = known;
    }

    /// <summary>Whether it takes single seasons, and specials. The last answer while it is away.</summary>
    internal async Task<(bool Parts, bool Specials)> MainAsync(CancellationToken ct)
    {
        Fresh();
        if (Environment.TickCount64 - _mainAt < 60_000) return _main;
        var (status, body) = await SendAsync(HttpMethod.Get, "settings/main", null, null, ct).ConfigureAwait(false);
        if (status != 200 || body is not JsonObject) return _main;
        _mainAt = Environment.TickCount64;
        return _main = (body["partialRequestsEnabled"] is not JsonValue p || !p.TryGetValue<bool>(out var parts) || parts, body["enableSpecialEpisodes"] is JsonValue s && s.TryGetValue<bool>(out var specials) && specials);
    }

    /// <summary>Seerr's own rules ("anime goes to that folder"). Older ones leave them out for administrators, whose page applies them instead.</summary>
    /// <param name="body">The request, which gets what the best rule says.</param>
    internal async Task RuleAsync(JsonObject body, JsonNode title, bool show, int user, CancellationToken ct)
    {
        Fresh();
        if (Environment.TickCount64 - _rulesAt > Keep.TotalMilliseconds)
        {
            var (status, all) = await SendAsync(HttpMethod.Get, "overrideRule", null, null, ct).ConfigureAwait(false);
            if (status == 200) (_rules, _rulesAt) = (all as JsonArray, Environment.TickCount64);
        }

        if (_rules is not { Count: > 0 } rules) return;
        var (kind, service) = show ? ("sonarr", "sonarrServiceId") : ("radarr", "radarrServiceId");
        var (_, list) = await SendAsync(HttpMethod.Get, "service/" + kind, null, null, ct).ConfigureAwait(false);
        var server = (list as JsonArray)?.FirstOrDefault(s => Yes(s?["isDefault"]) && !Yes(s?["is4k"]))?["id"];
        if (server == null) return;
        const int Anime = 210024;
        HashSet<int> genres = Ids(title["genres"]), words = Ids(title["keywords"]);
        var best = rules.Where(r => r?[service] is JsonValue v && v.TryGetValue<int>(out var n) && n == Second.Number(server)).Select(r => r!).Where(r =>
        {
            var (g, k, u, l) = (Numbers(r["genre"]), Numbers(r["keywords"]), Numbers(r["users"]), Second.Text(r["language"]));
            return (!show || !words.Contains(Anime) || k.Contains(Anime)) && (u.Count == 0 || u.Contains(user)) && (g.Count == 0 || g.Overlaps(genres)) && (k.Count == 0 || k.Overlaps(words))
                && (l.Length == 0 || l.Split('|').Contains(Second.Text(title["originalLanguage"]), StringComparer.OrdinalIgnoreCase));
        }).MaxBy(r => new[] { "genre", "language", "keywords" }.Count(f => Second.Text(r[f]).Length > 0));
        if (best == null) return;
        body["serverId"] = Second.Number(server);
        if (best["profileId"] is JsonValue profile) body["profileId"] = profile.DeepClone();
        if (Second.Text(best["rootFolder"]) is { Length: > 0 } folder) body["rootFolder"] = folder;
        if (Numbers(best["tags"]) is { Count: > 0 } tags) body["tags"] = new JsonArray(tags.Select(t => (JsonNode?)t).ToArray());
    }

    /// <summary>The tags of the usual Radarr, and those that it gives every film. Null: no answer, or no such Radarr.</summary>
    internal async Task<(int Server, List<(int Id, string Name)> Tags, HashSet<int> Usual)?> TagsAsync(CancellationToken ct)
    {
        var (_, list) = await SendAsync(HttpMethod.Get, "service/radarr", null, null, ct).ConfigureAwait(false);
        if ((list as JsonArray)?.FirstOrDefault(s => Yes(s?["isDefault"]) && !Yes(s?["is4k"])) is not { } server) return null;
        var id = Second.Number(server["id"]);
        var (status, all) = await SendAsync(HttpMethod.Get, $"service/radarr/{id}", null, null, ct).ConfigureAwait(false);
        if (status != 200 || all?["tags"] is not JsonArray tags) return null;
        return (id, tags.Select(t => (Second.Number(t?["id"]), Second.Text(t?["label"]))).ToList(), Numbers(server["activeTags"]));
    }

    internal static bool Yes(JsonNode? node) => node is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    private static HashSet<int> Ids(JsonNode? list) => (list as JsonArray)?.Select(x => Second.Number(x?["id"])).ToHashSet() ?? [];

    private static HashSet<int> Numbers(JsonNode? node) => node is JsonArray a ? a.Select(x => int.TryParse(x?.ToString(), out var n) ? n : 0).ToHashSet()
        : Second.Text(node).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(x => int.TryParse(x, out var n) ? n : 0).ToHashSet();

    private void Fresh()
    {
        var (url, key) = at();
        var from = url + "\n" + key;
        if (from == _from) return;
        (_from, _users, _keys, _rules) = (from, [], [], null);
        _usersAt = _keysAt = _mainAt = _rulesAt = long.MinValue / 2;
        _titles.Clear();
    }

    private async Task ReadUsersAsync(CancellationToken ct)
    {
        _usersAt = Environment.TickCount64;
        var (status, body) = await SendAsync(HttpMethod.Get, "user?take=1000", null, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray all) return;
        var users = new Dictionary<Guid, Account>();
        foreach (var u in all) if (Guid.TryParse(Second.Text(u?["jellyfinUserId"]), out var id) && Second.Number(u!["id"]) > 0) users.TryAdd(id, new(Second.Number(u["id"]), u["permissions"] is JsonValue p && p.TryGetValue<long>(out var rights) ? rights : 0));
        _users = users;
    }
}

/// <summary>The usual Seerr, as it is entered in Jellyfin Enhanced.</summary>
public sealed class First : IDisposable
{
    private readonly Source _source;

    public First(Source source, ILogger<First> logger)
    {
        _source = source;
        Line = new(() => (Address(source.Now().Seerrs) ?? string.Empty, source.Now().SeerrKey), "the usual", logger);
    }

    internal Line Line { get; }

    internal Rules Rules => _source.Now().Rules ?? new();

    internal bool On => Rules.On && Address(_source.Now().Seerrs) != null && _source.Now().SeerrKey.Length > 0;

    public void Dispose() => Line.Dispose();

    internal static string? Address(string all) => all.Split(['\n', '\r', ','], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
        .Select(u => u.TrimEnd('/')).FirstOrDefault(u => Uri.TryCreate(u, UriKind.Absolute, out var a) && a.Scheme is "http" or "https");

    /// <summary>People who are kept out of Seerr there.</summary>
    internal bool Shuts(Guid who) => Rules.Not.Split([',', '\n', ';', ' '], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Any(x => Guid.TryParse(x, out var id) && id == who);
}

/// <summary>A person's limits in Jellyfin for age and tags, for titles that only Seerr knows. Decided as Jellyfin does for its own; what can't be checked is not shown.</summary>
public sealed class Limits(ILocalizationManager ratings, MediaBrowser.Controller.Configuration.IServerConfigurationManager server)
{
    private readonly ConcurrentDictionary<string, (Mark Mark, long At)> _marks = new();

    private sealed record Mark(int? Score, int? Sub, bool Adult, HashSet<string> Words, HashSet<string> Genres);

    internal static bool Any(MediaBrowser.Model.Users.UserPolicy p) => p.MaxParentalRating != null || p.BlockedTags is { Length: > 0 } || p.AllowedTags is { Length: > 0 }
        || p.BlockUnratedItems?.Any(u => u is UnratedItem.Movie or UnratedItem.Series) == true;

    /// <summary>Whether somebody may see a title.</summary>
    internal async Task<bool> MayAsync(MediaBrowser.Model.Users.UserPolicy p, string except, Line line, string type, int id, CancellationToken ct, JsonNode? known = null)
    {
        if (!Any(p)) return true;
        var key = type + id;
        if (!_marks.TryGetValue(key, out var kept) || Environment.TickCount64 - kept.At > 86_400_000)
        {
            if (known == null)
            {
                (var status, known) = await line.SendAsync(HttpMethod.Get, $"{type}/{id}", null, null, ct).ConfigureAwait(false);
                if (status != 200) return false;
            }

            if (known is not JsonObject) return false;
            if (_marks.Count > 20_000) _marks.Clear();
            kept = _marks[key] = (Read(known, type == "tv"), Environment.TickCount64);
        }

        var m = kept.Mark;
        if (m.Adult) return false;
        if (m.Score is not { } score)
        {
            if (p.BlockUnratedItems?.Contains(type == "tv" ? UnratedItem.Series : UnratedItem.Movie) == true) return false;
        }
        else if (p.MaxParentalRating is { } most && (score > most || (score == most && p.MaxParentalSubRating is { } sub && (m.Sub ?? 0) > sub))) return false;
        /* (Genres become no tags in the library: they can only keep a title out) */
        if ((p.BlockedTags ?? []).Any(t => m.Words.Contains(t.Trim()) || m.Genres.Contains(t.Trim()))) return false;
        var need = (p.AllowedTags ?? []).Where(t => !Left(t, except)).ToList();
        return need.Count == 0 || need.Any(t => m.Words.Contains(t.Trim()));
    }

    /// <summary>Tags that Jellyfin Enhanced's settings leave out for Seerr, as patterns, one per line.</summary>
    private static bool Left(string tag, string except)
    {
        try
        {
            return except.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Any(x => Regex.IsMatch(tag, x, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(200)));
        }
        catch (Exception e) when (e is ArgumentException or RegexMatchTimeoutException)
        {
            return false;
        }
    }

    private Mark Read(JsonNode d, bool show)
    {
        var land = string.IsNullOrWhiteSpace(server.Configuration.MetadataCountryCode) ? "US" : server.Configuration.MetadataCountryCode.Trim().ToUpperInvariant();
        var all = (d[show ? "contentRatings" : "releases"]?["results"] as JsonArray)?.Where(r => r != null).ToList() ?? [];
        string? Of(JsonNode? r) => r == null ? null : show ? Second.Text(r["rating"]) : (r["release_dates"] as JsonArray)?.OrderBy(x => Second.Number(x?["type"]) == 3 ? 0 : 1).Select(x => Second.Text(x?["certification"])).FirstOrDefault(c => c.Length > 0);
        JsonNode? In(string code) => all.FirstOrDefault(r => Second.Text(r!["iso_3166_1"]).Equals(code, StringComparison.OrdinalIgnoreCase));
        var from = new[] { In(land), In("US"), show ? all.FirstOrDefault() : null }.FirstOrDefault(r => Of(r) is { Length: > 0 });
        var score = Of(from) is { Length: > 0 } said ? ratings.GetRatingScore(said, Second.Text(from!["iso_3166_1"])) : null;
        return new(score?.Score, score?.SubScore, Line.Yes(d["adult"]), Names(d["keywords"]), Names(d["genres"]));
    }

    private static HashSet<string> Names(JsonNode? list) => (list as JsonArray)?.Select(x => Second.Text(x?["name"]).Trim()).Where(n => n.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase) ?? [];
}

/// <summary>What the theme asks one of the two Seerrs. Who may ask at all is said by the two below.</summary>
public abstract class SeerrController(Line line, Limits limits, IUserManager users, ILibraryManager library) : ControllerBase
{
    private const int Most = 500;

    protected IUserManager Users => users;

    protected Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    /// <summary>Whether this person may ask this Seerr.</summary>
    protected abstract bool May();

    /// <summary>Their account. With the first request one may be made.</summary>
    protected abstract Task<Account?> WhoAsync(bool request, CancellationToken ct);

    /// <summary>Whether somebody without an account may look around, because the first request makes one.</summary>
    protected virtual bool Later => false;

    protected virtual string Except => string.Empty;

    protected virtual bool Watchlist => false;

    [HttpGet("Search")]
    public Task<ActionResult> Search([FromQuery] string query, CancellationToken ct, [FromQuery] int page = 1, [FromQuery] string? language = null)
        => ListAsync($"search?query={Uri.EscapeDataString(query.Trim())}&page={Math.Clamp(page, 1, Most)}{(language != null && Regex.IsMatch(language, "^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$", RegexOptions.NonBacktracking) ? "&language=" + language : string.Empty)}", ct);

    [HttpGet("Popular")]
    public Task<ActionResult> Popular([FromQuery] string? type, CancellationToken ct, [FromQuery] int page = 1)
        => ListAsync($"discover/{type switch { "movie" => "movies", "tv" => "tv", _ => "trending" }}?page={Math.Clamp(page, 1, Most)}", ct);

    /// <summary>A show's seasons: what themes before 1.5.7.0 of this add-on ask.</summary>
    [HttpGet("Show/{id:int}")]
    public Task<ActionResult> Show(int id, CancellationToken ct) => Title("tv", id, ct);

    /// <summary>Everything about one title, and what of it is asked for or there.</summary>
    [HttpGet("Title/{type}/{id:int}")]
    public async Task<ActionResult> Title(string type, int id, CancellationToken ct)
    {
        if (type is not ("movie" or "tv") || id <= 0) return BadRequest();
        if (!May() || Policy() is not { } policy) return NotFound();
        var me = await WhoAsync(false, ct).ConfigureAwait(false);
        if (me == null && !Later) return StatusCode(403);
        var asked = line.MainAsync(ct);
        var (status, d) = await line.SendAsync(HttpMethod.Get, $"{type}/{id}", me?.Id, null, ct).ConfigureAwait(false);
        var main = await asked.ConfigureAwait(false);
        if (status != 200 || d is not JsonObject title) return StatusCode(status == 404 ? 404 : 502);
        if (!await limits.MayAsync(policy, Except, line, type, id, ct, title).ConfigureAwait(false)) return NotFound();
        Clean(title, me);
        title["seasonsApart"] = main.Parts;
        title["withSpecials"] = main.Specials;
        return Content(title.ToJsonString(), "application/json");
    }

    /// <summary>The person's own requests, in the shape that Jellyfin Enhanced gives them.</summary>
    [HttpGet("Requests")]
    public async Task<ActionResult> Requests(CancellationToken ct, [FromQuery] int page = 1)
    {
        Response.Headers.CacheControl = "no-store";
        if (!May() || Policy() is not { } policy) return NotFound();
        if (await WhoAsync(false, ct).ConfigureAwait(false) is not { } me) return Ok(new { requests = Array.Empty<object>(), totalPages = 0 });
        var (status, body) = await line.SendAsync(HttpMethod.Get, $"request?take=30&skip={(Math.Clamp(page, 1, Most) - 1) * 30}&filter=all&sort=added&requestedBy={me.Id}", me.Id, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray all) return StatusCode(502);
        using var few = new SemaphoreSlim(6);
        var rows = await Task.WhenAll(all.Where(r => r != null && (r["requestedBy"]?["id"] is not JsonValue by || Second.Number(by) == me.Id)).Select(async r =>
        {
            var (type, id, media) = (Second.Text(r!["type"]), Second.Number(r["media"]?["tmdbId"]), r["media"]);
            await few.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                var real = type is "movie" or "tv" && id > 0;
                if (real && !await limits.MayAsync(policy, Except, line, type, id, ct).ConfigureAwait(false)) return null;
                var t = real ? await line.TitleAsync(type, id, ct).ConfigureAwait(false) : default;
                var item = Second.Text(media?["jellyfinMediaId"]);
                return new
                {
                    type,
                    tmdbId = id,
                    title = t.Name,
                    year = t.Year,
                    posterUrl = t.Poster,
                    is4k = Line.Yes(r["is4k"]),
                    requestStatus = Second.Number(r["status"]),
                    mediaStatus = Second.Number(media?["status"]) switch { 2 => "Pending", 3 => "Processing", 4 => "Partially Available", 5 => "Available", 6 => "Blocklisted", 7 => "Deleted", _ => "Requested" },
                    createdAt = Second.Text(r["createdAt"]),
                    jellyfinMediaId = item.Length > 0 && Sees(item) ? item : null,
                    isComingSoon = DateTime.TryParse(t.Date, CultureInfo.InvariantCulture, out var date) && date > DateTime.UtcNow,
                };
            }
            finally
            {
                few.Release();
            }
        })).ConfigureAwait(false);
        return new JsonResult(new { requests = rows.Where(r => r != null), totalPages = Second.Number(body["pageInfo"]?["pages"]) }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    /// <summary>Requests a film, or seasons of a show. Seerr checks the person's rights and limits.</summary>
    [HttpPost("Request")]
    public async Task<ActionResult> Ask([FromBody] Wish wish, CancellationToken ct)
    {
        if (!May() || Policy() is not { } policy) return NotFound();
        var show = wish.Type == "tv";
        if (wish.Type is not ("movie" or "tv") || wish.Id <= 0 || (show && wish.Seasons is not { Length: > 0 and < 200 })) return BadRequest();
        if (await WhoAsync(true, ct).ConfigureAwait(false) is not { } me) return StatusCode(403, new { Reason = "account" });
        var (found, title) = await line.SendAsync(HttpMethod.Get, $"{wish.Type}/{wish.Id}", me.Id, null, ct).ConfigureAwait(false);
        if (found != 200 || title == null) return StatusCode(502, new { Reason = "failed" });
        if (!await limits.MayAsync(policy, Except, line, wish.Type, wish.Id, ct, title).ConfigureAwait(false)) return StatusCode(403, new { Reason = "rights" });
        var body = new JsonObject { ["mediaType"] = wish.Type, ["mediaId"] = wish.Id, ["is4k"] = false };
        if (show)
        {
            body["seasons"] = new JsonArray(wish.Seasons!.Distinct().Select(n => (JsonNode?)n).ToArray());
            /* TMDB does not know every show's number at TVDB. Without it Seerr takes the request and Sonarr drops it */
            if (Second.Number(title["externalIds"]?["tvdbId"]) == 0)
            {
                var number = Second.Number(title["mediaInfo"]?["tvdbId"]);
                if (number == 0) number = await TvdbAsync(title, wish.Id, ct).ConfigureAwait(false);
                if (number == 0) return StatusCode(409, new { Reason = "number" });
                body["tvdbId"] = number;
            }
        }

        if (me.Manages) await line.RuleAsync(body, title, show, me.Id, ct).ConfigureAwait(false);
        var (status, answer) = await line.SendAsync(HttpMethod.Post, "request", me.Id, body, ct).ConfigureAwait(false);
        if (status is >= 200 and < 300)
        {
            /* (202: there was nothing left to ask for) */
            if (status == 202 && answer?["id"] == null) return StatusCode(409, new { Reason = "there" });
            if (Watchlist) await line.SendAsync(HttpMethod.Post, "watchlist", me.Id, new { tmdbId = wish.Id, mediaType = wish.Type, title = Second.Text(title["title"] ?? title["name"]) }, ct).ConfigureAwait(false);
            return Ok(new { Status = Second.Number(answer?["status"]) });
        }

        var said = Second.Text(answer?["message"]);
        return StatusCode(status is 403 or 409 ? status : 502, new { Reason = said.Contains("uota", StringComparison.Ordinal) ? "quota" : status == 403 ? "rights" : status == 409 ? "there" : "failed" });
    }

    private MediaBrowser.Model.Users.UserPolicy? Policy() => users.GetUserById(Me) is { } user ? users.GetUserDto(user).Policy : null;

    /// <summary>Whether the library shows them this: Seerr also names what they have no access to, or what is gone.</summary>
    private bool Sees(string item) => Guid.TryParse(item, out var id) && library.GetItemById(id) is { } i && users.GetUserById(Me) is { } user && i.IsVisibleStandalone(user);

    private async Task<int> TvdbAsync(JsonNode title, int id, CancellationToken ct)
    {
        var (_, found) = await line.SendAsync(HttpMethod.Get, $"service/sonarr/lookup/{id}", null, null, ct).ConfigureAwait(false);
        var names = new[] { Second.Text(title["name"]), Second.Text(title["originalName"]) };
        var year = Second.Text(title["firstAirDate"]) is { Length: >= 4 } date && int.TryParse(date[..4], out var y) ? y : 0;
        /* Only what is surely the same show: another one would be downloaded in its place */
        var same = (found as JsonArray)?.Where(s => names.Contains(Second.Text(s?["title"]), StringComparer.OrdinalIgnoreCase) && (year == 0 || Math.Abs(Second.Number(s?["year"]) - year) <= 1)).Select(s => Second.Number(s?["tvdbId"])).Where(n => n > 0).Distinct().ToList();
        return same is { Count: 1 } ? same[0] : 0;
    }

    private async Task<ActionResult> ListAsync(string path, CancellationToken ct)
    {
        if (!May() || Policy() is not { } policy) return NotFound();
        var me = await WhoAsync(false, ct).ConfigureAwait(false);
        if (me == null && !Later) return StatusCode(403);
        var (status, body) = await line.SendAsync(HttpMethod.Get, path, me?.Id, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray all) return StatusCode(status == 404 ? 404 : 502);
        var titles = all.Where(t => Second.Text(t?["mediaType"]) is "movie" or "tv").Select(t => t!).ToList();
        if (Limits.Any(policy))
        {
            using var few = new SemaphoreSlim(8);
            var may = await Task.WhenAll(titles.Select(async t =>
            {
                await few.WaitAsync(ct).ConfigureAwait(false);
                try
                {
                    return !Line.Yes(t["adult"]) && await limits.MayAsync(policy, Except, line, Second.Text(t["mediaType"]), Second.Number(t["id"]), ct).ConfigureAwait(false);
                }
                finally
                {
                    few.Release();
                }
            })).ConfigureAwait(false);
            titles = titles.Where((_, i) => may[i]).ToList();
        }

        foreach (var t in titles) Clean(t, me);
        return new JsonResult(new { totalPages = Second.Number(body["totalPages"]), results = titles }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    /// <summary>Of what Seerr knows about a title's requests only what a page needs: not its people, and no addresses of Sonarr and Radarr.</summary>
    private void Clean(JsonNode title, Account? me)
    {
        if (title["mediaInfo"] is not JsonObject info) return;
        var clean = new JsonObject();
        foreach (var name in new[] { "status", "tmdbId", "tvdbId" }) if (info[name] is JsonValue v) clean[name] = v.DeepClone();
        var item = Second.Text(info["jellyfinMediaId"]);
        if (item.Length > 0 && Sees(item)) clean["jellyfinMediaId"] = item;
        else if (item.Length > 0) clean["jellyfinMediaIdHidden"] = true;
        clean["downloadStatus"] = new JsonArray(((info["downloadStatus"] as JsonArray) ?? []).Select(_ => (JsonNode?)new JsonObject()).ToArray());
        clean["seasons"] = new JsonArray(Seasons(info["seasons"]));
        var all = me?.Any(16 | 16384) == true;
        clean["requests"] = new JsonArray(((info["requests"] as JsonArray) ?? []).Where(r => r != null).Select(r =>
        {
            var one = new JsonObject { ["status"] = Second.Number(r!["status"]), ["is4k"] = Line.Yes(r["is4k"]), ["seasons"] = new JsonArray(Seasons(r["seasons"])) };
            var by = r["requestedBy"];
            if (me != null && Second.Number(by?["id"]) == me.Id) one["mine"] = true;
            else if (all && Second.Text(by?["displayName"]) is { Length: > 0 } name) one["by"] = name;
            return (JsonNode?)one;
        }).ToArray());
        title["mediaInfo"] = clean;
    }

    private static JsonNode?[] Seasons(JsonNode? list) => ((list as JsonArray) ?? []).Where(s => s != null).Select(s => (JsonNode?)new JsonObject { ["seasonNumber"] = Second.Number(s!["seasonNumber"]), ["status"] = Second.Number(s["status"]) }).ToArray();
}

/// <summary>The usual Seerr for the theme's Request window.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/First")]
public sealed class FirstController(First first, Limits limits, IUserManager users, ILibraryManager library) : SeerrController(first.Line, limits, users, library)
{
    /// <summary>Whether this person can request, and what.</summary>
    [HttpGet]
    public async Task<ActionResult> Get(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        if (!first.On) return Ok(new { On = false });
        if (await WhoAsync(false, ct).ConfigureAwait(false) is not { } me) return Ok(new { On = true, Account = Later, Movie = Later, Tv = Later, AutoMovie = false, AutoTv = false, first.Rules.OneSeason });
        return Ok(new { On = true, Account = true, Movie = me.MayAsk(false), Tv = me.MayAsk(true), AutoMovie = me.NeedsNoYes(false), AutoTv = me.NeedsNoYes(true), first.Rules.OneSeason });
    }

    protected override bool Later => first.Rules.Make && !first.Shuts(Me);

    protected override string Except => first.Rules.Except;

    protected override bool Watchlist => first.Rules.Watchlist;

    protected override bool May() => first.On;

    protected override async Task<Account?> WhoAsync(bool request, CancellationToken ct) => first.Shuts(Me) ? null : await first.Line.WhoAsync(Me, request && first.Rules.Make, ct).ConfigureAwait(false);
}
