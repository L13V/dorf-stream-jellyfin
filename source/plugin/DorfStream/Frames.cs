using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.MediaEncoding;
using MediaBrowser.Model.Entities;
using Microsoft.Extensions.Logging;

namespace DorfStream;

/// <summary>Takes one small picture from a film at a chapter's start, the first time someone opens the chapter list, and keeps it.</summary>
public class FrameMaker(IMediaEncoder encoder, ILogger<FrameMaker> log)
{
    private const int MostPerTitle = 150;
    private readonly SemaphoreSlim _two = new(2, 2);
    private readonly ConcurrentDictionary<string, byte> _failed = new();

    public static string Folder => Path.Combine(Path.GetDirectoryName(Plugin.Instance!.ClipFolder)!, "chapters");

    public static void Clear() { if (Directory.Exists(Folder)) foreach (var f in Directory.GetFiles(Folder, "*.jpg", SearchOption.AllDirectories)) File.Delete(f); }

    public async Task<string?> Get(Video video, int second, CancellationToken stop)
    {
        var length = TimeSpan.FromTicks(video.RunTimeTicks ?? 0).TotalSeconds;
        if (second < 0 || second >= length || !video.IsFileProtocol) return null;
        var folder = Path.Combine(Folder, video.Id.ToString("N"));
        var file = Path.Combine(folder, second.ToString(CultureInfo.InvariantCulture) + ".jpg");
        if (File.Exists(file)) return file;
        if (_failed.ContainsKey(file) || !File.Exists(video.Path)) return null;
        await _two.WaitAsync(stop).ConfigureAwait(false);
        try
        {
            if (File.Exists(file)) return file;
            Directory.CreateDirectory(folder);
            if (Directory.GetFiles(folder).Length >= MostPerTitle) return null;
            var hdr = video.GetMediaStreams().FirstOrDefault(s => s.Type == MediaStreamType.Video)?.VideoRange.ToString() == "HDR";
            var look = "scale=480:-2" + (hdr ? ",tonemapx=tonemap=bt2390:desat=0:peak=100:t=bt709:m=bt709:p=bt709:format=yuv420p" : ",format=yuvj420p");
            var part = file + ".part";
            using var p = new Process { StartInfo = new ProcessStartInfo(encoder.EncoderPath) { UseShellExecute = false, CreateNoWindow = true } };
            foreach (var a in new[] { "-hide_banner", "-loglevel", "quiet", "-nostdin", "-y", "-threads", "2", "-noaccurate_seek", "-ss", second.ToString(CultureInfo.InvariantCulture), "-i", video.Path, "-map", "0:v:0", "-frames:v", "1", "-an", "-sn", "-vf", look, "-q:v", "4", "-f", "mjpeg", part }) p.StartInfo.ArgumentList.Add(a);
            p.Start();
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            try { await p.WaitForExitAsync(limit.Token).ConfigureAwait(false); }
            catch (OperationCanceledException) { p.Kill(true); }
            if (p.HasExited && p.ExitCode == 0 && new FileInfo(part) is { Exists: true, Length: > 500 }) { File.Move(part, file, true); return file; }
            if (File.Exists(part)) File.Delete(part);
            _failed[file] = 0;
            log.LogDebug("No chapter picture for {Name} at {Second}", video.Name, second);
            return null;
        }
        finally { _two.Release(); }
    }
}
