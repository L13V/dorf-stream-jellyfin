using System.Reflection;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Dto;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Model.Dto;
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

    public static string TypeOf(string path) => Path.GetExtension(path) switch { ".js" => "text/javascript", ".css" => "text/css", ".png" => "image/png", ".svg" => "image/svg+xml", ".woff2" => "font/woff2", _ => "application/octet-stream" };
}

[ApiController]
[Route("DorfStream")]
public class Api(ILibraryManager library, IUserManager users, IDtoService dtos, Popularity popularity, ClipMaker clips, FrameMaker frames) : ControllerBase
{
    private Guid Me => Guid.TryParse(User.FindFirst("Jellyfin-UserId")?.Value, out var id) ? id : Guid.Empty;

    [HttpGet("web/{**path}")]
    [AllowAnonymous]
    public ActionResult Web(string path)
    {
        if (WebFiles.Open(path) is not { } file) return NotFound();
        Response.Headers.CacheControl = Request.Query.ContainsKey("v") || path.StartsWith("assets/", StringComparison.Ordinal) ? "public, max-age=31536000, immutable" : "public, max-age=3600";
        return File(file, WebFiles.TypeOf(path));
    }

    [HttpGet("Info")]
    [Authorize]
    public ActionResult Info()
    {
        var s = Plugin.Instance!.Configuration;
        return Ok(new { version = Plugin.Instance.Version.ToString(), previews = s.PreviewSource == "clips", popular = true, youtube = s.AllowYouTube, trailers = s.PreviewSource != "none", classicUrl = string.Empty, ssoProviders = Array.Empty<object>() });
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

    [HttpGet("Clips")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult Clips() { var (count, bytes) = ClipMaker.Stored(); return Ok(new { count, megabytes = bytes / 1_000_000 }); }

    [HttpDelete("Clips")]
    [Authorize(Policy = "RequiresElevation")]
    public ActionResult ClearClips() { ClipMaker.Clear(); FrameMaker.Clear(); return NoContent(); }
}
