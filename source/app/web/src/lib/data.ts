import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Item, Page, UserData } from '@dorf/core';
import { seerrState } from '@dorf/core';
import { useClient, useSession } from './session';
import { toast } from '../components/ui';

/** Anything already on screen is enough to draw a title page while the full details arrive. */
function known(qc: QueryClient, id: string | undefined): Item | undefined { if (!id) return; for (const [, d] of qc.getQueriesData({})) { const l = Array.isArray(d) ? d : d && typeof d === 'object' ? ('Items' in d ? (d as Page).Items : 'pages' in d ? (d as { pages: Page[] }).pages.flatMap(p => p?.Items ?? []) : 'added' in d ? [...(d as unknown as { added: Item[] }).added, ...(d as unknown as { like: Item[] }).like] : []) : [], hit = (l as Item[]).find(i => i && typeof i === 'object' && i.Id === id && i.BackdropImageTags); if (hit) return hit; } }
export function useItem(id: string | undefined, on = true) { const c = useClient(), qc = useQueryClient(); return useQuery({ queryKey: ['item', id], queryFn: () => c.item(id!), enabled: !!id && on, placeholderData: () => known(qc, id) }); }
/** What the plugin on the server offers. Null in the preview, where there is none. */
export function useCompanion() { const c = useClient(); return useQuery({ queryKey: ['companion'], queryFn: () => c.loadCompanion(), staleTime: 5 * 60_000 }).data ?? null; }
export function useViews() { const c = useClient(); return useQuery({ queryKey: ['views'], queryFn: () => c.views(), staleTime: 30 * 60_000 }); }
/** Whether requests can be made. A bad moment is asked about again every minute, so it never stays hidden for the whole visit. */
export function useSeerr() { const c = useClient(); return useQuery({ queryKey: ['seerr'], queryFn: () => seerrState(c), staleTime: 5 * 60_000, retry: false, refetchInterval: q => (q.state.data === 'unreachable' || q.state.data === 'unlinked' ? 60_000 : false) }).data ?? 'off'; }
/** The episode a series would play next: the one in progress, the next one, or the first. */
export function useUpNext(series: Item | undefined) {
  const c = useClient();
  return useQuery({ queryKey: ['upnext', series?.Id], enabled: series?.Type === 'Series', queryFn: async () => {
    const live = (await c.resume(50)).find(i => i.SeriesId === series!.Id); if (live) return live;
    return (await c.nextUp(1, series!.Id))[0] ?? (await c.episodes(series!.Id, { limit: 1 }))[0] ?? null;
  } });
}
/** Continue Watching: things in progress first, then the next episode of shows being followed. */
export function useContinue() {
  const c = useClient();
  return useQuery({ queryKey: ['continue'], queryFn: async () => {
    const [a, b] = await Promise.all([c.resume(24), c.nextUp(16)]), seen = new Set<string>();
    return [...a, ...b].filter(i => { const k = i.SeriesId ?? i.Id; return !seen.has(k) && !!seen.add(k); });
  } });
}
function patch(x: unknown, id: string, f: (u: UserData) => UserData): unknown {
  const one = (i: Item): Item => i?.Id === id && i.UserData ? { ...i, UserData: f(i.UserData) } : i;
  if (Array.isArray(x)) return x.map(i => (i && typeof i === 'object' && 'Id' in i ? one(i) : i));
  if (x && typeof x === 'object') { if ('pages' in x) return { ...x, pages: (x as { pages: unknown[] }).pages.map(p => patch(p, id, f)) }; if ('Items' in x) return { ...x, Items: (x as Page).Items.map(one) }; if ('Id' in x) return one(x as Item); }
  return x;
}
/** Add to My List / mark watched, shown at once and undone if the server refuses. */
export function useItemActions() {
  const { client: c } = useSession(), qc = useQueryClient();
  const all = (id: string, f: (u: UserData) => UserData) => qc.setQueriesData({}, (d: unknown) => patch(d, id, f));
  const later = (...keys: string[]) => keys.forEach(k => qc.invalidateQueries({ queryKey: [k] }));
  const fav = useMutation({ mutationFn: (i: Item) => c.setFavorite(i.Id, !i.UserData?.IsFavorite), onMutate: i => all(i.Id, u => ({ ...u, IsFavorite: !i.UserData?.IsFavorite })),
    onSuccess: (_r, i) => { toast(i.UserData?.IsFavorite ? 'Removed from My List' : 'Added to My List'); later('mylist'); }, onError: (_e, i) => { all(i.Id, u => ({ ...u, IsFavorite: !!i.UserData?.IsFavorite })); toast('That did not save. Try again.'); } });
  const played = useMutation({ mutationFn: (i: Item) => c.setPlayed(i.Id, !i.UserData?.Played), onMutate: i => all(i.Id, u => ({ ...u, Played: !i.UserData?.Played, PlaybackPositionTicks: 0, PlayedPercentage: 0 })),
    onSuccess: (_r, i) => { toast(i.UserData?.Played ? 'Marked as unwatched' : 'Marked as watched'); later('continue', 'upnext', 'episodes', 'item', 'seasons'); }, onError: () => { later('item', 'episodes'); toast('That did not save. Try again.'); } });
  const forget = useMutation({ mutationFn: (i: Item) => c.clearProgress(i.Id), onSuccess: () => { later('continue', 'item', 'upnext'); toast('Removed from Continue Watching'); } });
  return { toggleFavorite: (i: Item) => fav.mutate(i), togglePlayed: (i: Item) => played.mutate(i), forget: (i: Item) => forget.mutate(i) };
}
export const titleHref = (i: Item) => i.Type === 'Episode' || i.Type === 'Season' ? `/title/${i.SeriesId}${i.ParentIndexNumber !== undefined && i.Type === 'Episode' ? `?season=${i.ParentIndexNumber}` : i.IndexNumber !== undefined ? `?season=${i.IndexNumber}` : ''}` : i.Type === 'Person' ? `/person/${i.Id}` : i.Type === 'BoxSet' || i.Type === 'Playlist' ? `/collection/${i.Id}` : i.IsFolder && i.Type !== 'Series' ? `/library/${i.Id}` : `/title/${i.Id}`;
