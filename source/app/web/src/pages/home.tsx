import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { images, type Item, type JellyfinClient } from '@dorf/core';
import { useClient } from '../lib/session';
import { useCompanion, useContinue, useViews } from '../lib/data';
import { Continue, Panels, Row, Section, Strip } from '../components/cards';
import { GenreExplorer } from '../components/genres';
import { Hero } from '../components/hero';
import { fetchAhead } from '../components/media';
import { fetchSoon } from '../lib/queue';
import { Empty, Spinner } from '../components/ui';

/** Same shuffle all day, a new one tomorrow. */
export function daily<T>(list: T[], salt = 0) { let s = Math.floor(Date.now() / 864e5) * 7919 + salt; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); return list.map(x => [r(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
const featuredOf = async (c: JellyfinClient, type?: 'Movie' | 'Series') => {
  const pick = async (t: string, n: number, salt = 0) => { const r = await c.items({ includeItemTypes: t, sortBy: 'CommunityRating,DateCreated', sortOrder: 'Descending', limit: 60, imageTypes: 'Backdrop' }); const good = r.Items.filter(i => i.BackdropImageTags?.length && i.Overview); return daily([...good.filter(i => !i.UserData?.Played && i.ImageTags?.Logo), ...good.filter(i => !i.ImageTags?.Logo)].slice(0, 40), t.length + salt).sort((a, b) => Number(!!b.ImageTags?.Logo) - Number(!!a.ImageTags?.Logo)).slice(0, n); };
  if (type) return pick(type, 5, 57); const [m, s] = await Promise.all([pick('Movie', 3), pick('Series', 2)]); return m.flatMap((x, i) => (s[i] ? [x, s[i]] : [x]));
};
export function useFeatured(type?: 'Movie' | 'Series') { const c = useClient(); return useQuery({ queryKey: ['featured', type ?? 'all'], staleTime: 30 * 60_000, queryFn: () => featuredOf(c, type) }); }
export const bestOf = (c: JellyfinClient, type: string) => c.items({ includeItemTypes: type, isPlayed: false, sortBy: 'CommunityRating', sortOrder: 'Descending', imageTypes: 'Backdrop', limit: 12 }).then(r => r.Items), newOf = (c: JellyfinClient, type: string) => c.items({ includeItemTypes: type, sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 }).then(r => r.Items);
/** Has the Movies or Shows page ready before anyone opens it. */
export function readyBrowse(c: JellyfinClient, qc: QueryClient, type: 'Movie' | 'Series') {
  qc.prefetchQuery({ queryKey: ['featured', type], staleTime: 30 * 60_000, queryFn: () => featuredOf(c, type) }).then(() => { const it = qc.getQueryData<Item[]>(['featured', type])?.[0]; if (it) { fetchSoon(images.backdrop(c, it, 160)); fetchAhead(c, it); } });
  qc.prefetchQuery({ queryKey: ['best-unseen', type], staleTime: 10 * 60_000, queryFn: () => bestOf(c, type) }); qc.prefetchQuery({ queryKey: ['row', 'b-new', type], staleTime: 10 * 60_000, queryFn: () => newOf(c, type) }); qc.prefetchQuery({ queryKey: ['genres', type], staleTime: 60 * 60_000, queryFn: () => c.genres({ includeItemTypes: type }) });
}
export const useGenres = (types: string) => { const c = useClient(); return useQuery({ queryKey: ['genres', types], staleTime: 60 * 60_000, queryFn: () => c.genres({ includeItemTypes: types }) }); };

/** Everything the home page shows, picked together so sections do not repeat each other. */
function useHome(hero: Item[] | undefined) {
  const c = useClient();
  return useQuery({ queryKey: ['home', hero?.map(i => i.Id).join()], enabled: !!hero, staleTime: 10 * 60_000, queryFn: async () => {
    const shown = new Set(hero!.map(i => i.Id)), take = (l: Item[], n: number) => { const r = l.filter(i => !shown.has(i.Id) && i.BackdropImageTags?.length).slice(0, n); r.forEach(i => shown.add(i.Id)); return r; };
    const [fresh, seen] = await Promise.all([c.items({ includeItemTypes: 'Movie,Series', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 40 }), c.items({ includeItemTypes: 'Movie,Episode', isPlayed: true, sortBy: 'DatePlayed', sortOrder: 'Descending', limit: 12 })]);
    const mix = (l: Item[]) => { const m = l.filter(i => i.Type === 'Movie'), s = l.filter(i => i.Type === 'Series'), out: Item[] = []; while (m.length || s.length) { out.push(...m.splice(0, 2), ...s.splice(0, 1)); } return out; }, last = seen.Items[0], seed = last ? { id: last.SeriesId ?? last.Id, name: last.SeriesName ?? last.Name } : null;
    if (seed) shown.add(seed.id); const like = seed ? take((await c.similar(seed.id, 24)).filter(i => !i.UserData?.Played), 3) : [], added = take(mix(fresh.Items), 16);
    return { seed: like.length === 3 ? seed : null, like, added, shown: [...shown] };
  } });
}
export function Home() {
  const plugin = useCompanion(), featured = useFeatured(), cont = useContinue(), home = useHome(featured.data).data, views = useViews().data; const c = useClient(), qc = useQueryClient(), ready = !!home;
  useEffect(() => { if (!ready) return; const t = setTimeout(() => { readyBrowse(c, qc, 'Movie'); setTimeout(() => readyBrowse(c, qc, 'Series'), 700); }, 2600); return () => clearTimeout(t); }, [ready, c, qc]);
  if (featured.isPending) return <div className="fill"><Spinner big /></div>;
  if (!featured.data?.length && !cont.data?.length && !views?.length) return <Empty title="Nothing here yet" text="Your server has no movies or shows this profile can see." />;
  return <div className="page home">{!!featured.data?.length && <Hero items={featured.data} />}
    <div className={featured.data?.length ? 'rows lifted' : 'rows'}>
      <Continue items={cont.data ?? (cont.isPending ? undefined : [])} />
      <Row title="Just added" items={home?.added} lead />
      {home?.seed && <Section title={<>Because you watched <em>{home.seed.name}</em></>}><Panels items={home.like} /></Section>}
      <TopTen popular={!!plugin?.popular} />
      <GenreExplorer types="Movie,Series" skip={home?.shown} />
    </div></div>;
}
function TopTen({ popular }: { popular: boolean }) {
  const c = useClient(), [type, setType] = useState<'Series' | 'Movie'>('Series'), q = useQuery({ queryKey: ['top', type, popular], staleTime: 10 * 60_000, queryFn: () => popular ? c.popular(type) : c.items({ includeItemTypes: type, sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 10 }).then(r => r.Items) });
  if (q.data && q.data.length < 4) return null;
  return <Section title={popular ? 'Top 10 on Dorf-Stream' : 'Top 10 by rating'} side={<div className="seg" role="tablist" aria-label="Top 10">{(['Series', 'Movie'] as const).map(t => <button key={t} role="tab" aria-selected={t === type} onClick={() => setType(t)}>{t === 'Series' ? 'Shows' : 'Movies'}</button>)}</div>}><div className="swap" key={type}><Strip id={'top' + type} items={q.data} ranked /></div></Section>;
}
