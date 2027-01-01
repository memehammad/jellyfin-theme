using System.Text;
using System.Text.Json;
using MediaBrowser.Controller.Library;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>Tells the server's owner about a report that waits for them, once, on Discord or ntfy.</summary>
public sealed class Teller(Reports reports, IUserManager users, ILogger<Teller> logger) : BackgroundService
{
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(15) };

    public override void Dispose()
    {
        _http.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(10));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false))
            {
                var url = Second.Settings.NotifyUrl;
                if (url.Trim().Length == 0) continue;
                foreach (var r in reports.All().Where(r => r.Needs && !r.Told && DateTime.UtcNow - r.At < TimeSpan.FromDays(1)).Take(5))
                {
                    var who = string.Join(", ", r.People.Select(p => users.GetUserById(p)?.Username).Where(n => n != null));
                    var what = r.Kind switch { "play" => "won't play or stops", "sound" => "has the wrong language or no sound", _ => "has something else wrong" };
                    var so = r.Swap?.State switch { "none" => "No other version was found.", "stuck" or "lost" => "Getting another version got stuck.", _ => r.Detail };
                    /* (Not again every ten seconds when it does not work: the list has it too) */
                    reports.Set(r.Id, x => x.Told = true);
                    await SendAsync(url, r.Title, $"{who} says it {what}. {so}".Trim(), stoppingToken).ConfigureAwait(false);
                }
            }
        }
        catch (OperationCanceledException)
        {
            /* Jellyfin stops */
        }
    }

    internal async Task<bool> SendAsync(string url, string title, string text, CancellationToken ct)
    {
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var to) || to.Scheme is not ("http" or "https")) return false;
        try
        {
            /* (Nobody can be called by a film's name) */
            using var body = to.AbsolutePath.StartsWith("/api/webhooks/", StringComparison.Ordinal)
                ? new StringContent(JsonSerializer.Serialize(new { content = $"**{title}**\n{text}", allowed_mentions = new { parse = Array.Empty<string>() } }), Encoding.UTF8, "application/json")
                : new StringContent($"{title}\n{text}", Encoding.UTF8, "text/plain");
            using var answer = await _http.PostAsync(to, body, ct).ConfigureAwait(false);
            if (answer.IsSuccessStatusCode) return true;
            logger.LogWarning("Quick Updates: the message about a report was refused: {Status}", (int)answer.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Quick Updates: the message about a report could not be sent: {Reason}", e.Message);
        }

        return false;
    }
}
