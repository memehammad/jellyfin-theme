using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace QuickUpdates;

/// <summary>The addresses and keys of Sonarr and Radarr are Jellyfin Enhanced's. Only a second Seerr has settings here.</summary>
public sealed class Plugin : BasePlugin<Settings>, IHasWebPages
{
    public Plugin(IApplicationPaths paths, IXmlSerializer xml)
        : base(paths, xml) => Instance = this;

    internal static Plugin? Instance { get; private set; }

    public override string Name => "Backstage";

    public override Guid Id => new("5f0c1f39-0f5b-4b9e-9a5e-3a4d6c0b7e21");

    public override string Description => "Requests, downloads, broken videos, invites and weekly picks, for the theme.";

    /// <summary>(The second one has the add-on's first name, which older links still use. The id, the addresses and the files keep it too: settings and Moonbase hang on them)</summary>
    public IEnumerable<PluginPageInfo> GetPages() =>
    [
        new() { Name = Name, DisplayName = Name, EmbeddedResourcePath = "QuickUpdates.settings.html", EnableInMainMenu = true, MenuSection = "server", MenuIcon = "theaters" },
        new() { Name = "Quick Updates", EmbeddedResourcePath = "QuickUpdates.settings.html" },
    ];
}

public sealed class Registrator : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection services, IServerApplicationHost host)
    {
        services.AddSingleton<Source>();
        services.AddSingleton<Library>();
        services.AddSingleton<First>();
        services.AddSingleton<Second>();
        services.AddSingleton<Limits>();
        services.AddSingleton<Split>();
        services.AddSingleton<Posters>();
        services.AddSingleton<Watcher>();
        services.AddSingleton<Reports>();
        services.AddHostedService(p => p.GetRequiredService<Reports>());
        services.AddSingleton<Teller>();
        services.AddHostedService(p => p.GetRequiredService<Teller>());
        services.AddSingleton<Mender>();
        services.AddHostedService(p => p.GetRequiredService<Mender>());
        services.AddSingleton<Invites>();
        services.AddHostedService(p => p.GetRequiredService<Invites>());
        services.AddSingleton<Picks>();
        services.AddHostedService(p => p.GetRequiredService<Picks>());
        services.AddHostedService(p => p.GetRequiredService<Watcher>());
    }
}

/// <summary>What the theme asks every few seconds, for the titles that its user waits for.</summary>
[ApiController]
[Authorize]
[Route("QuickUpdates")]
public sealed class QuickUpdatesController(Watcher watcher) : ControllerBase
{
    /// <summary>The downloads of some titles.</summary>
    /// <param name="titles">TMDB numbers, as "movie:603,tv:1399".</param>
    [HttpGet("News")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<News> Get([FromQuery] string? titles)
    {
        Response.Headers.CacheControl = "no-store";
        return watcher.Ask((titles ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries).Take(100).ToHashSet(StringComparer.Ordinal));
    }
}

/// <summary>For the settings page: whether what it needs from Jellyfin Enhanced could be read.</summary>
[ApiController]
[Authorize(Policy = MediaBrowser.Common.Api.Policies.RequiresElevation)]
[Route("QuickUpdates/Source")]
public sealed class SourceController(Source source) : ControllerBase
{
    [HttpGet]
    public ActionResult Get()
    {
        Response.Headers.CacheControl = "no-store";
        var any = source.Any;
        return Ok(new { source.Trouble, Kept = any });
    }
}

/// <summary>News for a page.</summary>
/// <param name="On">Whether every enabled Sonarr and Radarr answers. Without that a missing download says nothing.</param>
/// <param name="Library">Another number once something new is in the library.</param>
/// <param name="Downloads">What is being downloaded of the titles asked for.</param>
/// <param name="Searches">How the search for each of them stands. A title that has not been looked at yet is missing.</param>
public sealed record News(bool On, long Library, IReadOnlyList<Download> Downloads, IReadOnlyList<Search> Searches);

/// <summary>"searching", "none" (nothing found), "soon" (not released, so nobody looks), "more" (a show that has every episode that is out), "landed" (its file is there) or "unknown" (not there).</summary>
/// <param name="Date">When it or the next episode comes out, if that is known.</param>
public sealed record Search(string Source, int TmdbId, string State, DateTime? Date, bool Second);

/// <summary>One download, of a film or an episode.</summary>
public sealed record Download(string Source, string Service, int TmdbId, int? SeasonNumber, int? EpisodeNumber, string Status, double Progress, long TotalSize, string? TimeRemaining, bool Second);
