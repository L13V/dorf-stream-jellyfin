// The shared questions (app/packages/core/src/asks.ts) as React hooks.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ask, itemActions, type Item, type Shelf } from '@dorf/core';
import { useClient } from './session';
import { toast } from '../components/ui';
export function useItem(id: string | undefined, on = true) { const c = useClient(), qc = useQueryClient(); return useQuery({ ...ask.item(c, id, () => qc.getQueriesData({}).map(x => x[1])), enabled: !!id && on }); }
export const useCompanion = () => useQuery(ask.companion(useClient())).data ?? null;
export const useViews = () => useQuery(ask.views(useClient()));
/** Whether there is an Anime page, and its libraries. */
export const useAnime = () => useQuery(ask.anime(useClient())).data;
export const useSeerr = () => useQuery(ask.seerr(useClient())).data ?? 'off';
export const useUpNext = (series: Item | undefined) => useQuery(ask.upNext(useClient(), series));
export const useContinue = () => useQuery(ask.continue(useClient()));
export const useFeatured = (type?: Shelf) => useQuery(ask.featured(useClient(), type));
export const useHome = (hero: Item[] | undefined) => useQuery(ask.home(useClient(), hero));
export const useGenres = (types: string) => useQuery(ask.genres(useClient(), types));
export function useItemActions() { const c = useClient(), qc = useQueryClient(), a = itemActions(c, qc, toast), fav = useMutation(a.favorite), played = useMutation(a.played), forget = useMutation(a.forget); return { toggleFavorite: (i: Item) => fav.mutate(i), togglePlayed: (i: Item) => played.mutate(i), forget: (i: Item) => forget.mutate(i) }; }
export const titleHref = (i: Item) => i.Type === 'Episode' || i.Type === 'Season' ? `/title/${i.SeriesId}${i.ParentIndexNumber !== undefined && i.Type === 'Episode' ? `?season=${i.ParentIndexNumber}` : i.IndexNumber !== undefined ? `?season=${i.IndexNumber}` : ''}` : i.Type === 'Person' ? `/person/${i.Id}` : i.Type === 'BoxSet' || i.Type === 'Playlist' ? `/collection/${i.Id}` : i.IsFolder && i.Type !== 'Series' ? `/library/${i.Id}` : `/title/${i.Id}`;
