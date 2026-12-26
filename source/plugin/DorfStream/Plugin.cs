using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace DorfStream;

/// <summary>Everything the admin can change on the settings page.</summary>
public class Settings : BasePluginConfiguration
{
    /// <summary>Off means Jellyfin looks exactly as it did before the plugin.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Inside the Jellyfin phone apps too. They show the same web pages, but may play video in a player of their own.</summary>
    public bool PhoneApps { get; set; } = true;

    /// <summary>"clips" plays short pieces of the server's own files first, "trailers" plays trailers first, "none" plays nothing.</summary>
    public string PreviewSource { get; set; } = "trailers";

    public bool AllowYouTube { get; set; } = true;

    /// <summary>How many of the newest, and of the best rated, titles get a clip made ahead of time.</summary>
    public int ClipsAhead { get; set; } = 100;

    public int MaxClipStorageMb { get; set; } = 3000;

    /// <summary>The Top 10 looks this many days back.</summary>
    public int PopularDays { get; set; } = 60;

    /// <summary>Three letters, such as eng. Every account starts with it for sound and subtitles. Empty leaves accounts alone.</summary>
    public string StartLanguage { get; set; } = "eng";

    /// <summary>Accounts that have had it, so their own later choice stands.</summary>
    public string[] LanguageGiven { get; set; } = [];
}

public class Plugin : BasePlugin<Settings>, IHasWebPages
{
    public Plugin(IApplicationPaths paths, IXmlSerializer xml) : base(paths, xml)
    {
        Instance = this;
        ClipFolder = Path.Combine(paths.DataPath, "dorfstream", "clips");
    }

    public static Plugin? Instance { get; private set; }

    public string ClipFolder { get; }

    public override string Name => "Dorf-Stream";

    public override Guid Id => Guid.Parse("6f0b7c1e-3d0a-4b52-9d0e-9a4f5f6d2c11");

    public override string Description => "The Dorf-Stream interface for Jellyfin.";

    public IEnumerable<PluginPageInfo> GetPages() => [new PluginPageInfo { Name = Name, EmbeddedResourcePath = "DorfStream.settings.html" }];
}
