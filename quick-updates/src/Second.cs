using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using MediaBrowser.Common.Api;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Plugins;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>A second Seerr, for another language. Jellyfin Enhanced can only talk to one.</summary>
public sealed class Settings : BasePluginConfiguration
{
    /// <summary>Where messages about reports go: a Discord webhook or an ntfy topic.</summary>
    public string NotifyUrl { get; set; } = string.Empty;

    public string SecondUrl { get; set; } = string.Empty;

    public string SecondKey { get; set; } = string.Empty;

    /// <summary>What the switch says for the usual Seerr.</summary>
    public string FirstName { get; set; } = "English";

    public string SecondName { get; set; } = "German";

    /// <summary>On the posters.</summary>
    public string SecondMark { get; set; } = "DE";

    /// <summary>The names of its libraries in Jellyfin, one per line.</summary>
    public string SecondLibraries { get; set; } = "Filme\nSerien";

    /// <summary>The ids of the people for whom the second language comes first, one per line.</summary>
    public string SecondFirst { get; set; } = string.Empty;

    /// <summary>The names of the libraries with anime, one per line. Not set: every one with "anime" in its name.</summary>
    public string? AnimeLibraries { get; set; }

    /// <summary>Whether somebody without an account there gets one with the first request.</summary>
    public bool SecondAccounts { get; set; }

    /// <summary>How many friends everybody may have here. 0: nobody can invite, except administrators.</summary>
    public int Invites { get; set; } = 3;

    /// <summary>How long a link works.</summary>
    public int InviteDays { get; set; } = 7;

    /// <summary>What links start with. Empty: the address that the person uses who invites.</summary>
    public string InviteAddress { get; set; } = string.Empty;

    /// <summary>Whether people who were invited may invite too.</summary>
    public bool InvitedInvite { get; set; }
}

/// <summary>Calls to the second Seerr. The key stays here; Seerr itself decides what the person who asks may do.</summary>
public sealed class Second(ILibraryManager library, ILogger<Second> logger) : IDisposable
{
    private static readonly TimeSpan Keep = TimeSpan.FromMinutes(10);
    private readonly HttpClient _http = new(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(5), AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
    private readonly ConcurrentDictionary<string, (string Name, string? Poster, string? Date, string? Year)> _titles = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private Dictionary<Guid, int> _users = [];
    private HashSet<string> _keys = [];
    private string _from = string.Empty;
    private long _usersAt = long.MinValue / 2, _keysAt = long.MinValue / 2;

    internal static Settings Settings => Plugin.Instance?.Configuration ?? new Settings();

    internal static bool On => Uri.TryCreate(Settings.SecondUrl.Trim(), UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && Settings.SecondKey.Trim().Length > 0;

    public void Dispose()
    {
        _http.Dispose();
        _one.Dispose();
    }

    /// <summary>Whether a library is one of the second language's. True without a second Seerr too: the names are set either way.</summary>
    internal static bool Theirs(string? name) => name != null && Settings.SecondLibraries.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Contains(name, StringComparer.OrdinalIgnoreCase);

    /// <summary>The ids of its libraries.</summary>
    internal IReadOnlyList<Guid> Libraries()
    {
        var names = Settings.SecondLibraries.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return library.GetVirtualFolders().Where(v => names.Contains(v.Name ?? string.Empty)).Select(v => Guid.TryParse(v.ItemId, out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty).ToList();
    }

    /// <summary>The ids of the libraries with anime.</summary>
    internal IReadOnlyList<Guid> Anime()
    {
        var names = Settings.AnimeLibraries?.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return library.GetVirtualFolders().Where(v => names?.Contains(v.Name ?? string.Empty) ?? (v.Name ?? string.Empty).Contains("anime", StringComparison.OrdinalIgnoreCase)).Select(v => Guid.TryParse(v.ItemId, out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty).ToList();
    }

    /// <summary>Asks Seerr, as somebody or as its owner.</summary>
    internal async Task<(int Status, JsonNode? Body)> SendAsync(HttpMethod method, string path, int? user, object? body, CancellationToken ct, string? url = null, string? key = null)
    {
        using var ask = new HttpRequestMessage(method, (url ?? Settings.SecondUrl).Trim().TrimEnd('/') + "/api/v1/" + path);
        ask.Headers.TryAddWithoutValidation("X-Api-Key", (key ?? Settings.SecondKey).Trim());
        if (user is { } id) ask.Headers.Add("X-Api-User", id.ToString(System.Globalization.CultureInfo.InvariantCulture));
        if (body != null) ask.Content = JsonContent.Create(body);
        try
        {
            using var answer = await _http.SendAsync(ask, ct).ConfigureAwait(false);
            var text = await answer.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            return ((int)answer.StatusCode, text.Length > 0 ? JsonNode.Parse(text) : null);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Quick Updates: the second Seerr did not answer as expected: {Reason}", e.Message);
            return (502, null);
        }
    }

    /// <summary>The person's number there, or null without an account.</summary>
    internal async Task<int?> UserAsync(Guid jellyfin, bool make, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            Fresh();
            var age = Environment.TickCount64 - _usersAt;
            /* Somebody it does not know can have got an account a moment ago */
            if (age > Keep.TotalMilliseconds || (!_users.ContainsKey(jellyfin) && age > 15_000)) await ReadUsersAsync(ct).ConfigureAwait(false);
            if (_users.TryGetValue(jellyfin, out var id)) return id;
            if (!make || !Settings.SecondAccounts) return null;
            var (status, _) = await SendAsync(HttpMethod.Post, "user/import-from-jellyfin", null, new { jellyfinUserIds = new[] { jellyfin.ToString("N") } }, ct).ConfigureAwait(false);
            if (status is < 200 or > 299) return null;
            await ReadUsersAsync(ct).ConfigureAwait(false);
            return _users.TryGetValue(jellyfin, out id) ? id : null;
        }
        finally
        {
            _one.Release();
        }
    }

    /// <summary>The keys of the Sonarrs and Radarrs that it uses: so a download is known to be one of its own.</summary>
    internal async Task<HashSet<string>> ServicesAsync(CancellationToken ct)
    {
        if (!On) return [];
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
                if (list is JsonArray all) keys.UnionWith(all.Select(s => Text(s?["apiKey"])).Where(k => k.Length > 0));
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
        var date = Text(d["releaseDate"] ?? d["firstAirDate"]);
        var poster = Text(d["posterPath"]);
        known = (Text(d["title"] ?? d["name"]), poster.Length > 0 ? "https://image.tmdb.org/t/p/w342" + poster : null, date.Length > 0 ? date : null, date.Length >= 4 ? date[..4] : null);
        if (_titles.Count > 2000) _titles.Clear();
        return _titles[key] = known;
    }

    internal static string Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : string.Empty;

    internal static int Number(JsonNode? node) => node is JsonValue v && v.TryGetValue<int>(out var n) ? n : 0;

    private void Fresh()
    {
        var from = Settings.SecondUrl + "\n" + Settings.SecondKey;
        if (from == _from) return;
        (_from, _users, _keys, _usersAt, _keysAt) = (from, [], [], long.MinValue / 2, long.MinValue / 2);
        _titles.Clear();
    }

    private async Task ReadUsersAsync(CancellationToken ct)
    {
        _usersAt = Environment.TickCount64;
        var (status, body) = await SendAsync(HttpMethod.Get, "user?take=1000", null, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray all) return;
        var users = new Dictionary<Guid, int>();
        foreach (var u in all) if (Guid.TryParse(Text(u?["jellyfinUserId"]), out var id) && Number(u!["id"]) > 0) users.TryAdd(id, Number(u["id"]));
        _users = users;
    }
}

/// <summary>The second Seerr for the theme's Request window.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/Second")]
public sealed class SecondController(Second second, IUserManager users) : ControllerBase
{
    /// <summary>Whether this person gets a switch, and what it says.</summary>
    [HttpGet]
    public async Task<ActionResult> Get(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var mine = Mine();
        if (mine.Count == 0) return Ok(new { On = false });
        var s = Second.Settings;
        var start = s.SecondFirst.Split('\n').Any(l => Guid.TryParse(l, out var id) && id == Me);
        return Ok(new { On = true, Start = start, First = s.FirstName, Name = s.SecondName, Mark = s.SecondMark, Libraries = second.Libraries().Select(l => l.ToString("N")), Account = s.SecondAccounts || await second.UserAsync(Me, false, ct).ConfigureAwait(false) != null });
    }

    [HttpGet("Search")]
    public Task<ActionResult> Search([FromQuery] string query, CancellationToken ct, [FromQuery] int page = 1)
        => PassAsync($"search?query={Uri.EscapeDataString(query.Trim())}&page={Math.Clamp(page, 1, 500)}", ct);

    [HttpGet("Popular")]
    public Task<ActionResult> Popular([FromQuery] string? type, CancellationToken ct, [FromQuery] int page = 1)
        => PassAsync($"discover/{type switch { "movie" => "movies", "tv" => "tv", _ => "trending" }}?page={Math.Clamp(page, 1, 500)}", ct);

    [HttpGet("Show/{id:int}")]
    public Task<ActionResult> Show(int id, CancellationToken ct) => PassAsync($"tv/{id}", ct);

    /// <summary>The person's own requests, in the shape that Jellyfin Enhanced gives those of the usual Seerr.</summary>
    [HttpGet("Requests")]
    public async Task<ActionResult> Requests(CancellationToken ct, [FromQuery] int page = 1)
    {
        if (Mine().Count == 0) return NotFound();
        if (await second.UserAsync(Me, false, ct).ConfigureAwait(false) is not { } user) return Ok(new { requests = Array.Empty<object>(), totalPages = 0 });
        var (status, body) = await second.SendAsync(HttpMethod.Get, $"request?take=30&skip={(Math.Clamp(page, 1, 500) - 1) * 30}&filter=all&sort=added&requestedBy={user}", user, null, ct).ConfigureAwait(false);
        if (status != 200 || body?["results"] is not JsonArray all) return StatusCode(502);
        using var few = new SemaphoreSlim(5);
        var rows = await Task.WhenAll(all.Where(r => r != null).Select(async r =>
        {
            var (type, id, media) = (Second.Text(r!["type"]), Second.Number(r["media"]?["tmdbId"]), r["media"]);
            await few.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                var t = type is "movie" or "tv" && id > 0 ? await second.TitleAsync(type, id, ct).ConfigureAwait(false) : default;
                return new
                {
                    type,
                    tmdbId = id,
                    title = t.Name,
                    year = t.Year,
                    posterUrl = t.Poster,
                    is4k = r["is4k"] is JsonValue k && k.TryGetValue<bool>(out var four) && four,
                    requestStatus = Second.Number(r["status"]),
                    mediaStatus = Second.Number(media?["status"]) switch { 2 => "Pending", 3 => "Processing", 4 => "Partially Available", 5 => "Available", 6 => "Blocklisted", 7 => "Deleted", _ => "Requested" },
                    createdAt = Second.Text(r["createdAt"]),
                    jellyfinMediaId = Second.Text(media?["jellyfinMediaId"]) is { Length: > 0 } j ? j : null,
                    isComingSoon = DateTime.TryParse(t.Date, System.Globalization.CultureInfo.InvariantCulture, out var date) && date > DateTime.UtcNow,
                };
            }
            finally
            {
                few.Release();
            }
        })).ConfigureAwait(false);
        return new JsonResult(new { requests = rows, totalPages = Second.Number(body["pageInfo"]?["pages"]) }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    /// <summary>Requests a film, or seasons of a show. Seerr checks the person's rights and limits.</summary>
    [HttpPost("Request")]
    public async Task<ActionResult> Ask([FromBody] Wish wish, CancellationToken ct)
    {
        if (Mine().Count == 0) return NotFound();
        if (wish.Type is not ("movie" or "tv") || wish.Id <= 0 || (wish.Type == "tv" && wish.Seasons is not { Length: > 0 and < 200 })) return BadRequest();
        if (await second.UserAsync(Me, true, ct).ConfigureAwait(false) is not { } user) return StatusCode(403, new { Reason = "account" });
        object body = wish.Type == "tv" ? new { mediaType = "tv", mediaId = wish.Id, seasons = wish.Seasons, is4k = false } : new { mediaType = "movie", mediaId = wish.Id, is4k = false };
        var (status, answer) = await second.SendAsync(HttpMethod.Post, "request", user, body, ct).ConfigureAwait(false);
        if (status is >= 200 and < 300) return Ok(new { Status = Second.Number(answer?["status"]) });
        var said = Second.Text(answer?["message"]);
        return StatusCode(status is 403 or 409 ? status : 502, new { Reason = said.Contains("uota", StringComparison.Ordinal) ? "quota" : status == 403 ? "rights" : status == 409 ? "there" : "failed" });
    }

    /// <summary>For the settings page: whether an address and a key work.</summary>
    [HttpPost("Test")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public async Task<ActionResult> Test([FromBody] Try given, CancellationToken ct)
    {
        if (!Uri.TryCreate(given.Url?.Trim(), UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) return Ok(new { Works = false, Text = "The address has to start with http:// or https://" });
        var (status, body) = await second.SendAsync(HttpMethod.Get, "user?take=1000", null, null, ct, given.Url, given.Key ?? string.Empty).ConfigureAwait(false);
        if (status == 200 && body?["results"] is JsonArray all)
        {
            var linked = all.Count(x => Guid.TryParse(Second.Text(x?["jellyfinUserId"]), out _));
            return Ok(new { Works = true, Text = $"Works. {linked} of its {all.Count} accounts belong to Jellyfin users." });
        }

        return Ok(new { Works = false, Text = status is 401 or 403 ? "Seerr answers, but does not accept the key." : "No Seerr answers there. The address has to work from the Jellyfin server." });
    }

    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    /// <summary>Its libraries that this person may see. None for people with a limit for age or tags, except administrators: Jellyfin Enhanced checks those only for the usual Seerr.</summary>
    private IReadOnlyList<Guid> Mine() => Seen(second, users, Me);

    internal static IReadOnlyList<Guid> Seen(Second second, IUserManager users, Guid who)
    {
        if (!Second.On || who == Guid.Empty || users.GetUserById(who) is not { } user) return [];
        var policy = users.GetUserDto(user).Policy;
        if (policy == null || (!policy.IsAdministrator && (policy.MaxParentalRating != null || policy.BlockedTags is { Length: > 0 } || policy.AllowedTags is { Length: > 0 }))) return [];
        return second.Libraries().Where(l => policy.EnableAllFolders || (policy.EnabledFolders ?? []).Contains(l)).ToList();
    }

    private async Task<ActionResult> PassAsync(string path, CancellationToken ct)
    {
        if (Mine().Count == 0) return NotFound();
        var user = await second.UserAsync(Me, false, ct).ConfigureAwait(false);
        if (user == null && !Second.Settings.SecondAccounts) return StatusCode(403);
        var (status, body) = await second.SendAsync(HttpMethod.Get, path, user, null, ct).ConfigureAwait(false);
        return status == 200 && body != null ? Content(body.ToJsonString(), "application/json") : StatusCode(status == 404 ? 404 : 502);
    }
}

/// <summary>What is asked for.</summary>
public sealed record Wish(string Type, int Id, int[]? Seasons);

/// <summary>What the settings page tries.</summary>
public sealed record Try(string? Url, string? Key);
