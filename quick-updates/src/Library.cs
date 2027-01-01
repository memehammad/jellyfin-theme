using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Providers;
using MediaBrowser.Model.IO;
using Microsoft.Extensions.Logging;

namespace QuickUpdates;

/// <summary>
/// Puts one new file into the library. Jellyfin itself waits a minute after a change, and then reads the whole library
/// folder; this reads only the new folder, in the same way, so that Jellyfin's own look later finds it as it should be.
/// </summary>
public sealed class Library(ILibraryManager library, IFileSystem files, ILogger<Library> logger)
{
    /// <summary>Whether the file is in the library now, or needs nothing more from here.</summary>
    internal async Task<bool> AddAsync(string arrPath, (string Jellyfin, string Arr)[] maps, CancellationToken ct)
    {
        if (Find(arrPath, maps) is not var (path, root)) return false;
        if (library.FindByPath(path, false) != null) return true;

        /* Up to the nearest folder that Jellyfin has, and what is new below it */
        var top = path;
        Folder? parent = null;
        while (parent == null)
        {
            var above = Path.GetDirectoryName(top);
            if (string.IsNullOrEmpty(above) || above.Length < root.Length) return false;
            parent = library.FindByPath(above, true) as Folder;
            if (parent == null) top = above;
        }

        try
        {
            var reader = new DirectoryService(files);
            var options = new MetadataRefreshOptions(reader);
            var info = Directory.Exists(top) ? files.GetDirectoryInfo(top) : files.GetFileInfo(top);
            var found = library.ResolvePaths([info], reader, parent, library.GetLibraryOptions(parent), library.GetContentType(parent))
                .Where(item => library.GetItemById(item.Id) == null).ToList();
            if (found.Count == 0)
            {
                /* Another version of a film that is there already: that is for Jellyfin to sort out */
                return true;
            }

            foreach (var item in found) item.SetParent(parent);
            library.CreateItems(found, parent, ct);
            foreach (var item in found)
            {
                await item.RefreshMetadata(options, ct).ConfigureAwait(false);
                if (item is Folder folder) await folder.ValidateChildren(new Progress<double>(), options, recursive: true, cancellationToken: ct).ConfigureAwait(false);
            }

            logger.LogInformation("Quick Updates: {Name} is in the library", string.Join(", ", found.Select(item => item.Name)));
            return true;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning(e, "Quick Updates: {Path} is left to Jellyfin's own look", path);
            return true;
        }
    }

    /// <summary>The file as Jellyfin sees it, and the library folder it is in. Sonarr and Radarr often know the same folder by another name.</summary>
    internal (string Path, string Root)? Find(string arrPath, (string Jellyfin, string Arr)[] maps)
    {
        var roots = library.GetVirtualFolders().SelectMany(v => v.Locations ?? []).Select(r => r.TrimEnd('/', '\\')).Where(r => r.Length > 0).OrderByDescending(r => r.Length).ToArray();
        var name = arrPath.Replace('\\', '/');
        if (name.Split('/').Contains("..")) return null;
        foreach (var (jellyfin, arr) in maps)
        {
            var from = arr.Replace('\\', '/');
            if (name.StartsWith(from + '/', StringComparison.Ordinal)) { name = jellyfin + name[from.Length..]; break; }
        }

        if (roots.FirstOrDefault(r => name.StartsWith(r.Replace('\\', '/') + '/', StringComparison.Ordinal)) is { } same && File.Exists(name)) return (Path.GetFullPath(name), same);

        /* The longest end of the path that is there below a library's folder. Never the file's name alone */
        var parts = name.Split('/', StringSplitOptions.RemoveEmptyEntries);
        for (var skip = 1; skip < parts.Length - 1; skip++)
        {
            var hits = roots.Select(r => (Path: Path.Combine([r, .. parts[skip..]]), Root: r)).Where(p => File.Exists(p.Path)).ToArray();
            if (hits.Length == 0) continue;
            /* The same film in two languages has the same name in two libraries: the one whose folder is called the same
               ("/data/Filme" and "/media/Filme"), else the one that Jellyfin does not have yet. Both are new files of ours */
            var alike = hits.Where(p => string.Equals(Path.GetFileName(p.Root), parts[skip - 1], StringComparison.OrdinalIgnoreCase)).ToArray();
            if (alike.Length > 0) hits = alike;
            return hits.Length == 1 ? hits[0] : hits.OrderBy(p => library.FindByPath(p.Path, false) != null).First();
        }

        return null;
    }
}
