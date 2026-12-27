using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Hosting;

namespace DorfStream;

/// <summary>
/// How busy the machine is, for the administrator's dashboard. One measurement every ten seconds, the last hour is kept
/// in memory only and is gone after a restart. Totals of the machine; nothing about people or what they watch.
/// </summary>
public sealed class Health : IHostedService, IDisposable
{
    private const int Keep = 360;
    private readonly Queue<object> _points = new();
    private readonly Lock _lock = new();
    private readonly DateTime _since = DateTime.UtcNow; // Jellyfin restarts inside the same process, so the age of the process says nothing
    private Timer? _timer;
    private (double Busy, double All)? _cpu;
    private (long In, long Out, long At)? _net;
    private (TimeSpan Used, long At)? _own;

    public Task StartAsync(CancellationToken cancel) { _timer = new Timer(_ => Measure(), null, TimeSpan.Zero, TimeSpan.FromSeconds(10)); return Task.CompletedTask; }

    public Task StopAsync(CancellationToken cancel) { _timer?.Change(Timeout.Infinite, 0); return Task.CompletedTask; }

    public void Dispose() => _timer?.Dispose();

    public object Now()
    {
        using var me = Process.GetCurrentProcess();
        var (total, _) = Memory();
        lock (_lock) return new { started = _since, cores = Environment.ProcessorCount, memory = total, jellyfin = me.WorkingSet64, system = RuntimeInformation.OSDescription, every = 10, points = _points.ToArray() };
    }

    private void Measure()
    {
        try
        {
            var at = Stopwatch.GetTimestamp();
            double? cpu = null;
            if (Times() is { } t)
            {
                if (_cpu is { } was && t.All > was.All) cpu = Math.Clamp((t.Busy - was.Busy) / (t.All - was.All) * 100, 0, 100);
                _cpu = t;
            }
            else
            {
                // No way to ask this system: Jellyfin's own share instead.
                using var me = Process.GetCurrentProcess();
                if (_own is { } o) cpu = Math.Clamp((me.TotalProcessorTime - o.Used) / Stopwatch.GetElapsedTime(o.At, at) / Environment.ProcessorCount * 100, 0, 100);
                _own = (me.TotalProcessorTime, at);
            }

            var (total, used) = Memory();
            double? down = null, up = null;
            var (i, u) = Traffic();
            if (_net is { } n && i >= n.In && u >= n.Out) { var s = Stopwatch.GetElapsedTime(n.At, at).TotalSeconds; down = (i - n.In) * 8 / s; up = (u - n.Out) * 8 / s; }
            _net = (i, u, at);
            if (cpu is null) return; // the first measurement has nothing to compare with
            lock (_lock) { _points.Enqueue(new { at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), cpu = Math.Round(cpu.Value, 1), memory = total > 0 ? Math.Round(used * 100.0 / total, 1) : 0, down = Math.Round(down ?? 0), up = Math.Round(up ?? 0) }); while (_points.Count > Keep) _points.Dequeue(); }
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or NetworkInformationException or PlatformNotSupportedException or UnauthorizedAccessException) { /* the next one may work */ }
    }

    private static (double Busy, double All)? Times()
    {
        if (OperatingSystem.IsLinux())
        {
            var f = File.ReadLines("/proc/stat").First().Split(' ', StringSplitOptions.RemoveEmptyEntries).Skip(1).Take(8).Select(double.Parse).ToArray();
            var all = f.Sum();
            return (all - f[3] - f[4], all);
        }

        if (OperatingSystem.IsWindows() && GetSystemTimes(out var idle, out var kernel, out var user)) return (kernel + user - idle, kernel + user);
        return null;
    }

    private static (long Total, long Used) Memory()
    {
        if (OperatingSystem.IsLinux())
        {
            long total = 0, free = 0;
            foreach (var l in File.ReadLines("/proc/meminfo"))
            {
                if (l.StartsWith("MemTotal:", StringComparison.Ordinal)) total = Kb(l);
                else if (l.StartsWith("MemAvailable:", StringComparison.Ordinal)) { free = Kb(l); break; }
            }

            return (total, total - free);
            static long Kb(string l) => long.Parse(l.Split(' ', StringSplitOptions.RemoveEmptyEntries)[1], System.Globalization.CultureInfo.InvariantCulture) * 1024;
        }

        if (OperatingSystem.IsWindows())
        {
            var m = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
            if (GlobalMemoryStatusEx(ref m)) return ((long)m.Total, (long)(m.Total - m.Available));
        }

        var g = GC.GetGCMemoryInfo();
        return (g.TotalAvailableMemoryBytes, g.MemoryLoadBytes);
    }

    /// <summary>Only the ways out of the machine, so that the bridges and virtual cards of Docker are not counted twice.</summary>
    private static (long In, long Out) Traffic()
    {
        var all = NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType is not (NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)).ToList();
        var real = all.Where(n => n.GetIPProperties().GatewayAddresses.Count > 0).ToList();
        long i = 0, o = 0;
        foreach (var n in real.Count > 0 ? real : all) { var s = n.GetIPStatistics(); i += s.BytesReceived; o += s.BytesSent; }
        return (i, o);
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length;
        public uint Load;
        public ulong Total;
        public ulong Available;
        public ulong TotalPage;
        public ulong AvailablePage;
        public ulong TotalVirtual;
        public ulong AvailableVirtual;
        public ulong AvailableExtended;
    }
}
