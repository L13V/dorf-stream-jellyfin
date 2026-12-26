using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Tasks;
using Microsoft.Extensions.Logging;

namespace DorfStream;

/// <summary>Nightly: clips and large pictures for the titles people are most likely to land on.</summary>
public class NightWork(ILibraryManager library, ClipMaker clips, IServerApplicationHost host, IHttpClientFactory http, ILogger<NightWork> log) : IScheduledTask
{
    public string Name => "Prepare Dorf-Stream previews";

    public string Key => "DorfStreamPreviews";

    public string Description => "Makes short clips and large pictures ahead of time so pages open quickly. Waits while anyone is watching.";

    public string Category => "Dorf-Stream";

    public IEnumerable<TaskTriggerInfo> GetDefaultTriggers() => [new TaskTriggerInfo { Type = TaskTriggerInfoType.DailyTrigger, TimeOfDayTicks = TimeSpan.FromHours(4).Ticks, MaxRuntimeTicks = TimeSpan.FromHours(3).Ticks }];

    public async Task ExecuteAsync(IProgress<double> progress, CancellationToken stop)
    {
        var s = Plugin.Instance!.Configuration;
        if (!s.Enabled) return;
        var each = Math.Clamp(s.ClipsAhead, 0, 2000);
        var list = new[] { ItemSortBy.DateCreated, ItemSortBy.CommunityRating }.SelectMany(by => new[] { BaseItemKind.Movie, BaseItemKind.Series }.SelectMany(k => library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [k], Recursive = true, IsVirtualItem = false, OrderBy = [(by, SortOrder.Descending)], Limit = each }))).DistinctBy(x => x.Id).ToList();
        int done = 0, made = 0;
        foreach (var item in list)
        {
            stop.ThrowIfCancellationRequested();
            await Pictures(item, stop).ConfigureAwait(false);
            if (s.PreviewSource == "clips") { try { if (await clips.Make(item, stop).ConfigureAwait(false)) made++; } catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Preview for {Name} failed", item.Name); } }
            progress.Report(100d * ++done / list.Count);
        }

        log.LogInformation("Dorf-Stream prepared {Count} titles, {Made} new clips", list.Count, made);
    }

    /// <summary>Asks the server for the same sizes the pages use, which makes it keep them ready.</summary>
    private async Task Pictures(BaseItem item, CancellationToken stop)
    {
        if (!item.HasImage(ImageType.Backdrop, 0)) return;
        var client = http.CreateClient();
        var tag = Uri.EscapeDataString(library.GetItemById(item.Id) is { } i && host.Resolve<MediaBrowser.Controller.Drawing.IImageProcessor>().GetImageCacheTag(i, i.GetImageInfo(ImageType.Backdrop, 0)) is { } t ? t : string.Empty);
        foreach (var w in new[] { 160, 800, 1920 })
        {
            try { using var r = await client.GetAsync(new Uri($"{host.GetApiUrlForLocalAccess()}/Items/{item.Id:N}/Images/Backdrop/0?tag={tag}&maxWidth={w}&quality=88&format=Webp"), stop).ConfigureAwait(false); }
            catch (HttpRequestException e) { log.LogDebug(e, "Picture for {Name} not prepared", item.Name); return; }
        }
    }
}
