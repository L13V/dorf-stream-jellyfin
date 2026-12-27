using Jellyfin.Data.Enums;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using Microsoft.Extensions.Logging;

namespace DorfStream;

/// <summary>What the library is made of: how large, how sharp, in which formats, and what is missing. For the administrator; it is about files, not about people.</summary>
public sealed class Report(ILibraryManager library, ILogger<Report> log)
{
    private readonly Lock _lock = new();
    private object? _last;
    private DateTime _at;
    private int _done, _all;
    private Task? _busy;

    /// <summary>The last report, and starts a new one when there is none, when it is older than a day, or when asked.</summary>
    public object Get(bool again)
    {
        lock (_lock)
        {
            if (_busy is null or { IsCompleted: true } && (_last is null || again || DateTime.UtcNow - _at > TimeSpan.FromDays(1))) { _done = _all = 0; _busy = Task.Run(Make); }
            return new { busy = _busy is { IsCompleted: false }, done = _done, all = _all, at = _last is null ? (DateTime?)null : _at, report = _last };
        }
    }

    private sealed class Pile { public int Count; public long Size; public long Ticks; public void Add(BaseItem i) { Count++; Size += i.Size ?? 0; Ticks += i.RunTimeTicks ?? 0; } }

    private async Task Make()
    {
        try
        {
            var folders = library.GetVirtualFolders().SelectMany(f => (f.Locations ?? []).Select(l => (f.Name, Path: l.TrimEnd('/', '\\')))).OrderByDescending(f => f.Path.Length).ToList();
            var items = library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [BaseItemKind.Movie, BaseItemKind.Episode, BaseItemKind.Series], Recursive = true, IsVirtualItem = false });
            _all = items.Count;
            Dictionary<string, Pile> libraries = [], sharpness = [], codecs = [], wrappings = [], colour = [];
            List<BaseItem> noPicture = [], noPlot = [], unknown = [];
            List<Video> films = [];
            foreach (var i in items)
            {
                _done++;
                if (_done % 40 == 0) await Task.Delay(5).ConfigureAwait(false); // leave room for whoever is watching
                if (i is not Episode)
                {
                    if (!i.HasImage(ImageType.Primary)) noPicture.Add(i);
                    if (string.IsNullOrWhiteSpace(i.Overview)) noPlot.Add(i);
                    if (i.ProviderIds is null || i.ProviderIds.Count == 0) unknown.Add(i);
                }

                if (i is not Video v) continue;
                films.Add(v);
                Into(libraries, folders.FirstOrDefault(f => v.Path is { } p && p.StartsWith(f.Path, StringComparison.OrdinalIgnoreCase)).Name ?? "Elsewhere", v);
                Into(wrappings, (v.Container ?? Path.GetExtension(v.Path ?? string.Empty).TrimStart('.')).Split(',')[0].ToLowerInvariant(), v);
                var s = v.GetMediaStreams().FirstOrDefault(x => x.Type == MediaStreamType.Video);
                int w = s?.Width ?? v.Width, h = s?.Height ?? v.Height;
                Into(sharpness, w >= 3200 || h >= 1800 ? "4K" : w >= 1800 || h >= 1000 ? "1080p" : w >= 1200 || h >= 700 ? "720p" : w > 0 ? "SD" : "Unknown", v);
                Into(codecs, (s?.Codec ?? "unknown").ToLowerInvariant(), v);
                Into(colour, s is null ? "Unknown" : s.VideoRange.ToString() == "HDR" ? "HDR" : "SDR", v);
            }

            var twice = films.OfType<MediaBrowser.Controller.Entities.Movies.Movie>().Where(m => m.ProviderIds is not null && m.ProviderIds.ContainsKey("Tmdb")).GroupBy(m => m.ProviderIds["Tmdb"]).Where(g => g.Count() > 1).SelectMany(g => g).ToList<BaseItem>();
            var result = new
            {
                titles = films.Count, size = films.Sum(f => f.Size ?? 0), ticks = films.Sum(f => f.RunTimeTicks ?? 0),
                libraries = Say(libraries), sharpness = Say(sharpness), codecs = Say(codecs), wrappings = Say(wrappings), colour = Say(colour),
                largest = films.OrderByDescending(f => f.Size ?? 0).Take(20).Select(Short).ToArray(),
                noPicture = Some(noPicture), noPlot = Some(noPlot), unknown = Some(unknown), twice = Some(twice)
            };
            lock (_lock) { _last = result; _at = DateTime.UtcNow; }
        }
        catch (Exception e) { log.LogWarning(e, "The library report could not be made"); }

        static void Into(Dictionary<string, Pile> d, string k, BaseItem i) { if (k.Length == 0) k = "unknown"; if (!d.TryGetValue(k, out var p)) d[k] = p = new Pile(); p.Add(i); }
        static object[] Say(Dictionary<string, Pile> d) => d.OrderByDescending(x => x.Value.Size).ThenByDescending(x => x.Value.Count).Select(x => (object)new { name = x.Key, count = x.Value.Count, size = x.Value.Size, ticks = x.Value.Ticks }).ToArray();
        static object Some(List<BaseItem> l) => new { count = l.Count, some = l.OrderBy(x => x.SortName, StringComparer.OrdinalIgnoreCase).Take(100).Select(Short).ToArray() };
        static object Short(BaseItem i) => new { id = i.Id.ToString("N"), name = i is Episode e ? $"{e.SeriesName} S{e.ParentIndexNumber:00}E{e.IndexNumber:00} {e.Name}" : i.Name, year = i.ProductionYear, size = i.Size ?? 0, path = i.Path };
    }
}
