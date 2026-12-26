using System.Text;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DorfStream;

public class Registrator : IPluginServiceRegistrator
{
    public void RegisterServices(IServiceCollection services, IServerApplicationHost host)
    {
        services.AddTransient<IStartupFilter, PageFilter>();
        services.AddSingleton<ClipMaker>();
        services.AddSingleton<FrameMaker>();
        services.AddSingleton<Popularity>();
        services.AddHostedService(p => p.GetRequiredService<ClipMaker>());
    }
}

/// <summary>
/// Adds one script line to Jellyfin's page on its way out. No file on the server is changed,
/// so switching the plugin off or removing it leaves nothing behind.
/// </summary>
public class PageFilter(ILogger<PageFilter> log) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use(Handle);
        next(app);
    };

    private static bool IsPage(HttpRequest r) => HttpMethods.IsGet(r.Method) && r.Path.Value is { } p && (p.EndsWith("/web/", StringComparison.OrdinalIgnoreCase) || p.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase));

    private async Task Handle(HttpContext ctx, RequestDelegate next)
    {
        var s = Plugin.Instance?.Configuration;
        if (s is not { Enabled: true } || !IsPage(ctx.Request)) { await next(ctx).ConfigureAwait(false); return; }

        // Ask for the whole page as plain text: not compressed, and not "unchanged since last time".
        foreach (var h in new[] { "Accept-Encoding", "If-None-Match", "If-Modified-Since", "Range" }) ctx.Request.Headers.Remove(h);
        var real = ctx.Response.Body;
        using var copy = new MemoryStream();
        ctx.Response.Body = copy;
        try { await next(ctx).ConfigureAwait(false); }
        finally { ctx.Response.Body = real; }

        var bytes = copy.ToArray();
        if (ctx.Response.StatusCode == 200 && (ctx.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) ?? false) && ctx.Response.Headers.ContentEncoding.Count == 0)
        {
            var html = Encoding.UTF8.GetString(bytes);
            var at = html.IndexOf("<head", StringComparison.OrdinalIgnoreCase);
            at = at < 0 ? -1 : html.IndexOf('>', at) + 1;
            if (at > 0)
            {
                var tag = $"<script>window.__dorf={{apps:{(s.InApps ? "true" : "false")}}}</script><script defer src=\"../DorfStream/web/dorf.js?v={WebFiles.Stamp}\"></script>";
                bytes = Encoding.UTF8.GetBytes(html.Insert(at, tag));
                ctx.Response.Headers.Remove("ETag");
                ctx.Response.Headers.Remove("Last-Modified");
                ctx.Response.Headers.CacheControl = "no-cache";
            }
            else { log.LogWarning("Dorf-Stream could not find where to add itself; Jellyfin's page is shown unchanged"); }
        }

        if (!ctx.Response.HasStarted && ctx.Response.StatusCode is not (204 or 304)) ctx.Response.ContentLength = bytes.Length;
        if (bytes.Length > 0) await real.WriteAsync(bytes, ctx.RequestAborted).ConfigureAwait(false);
    }
}
