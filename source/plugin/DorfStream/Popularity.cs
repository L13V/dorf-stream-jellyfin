using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.TV;
using MediaBrowser.Controller.Library;

namespace DorfStream;

/// <summary>What people on this server watch most. Only totals leave this class, never who watched what.</summary>
public class Popularity(IUserManager users, ILibraryManager library, IUserDataManager data)
{
    private readonly object _lock = new();
    private (DateTime At, int Days, Dictionary<Guid, double> Movies, Dictionary<Guid, double> Shows)? _last;

    public IReadOnlyList<Guid> Best(BaseItemKind kind)
    {
        lock (_lock)
        {
            var days = Math.Clamp(Plugin.Instance!.Configuration.PopularDays, 1, 3650);
            if (_last is not { } l || l.Days != days || DateTime.UtcNow - l.At > TimeSpan.FromMinutes(30)) _last = l = Count(days);
            return (kind == BaseItemKind.Movie ? l.Movies : l.Shows).OrderByDescending(x => x.Value).Select(x => x.Key).Take(60).ToList();
        }
    }

    /// <summary>Jellyfin renamed this between 10.11 releases (a Users property, later a GetUsers method), so it is looked up by name.</summary>
    private IEnumerable<User> Everyone()
    {
        var type = typeof(IUserManager);
        var list = type.GetMethod("GetUsers", Type.EmptyTypes)?.Invoke(users, null) ?? type.GetProperty("Users")?.GetValue(users);
        return (list as IEnumerable<User>)?.ToList() ?? [];
    }

    private (DateTime At, int Days, Dictionary<Guid, double> Movies, Dictionary<Guid, double> Shows) Count(int days)
    {
        var since = DateTime.UtcNow.AddDays(-days);
        Dictionary<Guid, double> movies = [], shows = [];
        foreach (var user in Everyone())
        {
            HashSet<Guid> mine = [];
            foreach (var item in library.GetItemList(new InternalItemsQuery(user) { IncludeItemTypes = [BaseItemKind.Movie, BaseItemKind.Episode], IsPlayed = true, Recursive = true, OrderBy = [(ItemSortBy.DatePlayed, SortOrder.Descending)], Limit = 400 }))
            {
                if (data.GetUserData(user, item)?.LastPlayedDate is not { } played || played < since) continue;
                var (box, id) = item is Episode e ? (shows, e.SeriesId) : (movies, item.Id);
                // Each person counts once in full; more episodes add only a little, so one marathon does not decide the list.
                box[id] = box.GetValueOrDefault(id) + (mine.Add(id) ? 1 : 0.03);
            }
        }

        return (DateTime.UtcNow, days, movies, shows);
    }
}
