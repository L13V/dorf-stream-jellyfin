using System.Reflection;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Dto;
using MediaBrowser.Model.Entities;
using MediaBrowser.Model.Querying;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace DorfStream;

/// <summary>The interface's own files, carried inside the plugin.</summary>
public static class WebFiles
{
    private static readonly Assembly Self = typeof(WebFiles).Assembly;

    public static string Stamp { get; } = Self.ManifestModule.ModuleVersionId.ToString("N")[..10];

    public static Stream? Open(string path) => Self.GetManifestResourceStream("web/" + path);

    public static string TypeOf(string path) => Path.GetExtension(path) switch { ".js" => "text/javascript", ".html" => "text/html; charset=utf-8", ".css" => "text/css", ".png" => "image/png", ".svg" => "image/svg+xml", ".woff2" => "font/woff2", _ => "application/octet-stream" };
}

[ApiController]
[Route("DorfStream")]
public class Api(ILibraryManager library, IUserManager users, IDtoService dtos, Popularity popularity, ClipMaker clips, FrameMaker frames, MediaBrowser.Common.Configuration.IConfigurationManager config, MediaBrowser.Controller.Drawing.IImageProcessor images, Health health, Report report) : ControllerBase
{
    private static readonly object DoorLock = new();
    private static object[] _door = [];
    private static DateTime _doorAt = DateTime.MinValue;

    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    [HttpGet("web/{**path}")]
    [AllowAnonymous]
    public ActionResult Web(string path)
    {
        if (WebFiles.Open(path) is not { } file) return NotFound();
        Response.Headers.CacheControl = Request.Query.ContainsKey("v") || path.StartsWith("assets/", StringComparison.Ordinal) ? "public, max-age=31536000, immutable" : "public, max-age=3600";
        return File(file, WebFiles.TypeOf(path));
    }

    /// <summary>Artwork for the sign-in page: picture numbers only, no names, and only where the admin already shows library pictures there (Jellyfin's splash screen).</summary>
    [HttpGet("Door")]
    [AllowAnonymous]
    public ActionResult Door()
    {
        if (config.GetConfiguration("branding") is not MediaBrowser.Model.Branding.BrandingOptions { SplashscreenEnabled: true }) return Ok(Array.Empty<object>());
        Response.Headers.CacheControl = "public, max-age=1800";
        lock (DoorLock)
        {
            if (DateTime.UtcNow - _doorAt > TimeSpan.FromHours(1))
            {
                _door = library.GetItemList(new InternalItemsQuery { IncludeItemTypes = [BaseItemKind.Movie, BaseItemKind.Series], Recursive = true, IsVirtualItem = false, ImageTypes = [ImageType.Backdrop], OrderBy = [(ItemSortBy.CommunityRating, SortOrder.Descending)], Limit = 60 })
                    .Where(x => x.InheritedParentalRatingValue is null or <= 17).OrderBy(_ => Random.Shared.Next()).Take(5).Select(x => (object)new { id = x.Id.ToString("N"), tag = images.GetImageCacheTag(x, x.GetImageInfo(ImageType.Backdrop, 0)) }).ToArray();
                _doorAt = DateTime.UtcNow;
            }

            return Ok(_door);
        }
    }

    [HttpGet("Info")]
    [Authorize]
    public ActionResult Info()
    {
        var s = Plugin.Instance!.Configuration;
        return Ok(new { version = Plugin.Instance.Version.ToString(), previews = s.PreviewSource == "clips", popular = true, youtube = s.AllowYouTube, tubePage = WebFiles.Open("tv/tube.html") is not null, trailers = s.PreviewSource != "none", classicUrl = string.Empty, ssoProviders = Array.Empty<object>() });
    }

    /// <summary>A title's clip, or 404 (and the clip is queued) when there is none yet.</summary>
    [HttpGet("Preview/{id}")]
    [Authorize]
    public ActionResult Preview(Guid id)
    {
        if (users.GetUserById(Me) is not { } user || library.GetItemById<BaseItem>(id, user) is null) return NotFound();
        if (ClipMaker.Find(id) is { } file) { Response.Headers.CacheControl = "private, max-age=86400"; return PhysicalFile(file, "video/mp4", enableRangeProcessing: true); }
        if (Plugin.Instance!.Configuration.PreviewSource == "clips") clips.Ask(id);
        return NotFound();
    }

    /// <summary>The picture at a chapter's start, for films Jellyfin has no chapter pictures of.</summary>
    [HttpGet("Chapter/{id}/{second}")]
    [Authorize]
    public async Task<ActionResult> Chapter(Guid id, int second)
    {
        if (users.GetUserById(Me) is not { } user || library.GetItemById<BaseItem>(id, user) is not Video video) return NotFound();
        if (await frames.Get(video, second, HttpContext.RequestAborted).ConfigureAwait(false) is not { } file) return NotFound();
        Response.Headers.CacheControl = "private, max-age=2592000";
        return PhysicalFile(file, "image/jpeg");
    }

    [HttpGet("Popular")]
    [Authorize]
    public ActionResult Popular([FromQuery] string type = "Movie", [FromQuery] int limit = 10)
    {
        if (users.GetUserById(Me) is not { } user) return NotFound();
        var kind = string.Equals(type, "Series", StringComparison.OrdinalIgnoreCase) ? BaseItemKind.Series : BaseItemKind.Movie;
        limit = Math.Clamp(limit, 1, 30);
        // Only titles this person may see. A quiet server is topped up with its best rated titles.
        var list = popularity.Best(kind).Select(id => library.GetItemById<BaseItem>(id, user)).OfType<BaseItem>().Take(limit).ToList();
        if (list.Count < limit)
            list.AddRange(library.GetItemList(new InternalItemsQuery(user) { IncludeItemTypes = [kind], Recursive = true, IsVirtualItem = false, OrderBy = [(ItemSortBy.CommunityRating, SortOrder.Descending)], Limit = limit * 2 }).Where(x => list.All(y => y.Id != x.Id)).Take(limit - list.Count));
        var options = new DtoOptions(false) { Fields = [ItemFields.Overview, ItemFields.Genres, ItemFields.PrimaryImageAspectRatio, ItemFields.ChildCount, ItemFields.DateCreated, ItemFields.ProviderIds, ItemFields.RemoteTrailers, ItemFields.LocalTrailerCount], EnableUserData = true, EnableImages = true, ImageTypeLimit = 1 };
        return Ok(dtos.GetBaseItemDtos(list, options, user));
    }

    /// <summary>How busy the machine is, and was in the last hour.</summary>
    [HttpGet("Health")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult Machine() => Ok(health.Now());

    /// <summary>What the library is made of. The first one takes a moment and is made in the background.</summary>
    [HttpGet("Report")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult Library([FromQuery] bool again = false) => Ok(report.Get(again));

    [HttpGet("Clips")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult Clips() { var (count, bytes) = ClipMaker.Stored(); return Ok(new { count, megabytes = bytes / 1_000_000 }); }

    [HttpDelete("Clips")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult ClearClips() { ClipMaker.Clear(); FrameMaker.Clear(); return NoContent(); }
}
