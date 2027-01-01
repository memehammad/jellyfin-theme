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

    /// <summary>Whether the home page has a few titles for the week.</summary>
    public bool Picks { get; set; } = true;

    /// <summary>The key of an MDBList account, where the lists for it come from.</summary>
    public string ListsKey { get; set; } = string.Empty;

    /// <summary>Whether films that next week's list lacks are requested for it.</summary>
    public bool PicksAdd { get; set; }

    /// <summary>The tag in Radarr that makes a film a stream. Those films get it, and none for downloads.</summary>
    public string StreamTag { get; set; } = "stream";

    /// <summary>The lists that are never to come, one id per line.</summary>
    public string ListsNot { get; set; } = string.Empty;
}

/// <summary>Calls to the second Seerr. The key stays here; Seerr itself decides what the person who asks may do.</summary>
public sealed class Second(ILibraryManager library, ILogger<Second> logger) : IDisposable
{
    /// <summary>The calls themselves.</summary>
    internal Line Line { get; } = new(() => (Settings.SecondUrl, Settings.SecondKey), "the second", logger);

    internal static Settings Settings => Plugin.Instance?.Configuration ?? new Settings();

    internal static bool On => Uri.TryCreate(Settings.SecondUrl.Trim(), UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && Settings.SecondKey.Trim().Length > 0;

    public void Dispose() => Line.Dispose();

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

    internal Task<(int Status, JsonNode? Body)> SendAsync(HttpMethod method, string path, int? user, object? body, CancellationToken ct, string? url = null, string? key = null) => Line.SendAsync(method, path, user, body, ct, url, key);

    /// <summary>The person's number there, or null without an account.</summary>
    internal async Task<int?> UserAsync(Guid jellyfin, bool make, CancellationToken ct) => (await Line.WhoAsync(jellyfin, make && Settings.SecondAccounts, ct).ConfigureAwait(false))?.Id;

    /// <summary>The keys of the Sonarrs and Radarrs that it uses: so a download is known to be one of its own.</summary>
    internal async Task<HashSet<string>> ServicesAsync(CancellationToken ct) => On ? await Line.ServicesAsync(ct).ConfigureAwait(false) : [];

    internal static string Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : string.Empty;

    internal static int Number(JsonNode? node) => node is JsonValue v && v.TryGetValue<int>(out var n) ? n : 0;
}

/// <summary>The second Seerr for the theme's Request window.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/Second")]
public sealed class SecondController(Second second, Limits limits, IUserManager users, ILibraryManager library) : SeerrController(second.Line, limits, users, library)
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

    protected override bool Later => Second.Settings.SecondAccounts;

    protected override bool May() => Mine().Count > 0;

    protected override Task<Account?> WhoAsync(bool request, CancellationToken ct) => second.Line.WhoAsync(Me, request && Second.Settings.SecondAccounts, ct);

    /// <summary>Its libraries that this person may see. None for people with a limit for age or tags, except administrators: Jellyfin Enhanced checks those only for the usual Seerr.</summary>
    private IReadOnlyList<Guid> Mine() => Seen(second, Users, Me);

    internal static IReadOnlyList<Guid> Seen(Second second, IUserManager users, Guid who)
    {
        if (!Second.On || who == Guid.Empty || users.GetUserById(who) is not { } user) return [];
        var policy = users.GetUserDto(user).Policy;
        if (policy == null || (!policy.IsAdministrator && (policy.MaxParentalRating != null || policy.BlockedTags is { Length: > 0 } || policy.AllowedTags is { Length: > 0 }))) return [];
        return second.Libraries().Where(l => policy.EnableAllFolders || (policy.EnabledFolders ?? []).Contains(l)).ToList();
    }
}

/// <summary>What is asked for.</summary>
public sealed record Wish(string Type, int Id, int[]? Seasons);

/// <summary>What the settings page tries.</summary>
public sealed record Try(string? Url, string? Key);
