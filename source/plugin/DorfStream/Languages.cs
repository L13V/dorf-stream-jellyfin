using Jellyfin.Data;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Events;
using MediaBrowser.Controller.Events.Authentication;
using MediaBrowser.Controller.Library;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DorfStream;

/// <summary>
/// Gives every account a starting language for sound and subtitles, and lets it come before a file's own default tracks.
/// Each account gets it once: what somebody chooses afterwards is never touched again.
/// </summary>
public class Languages(IUserManager users, ILogger<Languages> log) : BackgroundService
{
    private readonly SemaphoreSlim _one = new(1, 1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Existing accounts, once the server has settled.
        await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken).ConfigureAwait(false);
        foreach (var id in users.GetUsersIds().ToArray()) await Give(id).ConfigureAwait(false);
    }

    public async Task Give(Guid id)
    {
        await _one.WaitAsync().ConfigureAwait(false);
        try
        {
            var plugin = Plugin.Instance!;
            var s = plugin.Configuration;
            var key = id.ToString("N");
            var language = (s.StartLanguage ?? string.Empty).Trim().ToLowerInvariant();
            if (!s.Enabled || language.Length != 3 || s.LanguageGiven.Contains(key) || users.GetUserById(id) is not { } user) return;
            var c = users.GetUserDto(user).Configuration;
            if (string.IsNullOrEmpty(c.AudioLanguagePreference)) c.AudioLanguagePreference = language;
            if (string.IsNullOrEmpty(c.SubtitleLanguagePreference)) c.SubtitleLanguagePreference = language;
            c.PlayDefaultAudioTrack = false;
            // "Default" follows the marks in the file. "Smart" follows the language: none when the sound is already understood, otherwise in the chosen language.
            if (c.SubtitleMode == SubtitlePlaybackMode.Default) c.SubtitleMode = SubtitlePlaybackMode.Smart;
            await users.UpdateConfigurationAsync(id, c).ConfigureAwait(false);
            s.LanguageGiven = [.. s.LanguageGiven, key];
            plugin.SaveConfiguration();
            log.LogInformation("Dorf-Stream set the starting language of {Name} to {Language}", user.Username, language);
        }
        catch (Exception e)
        {
            log.LogWarning(e, "Dorf-Stream could not set a starting language");
        }
        finally
        {
            _one.Release();
        }
    }
}

/// <summary>New accounts, including those a sign-in service creates: when they first sign in, after everything else is done with them.</summary>
public class FirstSignIn(Languages languages) : IEventConsumer<AuthenticationResultEventArgs>
{
    public Task OnEvent(AuthenticationResultEventArgs eventArgs)
    {
        if (eventArgs.User is { } user && Plugin.Instance?.Configuration.LanguageGiven.Contains(user.Id.ToString("N")) == false)
            _ = Task.Run(async () => { await Task.Delay(1500).ConfigureAwait(false); await languages.Give(user.Id).ConfigureAwait(false); });
        return Task.CompletedTask;
    }
}
