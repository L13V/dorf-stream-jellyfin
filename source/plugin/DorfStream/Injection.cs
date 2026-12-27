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
        services.AddSingleton<Report>();
        services.AddSingleton<Health>();
        services.AddHostedService(p => p.GetRequiredService<Health>());
        services.AddHostedService(p => p.GetRequiredService<ClipMaker>());
        services.AddSingleton<Languages>();
        services.AddHostedService(p => p.GetRequiredService<Languages>());
        services.AddScoped<MediaBrowser.Controller.Events.IEventConsumer<MediaBrowser.Controller.Events.Authentication.AuthenticationResultEventArgs>, FirstSignIn>();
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

    // The very first screen: our own colours and name instead of Jellyfin's logo. It never outstays 15 seconds, and is not shown where our interface stays away.
    private const string Boot = """
        <meta name="color-scheme" content="dark"><style>html.dorf-boot,html.dorf-boot body{background:#0f0e18!important}html.dorf-boot body>:not(#dorf-root):not(#dorf-boot){visibility:hidden!important}#dorf-boot{position:fixed;inset:0;z-index:2000;display:grid;place-items:center;background:#0f0e18}html:not(.dorf-boot) #dorf-boot{display:none}#dorf-boot img{width:min(300px,56vw);opacity:0;animation:dorf-in .5s .25s ease forwards}#dorf-boot i{position:absolute;top:calc(50% + 54px);width:min(200px,40vw);height:3px;border-radius:3px;background:linear-gradient(90deg,transparent,#8b7cf6,transparent) no-repeat 0/45% #ffffff1f;opacity:0;animation:dorf-in .5s .9s ease forwards,dorf-go 1.3s linear infinite}@keyframes dorf-in{to{opacity:1}}@keyframes dorf-go{from{background-position:-90% 0}to{background-position:190% 0}}</style><script>window.__dorf={apps:__APPS__};(function(h,u){try{if(sessionStorage.getItem('dorf.classic')==='chosen'||(window.NativeShell&&!window.__dorf.apps&&/Android|iPhone|iPad|Mobile|JellyfinMediaPlayer|QtWebEngine/i.test(u))||/^#\/(mypreferences|wizard|configurationpage(?!\?name=Dorf-Stream)|metadata)/.test(location.hash))return}catch(e){}h.classList.add('dorf-boot');setTimeout(function(){h.classList.remove('dorf-boot')},15000);document.addEventListener('DOMContentLoaded',function(){});new MutationObserver(function(m,o){if(!document.body)return;o.disconnect();if(!h.classList.contains('dorf-boot'))return;var d=document.createElement('div');d.id='dorf-boot';d.innerHTML='<img alt="Dorf-Stream" src="../DorfStream/web/wordmark.png"><i></i>';document.body.appendChild(d)}).observe(h,{childList:true,subtree:true})})(document.documentElement,navigator.userAgent)</script>
        """;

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
                var tag = Boot.Replace("__APPS__", s.PhoneApps ? "true" : "false", StringComparison.Ordinal) + $"<script defer fetchpriority=\"high\" src=\"../DorfStream/web/dorf.js?v={WebFiles.Stamp}\" onerror=\"document.documentElement.classList.remove('dorf-boot')\"></script>";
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
