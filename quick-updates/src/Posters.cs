using System.Collections.Concurrent;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Net;
using MediaBrowser.Controller.Drawing;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Movies;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.Drawing;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Providers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>
/// What a requested title will look like in the library: its poster, logo and text as the library's own settings would
/// bring them (which providers, in which order, in which language). Nothing of it is saved in Jellyfin.
/// </summary>
public sealed class Posters(IProviderManager providers, ILibraryManager library, Second second, IHttpClientFactory http, IApplicationPaths paths, IImageEncoder encoder, ILogger<Posters> logger) : IDisposable
{
    private const int Most = 1000, Largest = 12 * 1024 * 1024;
    private readonly ConcurrentDictionary<string, Lazy<Task<Look?>>> _looks = new();
    private readonly ConcurrentDictionary<string, string> _types = new();
    private readonly Lock _small = new();
    private readonly SemaphoreSlim _few = new(6, 6);
    private readonly Lazy<string> _folder = new(() =>
    {
        /* Pictures of the last run have names that nobody knows any more */
        var folder = Path.Combine(paths.CachePath, "quick-updates-pictures");
        if (Directory.Exists(folder)) Directory.Delete(folder, true);
        Directory.CreateDirectory(folder);
        return folder;
    });

    public void Dispose() => _few.Dispose();

    /// <summary>Looked up once in twelve hours: posters can carry ratings. What failed is tried again after a few minutes.</summary>
    internal async Task<Look?> AskAsync(bool show, int id, bool theirs)
    {
        var key = $"{show}{id}{theirs}";
        if (_looks.Count > Most) Empty();
        var asked = _looks.GetOrAdd(key, _ => new(() => FindAsync(show, id, theirs)));
        var look = await asked.Value.ConfigureAwait(false);
        if (look != null && DateTime.UtcNow - look.At < (look.Poster == null ? TimeSpan.FromMinutes(5) : TimeSpan.FromHours(12))) return look;
        if (look == null) _looks.TryRemove(new(key, asked));
        else if (_looks.TryUpdate(key, new(() => FindAsync(show, id, theirs)), asked)) return await AskAsync(show, id, theirs).ConfigureAwait(false);
        return look;
    }

    /// <summary>A picture's file, by the name that only <see cref="AskAsync"/> gives away.</summary>
    internal (string Path, string Type)? Picture(string name) => _types.TryGetValue(name, out var type) ? (Where(name, type), type) : null;

    /// <summary>(Jellyfin goes by the ending when it makes one smaller.)</summary>
    private string Where(string name, string type) => Path.Combine(_folder.Value, name + "." + type[6..].Replace("jpeg", "jpg", StringComparison.Ordinal));

    /// <summary>The same picture as wide as a poster in a list. Providers send them several times as large.</summary>
    internal (string Path, string Type)? Small(string name)
    {
        if (Picture(name) is not { } full) return null;
        var to = Path.Combine(_folder.Value, name + "-small.webp");
        lock (_small)
        {
            if (File.Exists(to)) return (to, "image/webp");
            try
            {
                encoder.EncodeImage(full.Path, DateTime.UtcNow, to, false, null, 86, new ImageProcessingOptions { MaxWidth = 440, Quality = 86, SupportedOutputFormats = [ImageFormat.Webp] }, ImageFormat.Webp);
                return File.Exists(to) ? (to, "image/webp") : full;
            }
            catch (Exception e)
            {
                logger.LogWarning("Backstage: a picture could not be made smaller: {Reason}", e.Message);
                return full;
            }
        }
    }

    private void Empty()
    {
        _looks.Clear();
        foreach (var name in _types.Keys.ToArray())
        {
            if (!_types.TryRemove(name, out var type)) continue;
            File.Delete(Where(name, type));
            File.Delete(Path.Combine(_folder.Value, name + "-small.webp"));
        }
    }

    private async Task<Look?> FindAsync(bool show, int id, bool theirs)
    {
        await _few.WaitAsync().ConfigureAwait(false);
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(40));
        try
        {
            BaseItem item = show ? new Series() : new Movie();
            item.Id = Guid.NewGuid();
            item.SetProviderId(MetadataProvider.Tmdb, id.ToString(System.Globalization.CultureInfo.InvariantCulture));
            /* In the library's folder, so that Jellyfin takes that library's settings for it */
            if (Folder(show, theirs) is not { } folder) return null;
            item.ParentId = folder.Id;
            BaseItem? text = show
                ? await TextAsync<Series, SeriesInfo>((Series)item, limit.Token).ConfigureAwait(false)
                : await TextAsync<Movie, MovieInfo>((Movie)item, limit.Token).ConfigureAwait(false);
            if (text != null) foreach (var (name, value) in text.ProviderIds) item.ProviderIds.TryAdd(name, value);
            item.Name = text?.Name ?? string.Empty;
            return new(DateTime.UtcNow, text?.Name, text?.Overview, text?.Tagline, text?.OfficialRating, text?.Genres ?? [],
                await PictureAsync(item, ImageType.Primary, limit.Token).ConfigureAwait(false),
                await PictureAsync(item, ImageType.Logo, limit.Token).ConfigureAwait(false));
        }
        catch (Exception e)
        {
            logger.LogWarning("Backstage: no picture for the requested title {Id}: {Reason}", id, e.Message);
            return null;
        }
        finally
        {
            _few.Release();
        }
    }

    private Folder? Folder(bool show, bool theirs)
    {
        var second1 = second.Libraries();
        return library.GetVirtualFolders()
            .Where(v => v.CollectionType == (show ? CollectionTypeOptions.tvshows : CollectionTypeOptions.movies) && Guid.TryParse(v.ItemId, out var id) && second1.Contains(id) == theirs)
            .Select(v => library.GetItemById(Guid.Parse(v.ItemId)))
            .OfType<CollectionFolder>().SelectMany(c => c.GetPhysicalFolders()).FirstOrDefault();
    }

    /// <summary>The text of the first provider that knows it.</summary>
    private async Task<T?> TextAsync<T, TInfo>(T item, CancellationToken ct)
        where T : BaseItem, IHasLookupInfo<TInfo>
        where TInfo : ItemLookupInfo, new()
    {
        var info = new TInfo { ProviderIds = new(item.ProviderIds), MetadataLanguage = item.GetPreferredMetadataLanguage(), MetadataCountryCode = item.GetPreferredMetadataCountryCode(), IsAutomated = true };
        foreach (var provider in providers.GetMetadataProviders<T>(item, library.GetLibraryOptions(item)).OfType<IRemoteMetadataProvider<T, TInfo>>())
        {
            try
            {
                var answer = await provider.GetMetadata(info, ct).ConfigureAwait(false);
                if (answer is { HasMetadata: true, Item: { } found } && !string.IsNullOrEmpty(found.Name)) return found;
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                logger.LogDebug("Backstage: {Provider} did not answer: {Reason}", provider.Name, e.Message);
            }
        }

        return null;
    }

    /// <summary>The first picture of the first provider that has one, as a refresh would take it. One that does not load is passed over.</summary>
    private async Task<string?> PictureAsync(BaseItem item, ImageType type, CancellationToken ct)
    {
        var all = await providers.GetAvailableRemoteImages(item, new RemoteImageQuery(string.Empty) { ImageType = type, IncludeAllLanguages = false, IncludeDisabledProviders = false }, ct).ConfigureAwait(false);
        foreach (var one in all.Where(i => i.Type == type && !string.IsNullOrEmpty(i.Url)).DistinctBy(i => i.ProviderName).Take(3))
        {
            try
            {
                using var client = http.CreateClient(NamedClient.Default);
                using var answer = await client.GetAsync(new Uri(one.Url!), HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
                var kind = answer.Content.Headers.ContentType?.MediaType ?? string.Empty;
                if (!answer.IsSuccessStatusCode || kind is not ("image/jpeg" or "image/png" or "image/webp" or "image/avif") || answer.Content.Headers.ContentLength > Largest) continue;
                var bytes = await answer.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false);
                if (bytes.Length is 0 or > Largest) continue;
                var name = Guid.NewGuid().ToString("N");
                await File.WriteAllBytesAsync(Where(name, kind), bytes, ct).ConfigureAwait(false);
                _types[name] = kind;
                return name;
            }
            catch (Exception e) when (e is HttpRequestException or IOException or UriFormatException || (e is OperationCanceledException && !ct.IsCancellationRequested))
            {
                logger.LogDebug("Backstage: {Provider}'s picture did not load: {Reason}", one.ProviderName, e.Message);
            }
        }

        return null;
    }
}

/// <summary>What is known about a title. The pictures are names for <see cref="PostersController.Picture"/>.</summary>
public sealed record Look([property: System.Text.Json.Serialization.JsonIgnore] DateTime At, string? Name, string? Overview, string? Tagline, string? Rating, IReadOnlyList<string> Genres, string? Poster, string? Logo);

[ApiController]
[Route("QuickUpdates/Look")]
public sealed class PostersController(Posters posters, Second second, IUserManager users) : ControllerBase
{
    /// <summary>How a film or show will look once it is in the library.</summary>
    /// <param name="type">"movie" or "tv".</param>
    /// <param name="id">Its TMDB number.</param>
    /// <param name="theirs">Whether it is for the second language's library.</param>
    [HttpGet("{type}/{id:int}")]
    [Authorize]
    public async Task<ActionResult> Get(string type, int id, [FromQuery] bool theirs)
    {
        if (type is not ("movie" or "tv") || id <= 0) return BadRequest();
        var me = Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var u) ? u : Guid.Empty;
        if (theirs && SecondController.Seen(second, users, me).Count == 0) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return await posters.AskAsync(type == "tv", id, theirs).ConfigureAwait(false) is { } look ? Ok(look) : NotFound();
    }

    /// <summary>Pictures can't send who asks, as elsewhere in Jellyfin. Their names can't be guessed.</summary>
    [HttpGet("Picture/{name}")]
    [AllowAnonymous]
    public ActionResult Picture(string name, [FromQuery] bool small)
    {
        if ((small ? posters.Small(name) : posters.Picture(name)) is not { } file || !System.IO.File.Exists(file.Path)) return NotFound();
        Response.Headers.CacheControl = "private, max-age=43200";
        Response.Headers.XContentTypeOptions = "nosniff";
        return PhysicalFile(file.Path, file.Type);
    }
}
