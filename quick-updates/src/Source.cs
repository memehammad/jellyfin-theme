using System.Collections;
using System.Text.Json;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>A Sonarr or Radarr as it is entered in Jellyfin Enhanced.</summary>
public sealed record Arr(string Kind, string Name, string Url, string Key, string Maps);

/// <summary>What is taken from Jellyfin Enhanced's settings.</summary>
public sealed record Entered(IReadOnlyList<Arr> Arrs, string Seerrs, string SeerrKey, Rules? Rules = null);

/// <summary>How its settings want requests to be handled. One that is missing there is as in a new installation.</summary>
/// <param name="On">Whether Seerr is switched on.</param>
/// <param name="Make">Whether somebody without an account in Seerr gets one.</param>
/// <param name="Not">Who does not.</param>
/// <param name="Except">Allowed tags that do not count for titles in Seerr.</param>
/// <param name="Watchlist">Whether what is requested goes on the watchlist.</param>
/// <param name="OneSeason">Whether only one season can be asked for at a time.</param>
public sealed record Rules(bool On = true, bool Make = false, string Not = "", string Except = "", bool Watchlist = false, bool OneSeason = false);

/// <summary>
/// The only place that looks into Jellyfin Enhanced. Its settings have no fixed form, so an update of it may move them, and
/// Jellyfin updates plugins by itself. So the last ones that could be read are kept here. They are used for as long as it is
/// missing, switched off or changed, and the settings page says so. What is changed or removed in its settings counts at once.
/// </summary>
public sealed class Source(IPluginManager plugins, ILogger<Source> logger)
{
    private static readonly Guid Enhanced = new("f69e946a-4b3c-4e9a-8f0a-8d7c1b2c4d9b");
    private static readonly string[] Kinds = ["Sonarr", "Radarr"];
    private readonly object _lock = new();
    private Entered? _kept;
    private string _text = string.Empty;
    private bool _read;

    private static string? Store => Plugin.Instance is { } p ? Path.Combine(p.DataFolderPath, "entered.json") : null;

    /// <summary>Why the kept ones are in use: "missing" or "changed". Null: everything could be read.</summary>
    internal string? Trouble { get; private set; }

    /// <summary>Whether there is anything to go on.</summary>
    internal bool Any => Now() is { } e && (e.Arrs.Count > 0 || e.Seerrs.Length > 0);

    internal Entered Now()
    {
        lock (_lock)
        {
            if (!_read) (_read, _kept) = (true, Load());
            /* (Each part by itself: a change to one leaves the others as they are now) */
            var config = (plugins.GetPlugin(Enhanced)?.Instance as IHasPluginConfiguration)?.Configuration;
            var arrs = config == null ? null : Try(() => Arrs(config));
            var (seerrs, key) = config == null ? (null, null) : (Text(config, "JellyseerrUrls"), Text(config, "JellyseerrApiKey"));
            var trouble = config == null ? "missing" : arrs == null || seerrs == null || key == null ? "changed" : null;
            if (trouble != Trouble)
            {
                if (trouble != null) logger.LogWarning("Backstage: Jellyfin Enhanced is {Trouble}. {Then}", trouble, _kept != null ? "Its last known settings are used" : "There are no earlier settings of it to use");
                else logger.LogInformation("Backstage: Jellyfin Enhanced's settings can be read again");
                Trouble = trouble;
            }

            var now = new Entered(arrs ?? _kept?.Arrs ?? [], seerrs ?? _kept?.Seerrs ?? string.Empty, key ?? _kept?.SeerrKey ?? string.Empty,
                config == null ? _kept?.Rules : new(Flag(config, "JellyseerrEnabled", true), Flag(config, "JellyseerrAutoImportUsers"), Text(config, "JellyseerrImportBlockedUsers") ?? string.Empty,
                    Text(config, "JellyseerrAllowedTagExclusionPatterns") ?? string.Empty, Flag(config, "AddRequestedMediaToWatchlist"), Flag(config, "JellyseerrSingleSeasonRequestOnly")));
            if (trouble != "missing") Keep(now);
            return now;
        }
    }

    private static List<Arr>? Arrs(object config)
    {
        var arrs = new List<Arr>();
        foreach (var kind in Kinds)
        {
            if (config.GetType().GetMethod($"GetEnabled{kind}Instances", Type.EmptyTypes)?.Invoke(config, null) is not IEnumerable list) return null;
            foreach (var one in list)
            {
                if (Text(one, "Url") is not { } url || Text(one, "ApiKey") is not { } key) return null;
                arrs.Add(new(kind, Text(one, "Name") ?? kind, url.TrimEnd('/'), key, Text(one, "PathMappings") ?? string.Empty));
            }
        }

        return arrs;
    }

    private static List<Arr>? Try(Func<List<Arr>?> read)
    {
        try
        {
            return read();
        }
        catch (Exception e) when (e is System.Reflection.TargetInvocationException or InvalidOperationException or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }

    /// <summary>Null when there is no such setting any more. One that is only empty is empty.</summary>
    private static string? Text(object of, string name) => of.GetType().GetProperty(name) is { } p && p.PropertyType == typeof(string) ? (p.GetValue(of) as string)?.Trim() ?? string.Empty : null;

    private static bool Flag(object of, string name, bool missing = false) => of.GetType().GetProperty(name)?.GetValue(of) as bool? ?? missing;

    private Entered? Load()
    {
        try
        {
            if (Store is not { } f || !File.Exists(f)) return null;
            _text = File.ReadAllText(f);
            return JsonSerializer.Deserialize<Entered>(_text) is { Arrs: not null, Seerrs: not null, SeerrKey: not null } e ? e : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            logger.LogWarning(e, "Backstage: the settings kept from Jellyfin Enhanced could not be read");
            return null;
        }
    }

    private void Keep(Entered now)
    {
        _kept = now;
        var text = JsonSerializer.Serialize(now);
        if (text == _text || Store is not { } f) return;
        _text = text;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(f)!);
            File.WriteAllText(f + ".new", text);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(f + ".new", UnixFileMode.UserRead | UnixFileMode.UserWrite);
            File.Move(f + ".new", f, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(e, "Backstage: the settings from Jellyfin Enhanced could not be kept");
        }
    }
}
