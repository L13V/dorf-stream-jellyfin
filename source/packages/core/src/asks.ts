// Every question the screens ask, with the name it is remembered under and how long the answer stays good. Handed to TanStack Query by the website and the TV app; nothing here depends on React.
import type { JellyfinClient } from './client';
import { bestOf, continueWatching, featured, genreArtPool, homePicks, knownItem, moodPicks, newOf, patchItem, topTen, upNext } from './library';
import { seerrState } from './seerr';
import { kindOf, type Shelf } from './shelves';
import type { Item, UserData } from './types';
const MIN = 60_000; type Kind = 'Movie' | 'Series';
export const ask = {
  /** `all`: everything fetched so far, to draw with while the details arrive. */
  item: (c: JellyfinClient, id: string | undefined, all: () => unknown[]) => ({ queryKey: ['item', id], queryFn: () => c.item(id!), placeholderData: () => knownItem(all(), id) }),
  /** What the Dorf-Stream plugin on the server offers. Null when it is not installed. */
  companion: (c: JellyfinClient) => ({ queryKey: ['companion'], queryFn: () => c.loadCompanion(), staleTime: 5 * MIN }),
  views: (c: JellyfinClient) => ({ queryKey: ['views'], queryFn: () => c.views(), staleTime: 30 * MIN }),
  /** The anime libraries, and whether there is an Anime page at all. */
  anime: (c: JellyfinClient) => ({ queryKey: ['views', 'anime'], queryFn: () => c.shelves().then(s => ({ has: s.has, ids: s.ids })), staleTime: 10 * MIN }),
  /** Whether requests can be made. A bad moment is asked about again every minute, so it never stays hidden for the whole visit. */
  seerr: (c: JellyfinClient) => ({ queryKey: ['seerr'], queryFn: () => seerrState(c), staleTime: 5 * MIN, retry: false, refetchInterval: (q: { state: { data?: unknown } }): number | false => (q.state.data === 'unreachable' || q.state.data === 'unlinked' ? MIN : false) }),
  upNext: (c: JellyfinClient, series: Item | undefined) => ({ queryKey: ['upnext', series?.Id], enabled: series?.Type === 'Series', queryFn: () => upNext(c, series!.Id) }),
  continue: (c: JellyfinClient) => ({ queryKey: ['continue'], queryFn: () => continueWatching(c) }),
  featured: (c: JellyfinClient, type?: Shelf) => ({ queryKey: ['featured', type ?? 'all'], staleTime: 30 * MIN, queryFn: () => featured(c, type) }),
  home: (c: JellyfinClient, hero: Item[] | undefined) => ({ queryKey: ['home', hero?.map(i => i.Id).join()], enabled: !!hero, staleTime: 10 * MIN, queryFn: () => homePicks(c, hero!) }),
  top: (c: JellyfinClient, type: Kind, popular: boolean) => ({ queryKey: ['top', type, popular], staleTime: 10 * MIN, queryFn: () => topTen(c, type, popular) }),
  genres: (c: JellyfinClient, types: string) => ({ queryKey: ['genres', types], staleTime: 60 * MIN, queryFn: () => c.genres(kindOf(types)) }),
  mood: (c: JellyfinClient, types: string, genre: string | undefined) => ({ queryKey: ['explore', types, genre], enabled: !!genre, staleTime: 10 * MIN, queryFn: () => moodPicks(c, types, genre!) }),
  newest: (c: JellyfinClient, type: string) => ({ queryKey: ['row', 'b-new', type], staleTime: 10 * MIN, queryFn: () => newOf(c, type) }),
  best: (c: JellyfinClient, type: string) => ({ queryKey: ['best-unseen', type], staleTime: 10 * MIN, queryFn: () => bestOf(c, type) }),
  ratings: (c: JellyfinClient, types: string) => ({ queryKey: ['filters', types], staleTime: 60 * MIN, queryFn: () => c.ratings(kindOf(types)) }),
  genreArt: (c: JellyfinClient) => ({ queryKey: ['genre-art'], staleTime: Infinity, queryFn: () => genreArtPool(c) }),
};
/** What is needed of TanStack's memory. */
interface Memory { setQueriesData(what: object, f: (d: unknown) => unknown): unknown; invalidateQueries(what: { queryKey: string[] }): unknown }
/** My List, watched, and Continue watching: shown at once everywhere, and undone if the server refuses. */
export function itemActions(c: JellyfinClient, m: Memory, say: (text: string) => void) {
  const all = (id: string, f: (u: UserData) => UserData) => { m.setQueriesData({}, d => patchItem(d, id, f)); }, later = (...keys: string[]) => keys.forEach(k => { void m.invalidateQueries({ queryKey: [k] }); }), sorry = () => say('That did not save. Try again.');
  return {
    favorite: { mutationFn: (i: Item) => c.setFavorite(i.Id, !i.UserData?.IsFavorite), onMutate: (i: Item) => all(i.Id, u => ({ ...u, IsFavorite: !i.UserData?.IsFavorite })), onSuccess: (_r: unknown, i: Item) => { say(i.UserData?.IsFavorite ? 'Removed from My List' : 'Added to My List'); later('grid', 'item'); }, onError: (_e: unknown, i: Item) => { all(i.Id, u => ({ ...u, IsFavorite: !!i.UserData?.IsFavorite })); sorry(); } },
    played: { mutationFn: (i: Item) => c.setPlayed(i.Id, !i.UserData?.Played), onMutate: (i: Item) => all(i.Id, u => ({ ...u, Played: !i.UserData?.Played, PlaybackPositionTicks: 0, PlayedPercentage: 0 })), onSuccess: (_r: unknown, i: Item) => { say(i.UserData?.Played ? 'Marked as unwatched' : 'Marked as watched'); later('continue', 'upnext', 'episodes', 'item', 'seasons'); }, onError: () => { later('item', 'episodes'); sorry(); } },
    forget: { mutationFn: (i: Item) => c.clearProgress(i.Id), onSuccess: () => { later('continue', 'item', 'upnext'); say('Removed from Continue watching'); }, onError: sorry },
  };
}
