using System.Net;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Net;
using MediaBrowser.Controller.QuickConnect;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace QuickUpdates;

/// <summary>
/// One address for Moonfin's server plugin, Moonbase, which takes a single Seerr. Whoever has the second language first gets the
/// second Seerr behind it, everybody else the usual one. Both Seerrs check the sign-in themselves, as if asked directly.
/// The session that Moonbase keeps says whose it is: after a change in the settings it ends, and the next one is at the right Seerr.
/// </summary>
public sealed class Split(IPluginManager plugins, IUserManager users, IQuickConnect quick, Second second, ILogger<Split> logger) : IDisposable
{
    private const string Session = "connect.sid", Ours = "s:qu.";
    private static readonly Guid Enhanced = new("f69e946a-4b3c-4e9a-8f0a-8d7c1b2c4d9b");
    /// <summary>What a proxy adds. Moonbase sits in this server and asks without one.</summary>
    private static readonly string[] Outside = ["X-Forwarded-For", "X-Forwarded-Host", "X-Real-IP", "CF-Connecting-IP", "Forwarded", "Via"];
    private static readonly string[] Pass = ["User-Agent", "X-XSRF-TOKEN", "X-CSRF-Token", "Accept"];
    private readonly HttpClient _http = new(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(5), AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(30) };

    public void Dispose() => _http.Dispose();

    internal async Task AnswerAsync(HttpContext context, string path)
    {
        var (ask, answer, ct) = (context.Request, context.Response, context.RequestAborted);
        answer.Headers.CacheControl = "no-store";
        if (context.Connection.RemoteIpAddress is not { } from || !IPAddress.IsLoopback(from.IsIPv4MappedToIPv6 ? from.MapToIPv4() : from) || Outside.Any(ask.Headers.ContainsKey))
        {
            await SayAsync(answer, 403, "Only for Moonbase on this server: its Seerr URL has to start with http://localhost", ct).ConfigureAwait(false);
            return;
        }

        using var copy = new MemoryStream();
        await ask.Body.CopyToAsync(copy, ct).ConfigureAwait(false);
        var body = copy.ToArray();
        var login = HttpMethods.IsPost(ask.Method) && path.StartsWith("auth/", StringComparison.OrdinalIgnoreCase);
        Guid who;
        bool other;
        var cookies = ask.Cookies.Where(c => c.Key != Session).Select(c => c.Key + "=" + Uri.EscapeDataString(c.Value)).ToList();
        if (ask.Cookies.TryGetValue(Session, out var kept) && !string.IsNullOrEmpty(kept))
        {
            /* A session from before this address, or from before a change in the settings: signing in again puts it right */
            if (!Read(kept, out who, out other, out var inner) || (who != Guid.Empty && other != Wants(who)))
            {
                await SayAsync(answer, 401, "Sign in again", ct).ConfigureAwait(false);
                return;
            }

            cookies.Add(Session + "=" + Uri.EscapeDataString(inner));
        }
        else
        {
            who = login ? Who(path, body) : Guid.Empty;
            other = Wants(who);
            if (other) await second.UserAsync(who, true, ct).ConfigureAwait(false);
        }

        var address = other ? Second.Settings.SecondUrl.Trim().TrimEnd('/') : Usual();
        if (address == null)
        {
            await SayAsync(answer, 503, "No Seerr is entered in Jellyfin Enhanced", ct).ConfigureAwait(false);
            return;
        }

        try
        {
            var got = await SendAsync(ask, address, path, body, cookies, ct).ConfigureAwait(false);
            if (login && path.Equals("auth/local", StringComparison.OrdinalIgnoreCase) && Second.On) (got, who, other) = await LocalAsync(ask, got, address, body, cookies, ct).ConfigureAwait(false);
            answer.StatusCode = got.Status;
            if (got.Type != null) answer.ContentType = got.Type;
            if (got.To != null) answer.Headers.Location = got.To;
            foreach (var one in got.Set) answer.Headers.Append("Set-Cookie", Mark(one, who, other));
            if (got.Body.Length > 0) await answer.Body.WriteAsync(got.Body, ct).ConfigureAwait(false);
        }
        catch (Exception e) when (e is HttpRequestException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Quick Updates: {Which} Seerr did not answer Moonfin: {Reason}", other ? "the second" : "the usual", e.Message);
            await SayAsync(answer, 502, "Seerr does not answer", ct).ConfigureAwait(false);
        }
    }

    private async Task<Got> SendAsync(HttpRequest ask, string address, string path, byte[] body, IReadOnlyList<string> cookies, CancellationToken ct, bool me = false)
    {
        using var send = new HttpRequestMessage(me ? HttpMethod.Get : new HttpMethod(ask.Method), $"{address}/api/v1/{path}{(me ? string.Empty : ask.QueryString)}");
        foreach (var name in Pass) if (ask.Headers.TryGetValue(name, out var v)) send.Headers.TryAddWithoutValidation(name, v.ToString());
        if (ask.Headers.ContainsKey("Origin")) send.Headers.TryAddWithoutValidation("Origin", new Uri(address).GetLeftPart(UriPartial.Authority));
        if (ask.Headers.ContainsKey("Referer")) send.Headers.TryAddWithoutValidation("Referer", address + "/");
        if (cookies.Count > 0) send.Headers.TryAddWithoutValidation("Cookie", string.Join("; ", cookies));
        if (body.Length > 0)
        {
            send.Content = new ByteArrayContent(body);
            send.Content.Headers.TryAddWithoutValidation("Content-Type", ask.ContentType ?? "application/json");
        }

        using var got = await _http.SendAsync(send, ct).ConfigureAwait(false);
        return new((int)got.StatusCode, got.Content.Headers.ContentType?.ToString(), got.Headers.Location?.ToString(), got.Headers.TryGetValues("Set-Cookie", out var set) ? set.ToArray() : [], await got.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false));
    }

    /// <summary>
    /// An account of Seerr's own says nothing about the person before it is in. The usual Seerr is asked first, then the second one.
    /// If the account belongs to a Jellyfin user, that person's Seerr counts here as well.
    /// </summary>
    private async Task<(Got Answer, Guid Who, bool Other)> LocalAsync(HttpRequest ask, Got first, string usual, byte[] body, IReadOnlyList<string> cookies, CancellationToken ct)
    {
        var who = await OwnerAsync(ask, first, usual, ct).ConfigureAwait(false);
        if (first.Status == 200 && !Wants(who)) return (first, who, false);
        var address = Second.Settings.SecondUrl.Trim().TrimEnd('/');
        var next = await SendAsync(ask, address, "auth/local", body, cookies, ct).ConfigureAwait(false);
        if (next.Status != 200) return (first.Status == 200 ? next : first, Guid.Empty, false);
        who = await OwnerAsync(ask, next, address, ct).ConfigureAwait(false);
        return who == Guid.Empty || Wants(who) ? (next, who, true) : (first with { Status = 403, Set = [] }, Guid.Empty, false);
    }

    /// <summary>The Jellyfin user behind a session that has just begun, if there is one.</summary>
    private async Task<Guid> OwnerAsync(HttpRequest ask, Got got, string address, CancellationToken ct)
    {
        if (got.Status != 200 || got.Set.FirstOrDefault(c => c.StartsWith(Session + "=", StringComparison.Ordinal)) is not { } cookie) return Guid.Empty;
        var me = await SendAsync(ask, address, "auth/me", [], [cookie.Split(';')[0]], ct, true).ConfigureAwait(false);
        try
        {
            return me.Status == 200 && Second.Text(JsonNode.Parse(me.Body)?["jellyfinUsername"]) is { Length: > 0 } name ? users.GetUserByName(name)?.Id ?? Guid.Empty : Guid.Empty;
        }
        catch (JsonException)
        {
            return Guid.Empty;
        }
    }

    private sealed record Got(int Status, string? Type, string? To, string[] Set, byte[] Body);

    private static Task SayAsync(HttpResponse answer, int status, string text, CancellationToken ct)
    {
        answer.StatusCode = status;
        return answer.WriteAsJsonAsync(new { message = text }, ct);
    }

    /// <summary>A session with its person and its Seerr in front, in the form that Moonbase takes for one.</summary>
    private static string Mark(string cookie, Guid who, bool other)
    {
        if (!cookie.StartsWith(Session + "=", StringComparison.Ordinal)) return cookie;
        var end = cookie.IndexOf(';', StringComparison.Ordinal);
        var value = cookie[(Session.Length + 1)..(end < 0 ? cookie.Length : end)];
        return $"{Session}={Uri.EscapeDataString($"{Ours}{(other ? 2 : 1)}.{who:N}.{Uri.UnescapeDataString(value)}")}{(end < 0 ? string.Empty : cookie[end..])}";
    }

    private static bool Read(string kept, out Guid who, out bool other, out string inner)
    {
        (who, other, inner) = (Guid.Empty, false, string.Empty);
        if (kept.StartsWith("s%3A", StringComparison.OrdinalIgnoreCase)) kept = Uri.UnescapeDataString(kept);
        var parts = kept.StartsWith(Ours, StringComparison.Ordinal) ? kept[Ours.Length..].Split('.', 3) : [];
        if (parts.Length != 3 || !Guid.TryParseExact(parts[1], "N", out who)) return false;
        (other, inner) = (parts[0] == "2", parts[2]);
        return true;
    }

    /// <summary>Who signs in: by name, or with Quick Connect, which this server has just approved.</summary>
    private Guid Who(string path, byte[] body)
    {
        try
        {
            var said = JsonNode.Parse(body);
            if (path.Equals("auth/jellyfin", StringComparison.OrdinalIgnoreCase)) return Second.Text(said?["username"]) is { Length: > 0 } name ? users.GetUserByName(name)?.Id ?? Guid.Empty : Guid.Empty;
            if (path.Equals("auth/jellyfin/quickconnect/authenticate", StringComparison.OrdinalIgnoreCase)) return quick.GetAuthorizedRequest(Second.Text(said?["secret"])).User?.Id ?? Guid.Empty;
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or ArgumentException or MediaBrowser.Controller.Authentication.AuthenticationException or MediaBrowser.Common.Extensions.ResourceNotFoundException)
        {
        }

        return Guid.Empty;
    }

    private bool Wants(Guid who) => who != Guid.Empty && Second.Settings.SecondFirst.Split('\n').Any(l => Guid.TryParse(l, out var id) && id == who) && SecondController.Seen(second, users, who).Count > 0;

    /// <summary>The address of the usual Seerr, as Jellyfin Enhanced has it now.</summary>
    internal string? Usual()
    {
        var all = Theirs("JellyseerrUrls").Split(['\n', '\r', ','], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return all.Select(u => u.TrimEnd('/')).FirstOrDefault(u => Uri.TryCreate(u, UriKind.Absolute, out var a) && a.Scheme is "http" or "https");
    }

    /// <summary>Its key, for making accounts there.</summary>
    internal string UsualKey() => Theirs("JellyseerrApiKey");

    private string Theirs(string name)
    {
        var config = (plugins.GetPlugin(Enhanced)?.Instance as IHasPluginConfiguration)?.Configuration;
        return config?.GetType().GetProperty(name)?.GetValue(config) as string ?? string.Empty;
    }
}

/// <summary>Where Moonbase believes Seerr to be. Nobody is signed in to Jellyfin here: Moonbase brings Seerr's own session.</summary>
[ApiController]
[AllowAnonymous]
[ApiExplorerSettings(IgnoreApi = true)]
[Route("QuickUpdates/Moonfin/api/v1/{**path}")]
public sealed class SplitController(Split split) : ControllerBase
{
    [AcceptVerbs("GET", "POST", "PUT", "DELETE", "PATCH")]
    public Task Any(string? path) => split.AnswerAsync(HttpContext, path ?? string.Empty);
}
