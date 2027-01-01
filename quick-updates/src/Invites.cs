using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using MediaBrowser.Common.Api;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Users;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>A link that lets one friend make an account, and afterwards whose account it became.</summary>
public sealed class Invite
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>The secret in the link. Emptied once somebody has joined with it.</summary>
    public string Code { get; set; } = string.Empty;

    public Guid By { get; set; }

    /// <summary>Who it is meant for, in the words of the person who sent it.</summary>
    public string For { get; set; } = string.Empty;

    public DateTime At { get; set; } = DateTime.UtcNow;

    public DateTime Ends { get; set; }

    /// <summary>Whether the friend sees the second language's libraries too.</summary>
    public bool Second { get; set; }

    /// <summary>Whether the friend sees the libraries with anime.</summary>
    public bool Anime { get; set; }

    /// <summary>The friend's account, once there is one.</summary>
    public Guid User { get; set; }

    public string Name { get; set; } = string.Empty;

    public DateTime? Joined { get; set; }

    /// <summary>The friend's accounts at the Seerrs: empty (nothing to do), "waiting", "done" or "failed".</summary>
    public string Seerr { get; set; } = string.Empty;

    /// <summary>A link that was used is known by this, so that it can say so. The code itself cannot be got back from it.</summary>
    public string Used { get; set; } = string.Empty;

    internal bool Open => Joined == null && Ends > DateTime.UtcNow;
}

/// <summary>
/// Invitations: everybody has a few places for friends. A place is taken by a link that is open, and by a friend whose account
/// exists. A link works once and for a few days. The friend sees what the person who invited them sees, and never gets a right
/// to change anything on the server.
/// </summary>
public sealed class Invites(IUserManager users, ILibraryManager library, Second second, Split split, Teller teller, ILogger<Invites> logger) : BackgroundService
{
    private const string Letters = "abcdefghjkmnpqrstuvwxyz23456789";
    private const int Length = 16, MostOpen = 50, Tries = 12;
    private readonly object _lock = new();
    private readonly SemaphoreSlim _join = new(1, 1), _wake = new(0);
    private readonly Dictionary<Guid, (int Count, DateTime Next)> _tries = [];
    private List<Invite>? _all;

    private static string? Store => Plugin.Instance is { } p ? Path.Combine(p.DataFolderPath, "invites.json") : null;

    public override void Dispose()
    {
        _join.Dispose();
        _wake.Dispose();
        base.Dispose();
    }

    internal List<Invite> All()
    {
        lock (_lock) return [.. Load().OrderByDescending(i => i.Joined ?? i.At)];
    }

    /// <summary>How many places somebody has in all. -1: as many as they like.</summary>
    internal int Places(Guid who)
    {
        if (Policy(who) is not { } p || p.IsDisabled) return 0;
        if (p.IsAdministrator) return -1;
        /* Somebody with limits, as a child: a friend's account would be theirs without them */
        if (p.MaxParentalRating != null || p.BlockedTags is { Length: > 0 } || p.AllowedTags is { Length: > 0 } || p.BlockUnratedItems is { Length: > 0 } || p.AccessSchedules is { Length: > 0 }) return 0;
        if (!Second.Settings.InvitedInvite) lock (_lock) if (Load().Exists(i => i.User == who)) return 0;
        return Math.Clamp(Second.Settings.Invites, 0, 100);
    }

    /// <summary>The places that are taken: links that are open, and friends who are here.</summary>
    internal List<Invite> Of(Guid who)
    {
        lock (_lock) return [.. Load().Where(i => i.By == who && (i.Open || (i.Joined != null && Exists(i.User)))).OrderByDescending(i => i.At)];
    }

    /// <summary>The second language's libraries that somebody sees, whether there is a second Seerr or not.</summary>
    internal IReadOnlyList<Guid> Theirs(Guid who) => Seen(who, second.Libraries());

    /// <summary>The libraries with anime that somebody sees.</summary>
    internal IReadOnlyList<Guid> Anime(Guid who) => Seen(who, second.Anime());

    private List<Guid> Seen(Guid who, IReadOnlyList<Guid> of) => Policy(who) is { } p ? of.Where(l => p.EnableAllFolders || (p.EnabledFolders ?? []).Contains(l)).ToList() : [];

    /// <summary>A new link, or null when there is no place left.</summary>
    internal Invite? Make(Guid by, bool both, bool anime)
    {
        lock (_lock)
        {
            var (places, taken) = (Places(by), Of(by));
            if (places >= 0 ? taken.Count >= places : taken.Count(i => i.Open) >= MostOpen) return null;
            var invite = new Invite { Code = RandomNumberGenerator.GetString(Letters, Length), By = by, Ends = DateTime.UtcNow.AddDays(Math.Clamp(Second.Settings.InviteDays, 1, 90)), Second = both && Theirs(by).Count > 0, Anime = anime && Anime(by).Count > 0 };
            Load().Add(invite);
            Save();
            return invite;
        }
    }

    /// <summary>Notes who a link is for. Only the person who sent it can.</summary>
    internal Invite? Note(Guid id, Guid who, string name)
    {
        name = name.Trim();
        lock (_lock)
        {
            if (Load().Find(i => i.Id == id && i.By == who) is not { } invite) return null;
            invite.For = name.Length > 40 ? name[..40] : name;
            Save();
            return invite;
        }
    }

    /// <summary>Takes a link back that nobody has used.</summary>
    internal bool Cancel(Guid id, Guid who, bool owner)
    {
        lock (_lock)
        {
            var gone = Load().RemoveAll(i => i.Id == id && i.Joined == null && (owner || i.By == who)) > 0;
            if (gone) Save();
            return gone;
        }
    }

    /// <summary>What a link is: "open", "used", "over" or "unknown", and who sent it.</summary>
    internal (string State, Invite? Invite) Look(string code)
    {
        code = code.Trim().ToLowerInvariant();
        if (code.Length != Length) return ("unknown", null);
        var hash = Hash(code);
        lock (_lock)
        {
            if (Load().Find(i => i.Used == hash) is { } used) return ("used", used);
            if (Load().Find(i => i.Joined == null && i.Code == code) is not { } i) return ("unknown", null);
            /* (Whoever sent it may have been removed, or lost the right to invite) */
            return (i.Open && Places(i.By) != 0 ? "open" : "over", i);
        }
    }

    /// <summary>Makes the friend's account. Says why not: "gone", "name", "taken", "password" or "failed".</summary>
    internal async Task<string?> JoinAsync(string code, string name, string password)
    {
        name = name.Trim();
        if (name.Length is 0 or > 40) return "name";
        if (password.Length is < 8 or > 200) return "password";
        /* One at a time: a link works once, even if it is sent twice at the same moment */
        await _join.WaitAsync().ConfigureAwait(false);
        try
        {
            if (Look(code) is not ("open", { } invite)) return "gone";
            if (users.GetUserByName(name) != null) return "taken";
            if (Policy(invite.By) is not { } policy) return "gone";
            Guid id;
            try
            {
                id = (await users.CreateUserAsync(name).ConfigureAwait(false)).Id;
            }
            catch (ArgumentException)
            {
                return "name";
            }

            try
            {
                /* (The password first: there is no moment in which the account is open and can do more) */
                await users.ChangePassword(id, password).ConfigureAwait(false);
                await users.UpdatePolicyAsync(id, Friend(policy, Policy(id)!, invite.Second, invite.Anime)).ConfigureAwait(false);
            }
            catch (Exception e)
            {
                logger.LogError(e, "Quick Updates: an invited account could not be set up, so it was removed again");
                await users.DeleteUserAsync(id).ConfigureAwait(false);
                return "failed";
            }

            lock (_lock)
            {
                (invite.User, invite.Name, invite.Joined, invite.Used, invite.Code) = (id, name, DateTime.UtcNow, Hash(invite.Code), string.Empty);
                invite.Seerr = split.Usual() != null || (invite.Second && Second.On) ? "waiting" : string.Empty;
                Save();
            }

            var by = users.GetUserById(invite.By)?.Username;
            logger.LogInformation("Quick Updates: {Name} joined, invited by {By}", name, by);
            _wake.Release();
            if (Second.Settings.NotifyUrl.Trim() is { Length: > 0 } url) _ = teller.SendAsync(url, $"{name} joined", $"Invited by {by}.", CancellationToken.None);
            return null;
        }
        finally
        {
            _join.Release();
        }
    }

    /// <summary>What a friend may do: watch what the other person sees. Nothing that changes the server, its files or other people's playback.</summary>
    private UserPolicy Friend(UserPolicy of, UserPolicy fresh, bool both, bool anime)
    {
        var not = (both ? [] : second.Libraries()).Concat(anime ? [] : second.Anime()).ToHashSet();
        if (not.Count > 0)
        {
            var seen = of.EnableAllFolders ? library.GetVirtualFolders().Select(v => Guid.TryParse(v.ItemId, out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty) : of.EnabledFolders ?? [];
            (of.EnableAllFolders, of.EnabledFolders) = (false, seen.Except(not).ToArray());
        }

        of.IsAdministrator = of.IsDisabled = false;
        /* (Not shown on the sign-in page, which everybody can open) */
        of.IsHidden = true;
        of.EnableContentDeletion = of.EnableCollectionManagement = of.EnableSubtitleManagement = of.EnableLyricManagement = of.EnableLiveTvManagement = false;
        of.EnableContentDeletionFromFolders = [];
        of.EnableRemoteControlOfOtherUsers = of.EnableSharedDeviceControl = false;
        /* (These belong to the person, not to what they may see) */
        of.EnableAllDevices = true;
        of.EnabledDevices = [];
        of.AccessSchedules = [];
        of.InvalidLoginAttemptCount = 0;
        (of.AuthenticationProviderId, of.PasswordResetProviderId) = (fresh.AuthenticationProviderId, fresh.PasswordResetProviderId);
        return of;
    }

    /// <summary>Gives friends their accounts at Seerr, so that they can request at once. Tries again while a Seerr is away.</summary>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (true)
            {
                await _wake.WaitAsync(TimeSpan.FromMinutes(1), stoppingToken).ConfigureAwait(false);
                List<Invite> due;
                lock (_lock) due = Load().Where(i => i.Seerr == "waiting" && (!_tries.TryGetValue(i.Id, out var t) || t.Next <= DateTime.UtcNow)).ToList();
                foreach (var i in due)
                {
                    var done = !Exists(i.User) || await SeerrAsync(i, stoppingToken).ConfigureAwait(false);
                    var count = (_tries.TryGetValue(i.Id, out var t) ? t.Count : 0) + 1;
                    _tries[i.Id] = (count, DateTime.UtcNow.AddMinutes(Math.Min(360, Math.Pow(2, count))));
                    if (!done && count < Tries) continue;
                    _tries.Remove(i.Id);
                    lock (_lock)
                    {
                        i.Seerr = done ? "done" : "failed";
                        Save();
                    }
                }
            }
        }
        catch (OperationCanceledException)
        {
            /* Jellyfin stops */
        }
    }

    /// <summary>Has every Seerr that this friend needs take the account over from Jellyfin. (Who is there already is left alone.)</summary>
    private async Task<bool> SeerrAsync(Invite i, CancellationToken ct)
    {
        var body = new { jellyfinUserIds = new[] { i.User.ToString("N") } };
        var all = true;
        if (split.Usual() is { } url) all = await TakeAsync(url, split.UsualKey()).ConfigureAwait(false);
        if (i.Second && Second.On) all &= await TakeAsync(null, null).ConfigureAwait(false);
        return all;

        async Task<bool> TakeAsync(string? address, string? key)
        {
            var (status, _) = await second.SendAsync(HttpMethod.Post, "user/import-from-jellyfin", null, body, ct, address, key).ConfigureAwait(false);
            if (status is >= 200 and < 300) return true;
            logger.LogWarning("Quick Updates: a Seerr did not take over {Name}'s account: {Status}", i.Name, status);
            return false;
        }
    }

    private static string Hash(string code) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code)));

    private bool Exists(Guid id) => id != Guid.Empty && users.GetUserById(id) != null;

    private UserPolicy? Policy(Guid id) => id != Guid.Empty && users.GetUserById(id) is { } u ? users.GetUserDto(u).Policy : null;

    private List<Invite> Load()
    {
        if (_all != null) return _all;
        if (Store is not { } f || !File.Exists(f)) return _all = [];
        try
        {
            return _all = JsonSerializer.Deserialize<List<Invite>>(File.ReadAllText(f)) ?? [];
        }
        catch (JsonException e)
        {
            /* (Kept: who invited whom is in it) */
            logger.LogError(e, "Quick Updates: the invitations could not be read. The file was set aside");
            File.Move(f, f + ".broken", true);
            return _all = [];
        }
    }

    private void Save()
    {
        if (Store is not { } f) return;
        /* Links that ran out a month ago: until then they say that they ran out */
        _all?.RemoveAll(i => i.Joined == null && i.Ends < DateTime.UtcNow.AddDays(-30));
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(f)!);
            File.WriteAllText(f + ".new", JsonSerializer.Serialize(_all));
            File.Move(f + ".new", f, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(e, "Quick Updates: the invitations could not be saved");
        }
    }
}

/// <summary>For the theme's "Invite a friend" window.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates/Invites")]
public sealed class InvitesController(Invites invites, IUserManager users) : ControllerBase
{
    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    /// <summary>The person's places, and who has them.</summary>
    [HttpGet]
    public ActionResult Get()
    {
        Response.Headers.CacheControl = "no-store";
        var (places, taken) = (invites.Places(Me), invites.Of(Me));
        var s = Second.Settings;
        return Ok(new
        {
            Places = places,
            Left = places < 0 ? -1 : Math.Max(0, places - taken.Count),
            Days = Math.Clamp(s.InviteDays, 1, 90),
            Address = s.InviteAddress.Trim().TrimEnd('/'),
            Second = invites.Theirs(Me).Count > 0 ? s.SecondName : null,
            Anime = invites.Anime(Me).Count > 0,
            SecondFirst = s.SecondFirst.Split('\n').Any(l => Guid.TryParse(l, out var id) && id == Me),
            List = taken.Select(Row),
        });
    }

    /// <summary>A new link.</summary>
    [HttpPost]
    public ActionResult Make([FromBody] NewInvite wish) => invites.Make(Me, wish.Second, wish.Anime) is { } i ? Ok(Row(i)) : StatusCode(409);

    /// <summary>Who a link is for.</summary>
    [HttpPut("{id:guid}")]
    [RequestSizeLimit(4096)]
    public ActionResult Note(Guid id, [FromBody] NewNote note) => invites.Note(id, Me, note.For ?? string.Empty) is { } i ? Ok(Row(i)) : NotFound();

    /// <summary>Takes back a link that nobody has used.</summary>
    [HttpDelete("{id:guid}")]
    public ActionResult Cancel(Guid id) => invites.Cancel(id, Me, User.IsInRole("Administrator")) ? NoContent() : NotFound();

    /// <summary>For the settings page: who invited whom.</summary>
    [HttpGet("All")]
    [Authorize(Policy = Policies.RequiresElevation)]
    public ActionResult All()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(invites.All().Where(i => i.Open || (i.Joined != null && users.GetUserById(i.User) != null)).Select(i => new { i.Id, By = users.GetUserById(i.By)?.Username, User = i.User.ToString("N"), Name = users.GetUserById(i.User == Guid.Empty ? i.By : i.User)?.Username, i.Joined, i.Ends, i.Seerr }));
    }

    private static object Row(Invite i) => new { i.Id, i.Code, i.Ends, i.Name, i.Joined, i.Second, i.Anime, i.For };
}

/// <summary>What the link is for.</summary>
public sealed record NewInvite(bool Second, bool Anime = false);

/// <summary>Who a link is for.</summary>
public sealed record NewNote(string? For);

/// <summary>The page behind a link. Nobody is signed in here: the code in the address is the key.</summary>
[ApiController]
[AllowAnonymous]
[ApiExplorerSettings(IgnoreApi = true)]
[Route("Join/{code}")]
public sealed class JoinController(Invites invites, IUserManager users, IServerApplicationHost host) : ControllerBase
{
    private static readonly Lazy<string> Page = new(() =>
    {
        using var s = typeof(JoinController).Assembly.GetManifestResourceStream("QuickUpdates.join.html")!;
        using var r = new StreamReader(s);
        return r.ReadToEnd();
    });

    /// <summary>Opening it uses nothing up: messengers open links too, for their preview.</summary>
    [HttpGet]
    public ActionResult Get(string code)
    {
        var (state, invite) = invites.Look(code);
        /* A name only for somebody who has a real link */
        var by = invite == null ? null : users.GetUserById(invite.By)?.Username;
        var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        var h = Response.Headers;
        h.CacheControl = "no-store";
        h["Referrer-Policy"] = "no-referrer";
        h["X-Robots-Tag"] = "noindex, nofollow";
        h["X-Content-Type-Options"] = "nosniff";
        h.ContentSecurityPolicy = $"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; font-src https://fonts.gstatic.com; img-src data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
        /* (The serializer writes < and & as \u003C and \u0026, so a name cannot end the script) */
        var data = JsonSerializer.Serialize(new { state, by, server = host.FriendlyName, id = host.SystemId });
        var title = System.Net.WebUtility.HtmlEncode(state == "open" && by != null ? $"{by} invited you" : host.FriendlyName);
        return Content(Page.Value.Replace("{{nonce}}", nonce, StringComparison.Ordinal).Replace("{{title}}", title, StringComparison.Ordinal).Replace("{{data}}", data, StringComparison.Ordinal), "text/html; charset=utf-8");
    }

    [HttpPost]
    [RequestSizeLimit(4096)]
    public async Task<ActionResult> Join(string code, [FromBody] Newcomer who)
    {
        Response.Headers.CacheControl = "no-store";
        var no = await invites.JoinAsync(code, who.Name ?? string.Empty, who.Password ?? string.Empty).ConfigureAwait(false);
        return no == null ? Ok(new { Joined = true }) : StatusCode(no switch { "gone" => 410, "taken" => 409, "failed" => 500, _ => 400 }, new { Reason = no });
    }
}

/// <summary>What the friend enters.</summary>
public sealed record Newcomer(string? Name, string? Password);
