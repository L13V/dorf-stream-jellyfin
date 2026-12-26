using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Threading.Channels;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.MediaEncoding;
using MediaBrowser.Controller.Session;
using MediaBrowser.Model.Entities;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DorfStream;

/// <summary>
/// Cuts short previews out of the server's own films. One at a time, on two threads, at low priority,
/// and never while someone is watching.
/// </summary>
public class ClipMaker(ILibraryManager library, IMediaEncoder encoder, ISessionManager sessions, ILogger<ClipMaker> log) : BackgroundService
{
    private const int Pieces = 4, Seconds = 6;
    private readonly Channel<Guid> _asked = Channel.CreateBounded<Guid>(new BoundedChannelOptions(60) { FullMode = BoundedChannelFullMode.DropWrite });
    private readonly ConcurrentDictionary<Guid, DateTime> _failed = new();
    private readonly ConcurrentDictionary<Guid, byte> _waiting = new();
    private readonly SemaphoreSlim _one = new(1, 1);

    private static string Folder => Plugin.Instance!.ClipFolder;

    public static string PathFor(Guid id) => Path.Combine(Folder, id.ToString("N") + ".mp4");

    public static string? Find(Guid id) { var p = PathFor(id); return File.Exists(p) ? p : null; }

    /// <summary>Notes that someone wanted this preview, so it is there next time.</summary>
    public void Ask(Guid id) { if (_waiting.Count < 60 && _waiting.TryAdd(id, 0)) _asked.Writer.TryWrite(id); }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        await foreach (var id in _asked.Reader.ReadAllAsync(stop).ConfigureAwait(false))
        {
            try { if (library.GetItemById(id) is { } item) await Make(item, stop).ConfigureAwait(false); }
            catch (OperationCanceledException) { throw; }
            catch (Exception e) { log.LogWarning(e, "Preview for {Id} failed", id); }
            finally { _waiting.TryRemove(id, out _); }
        }
    }

    public static (int Count, long Bytes) Stored()
    {
        if (!Directory.Exists(Folder)) return (0, 0);
        var f = new DirectoryInfo(Folder).GetFiles("*.mp4");
        return (f.Length, f.Sum(x => x.Length));
    }

    public static void Clear() { if (Directory.Exists(Folder)) foreach (var f in Directory.GetFiles(Folder, "*.mp4")) File.Delete(f); }

    private bool Busy => sessions.Sessions.Any(s => s.NowPlayingItem is not null && s.PlayState is { IsPaused: false });

    private Video? FileFor(BaseItem item) => item switch
    {
        Series s => library.GetItemList(new InternalItemsQuery { AncestorIds = [s.Id], IncludeItemTypes = [BaseItemKind.Episode], IsVirtualItem = false, OrderBy = [(ItemSortBy.ParentIndexNumber, SortOrder.Ascending), (ItemSortBy.IndexNumber, SortOrder.Ascending)], Limit = 12 }).OfType<Episode>().FirstOrDefault(e => (e.ParentIndexNumber ?? 0) > 0),
        Video v => v,
        _ => null,
    };

    /// <summary>Returns true when a new clip was made.</summary>
    public async Task<bool> Make(BaseItem item, CancellationToken stop)
    {
        if (Find(item.Id) is not null || (_failed.TryGetValue(item.Id, out var when) && DateTime.UtcNow - when < TimeSpan.FromDays(3))) return false;
        if (Stored().Bytes > Plugin.Instance!.Configuration.MaxClipStorageMb * 1_000_000L) return false;
        if (FileFor(item) is not { IsFileProtocol: true } video || !File.Exists(video.Path) || (video.RunTimeTicks ?? 0) < TimeSpan.FromMinutes(4).Ticks) return false;
        await _one.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            if (Find(item.Id) is not null) return false;
            Directory.CreateDirectory(Folder);
            var tmp = Path.Combine(Folder, item.Id.ToString("N") + ".part");
            bool? ok;
            do
            {
                while (Busy) await Task.Delay(TimeSpan.FromSeconds(30), stop).ConfigureAwait(false);
                ok = await Run(Arguments(video, tmp), stop).ConfigureAwait(false);
            }
            while (ok is null); // stopped because someone pressed Play: start over once they are done
            if (ok == true && new FileInfo(tmp) is { Exists: true, Length: > 20_000 }) { File.Move(tmp, PathFor(item.Id), true); return true; }
            if (File.Exists(tmp)) File.Delete(tmp);
            _failed[item.Id] = DateTime.UtcNow;
            return false;
        }
        finally { _one.Release(); }
    }

    private static List<string> Arguments(Video video, string to)
    {
        // Early to middle of the film only, so nothing gives the ending away.
        var length = TimeSpan.FromTicks(video.RunTimeTicks!.Value).TotalSeconds;
        var streams = video.GetMediaStreams();
        var hdr = streams.FirstOrDefault(s => s.Type == MediaStreamType.Video)?.VideoRange == VideoRange.HDR;
        var sound = streams.Any(s => s.Type == MediaStreamType.Audio);
        var look = "scale=1280:720:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1280:720,setsar=1,fps=24" + (hdr ? ",tonemapx=tonemap=bt2390:desat=0:peak=100:t=bt709:m=bt709:p=bt709:format=yuv420p" : ",format=yuv420p");
        var a = new List<string> { "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-filter_complex_threads", "2" };
        for (var i = 0; i < Pieces; i++) a.AddRange(["-ss", (length * (0.12 + (i * 0.13))).ToString("0.##", CultureInfo.InvariantCulture), "-t", Seconds.ToString(CultureInfo.InvariantCulture), "-threads", "2", "-i", video.Path]);
        var f = string.Concat(Enumerable.Range(0, Pieces).Select(i => $"[{i}:v:0]{look}[v{i}];" + (sound ? $"[{i}:a:0]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.25,afade=t=out:st={Seconds - 0.4}:d=0.4[a{i}];" : string.Empty)));
        f += string.Concat(Enumerable.Range(0, Pieces).Select(i => $"[v{i}]" + (sound ? $"[a{i}]" : string.Empty))) + $"concat=n={Pieces}:v=1:a={(sound ? 1 : 0)}[v]{(sound ? "[a]" : string.Empty)}";
        a.AddRange(["-filter_complex", f, "-map", "[v]"]);
        if (sound) a.AddRange(["-map", "[a]", "-c:a", "aac", "-b:a", "96k"]);
        a.AddRange(["-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-maxrate", "2200k", "-bufsize", "4400k", "-pix_fmt", "yuv420p", "-threads", "2", "-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart", "-f", "mp4", to]);
        return a;
    }

    /// <summary>True when it worked, false when it failed, null when it gave way to someone watching.</summary>
    private async Task<bool?> Run(List<string> args, CancellationToken stop)
    {
        using var p = new Process { StartInfo = new ProcessStartInfo(encoder.EncoderPath) { RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true } };
        args.ForEach(p.StartInfo.ArgumentList.Add);
        p.Start();
        try { p.PriorityClass = ProcessPriorityClass.Idle; } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or PlatformNotSupportedException) { /* finished already, or not allowed */ }
        var errors = p.StandardError.ReadToEndAsync(CancellationToken.None);
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(stop);
        limit.CancelAfter(TimeSpan.FromMinutes(6));
        try
        {
            var done = p.WaitForExitAsync(limit.Token);
            while (await Task.WhenAny(done, Task.Delay(500, CancellationToken.None)).ConfigureAwait(false) != done)
            {
                if (!Busy) continue;
                p.Kill(true);
                await done.ConfigureAwait(false);
                return null;
            }

            await done.ConfigureAwait(false);
        }
        catch (OperationCanceledException) { p.Kill(true); stop.ThrowIfCancellationRequested(); return false; }
        if (p.ExitCode != 0) { var text = await errors.ConfigureAwait(false); log.LogWarning("Preview not made: {Error}", text.Length > 400 ? text[..400] : text); }
        return p.ExitCode == 0;
    }
}
