import { useEffect, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useClient } from '../lib/session';
import { useItem } from '../lib/data';
import { pageScroll } from '../lib/host';
import { Grid, LazyRow, Panels, Section } from '../components/cards';
import { GenreExplorer } from '../components/genres';
import { usePageMood } from '../lib/mood';
import { Hero } from '../components/hero';
import { Empty, Select } from '../components/ui';
import { useFeatured, useGenres } from './home';

type Params = Record<string, string | number | boolean | undefined>;
const SORTS: Record<string, { label: string; by: string; desc?: boolean }> = { az: { label: 'A to Z', by: 'SortName' }, new: { label: 'newest first', by: 'DateCreated', desc: true }, released: { label: 'by release date', by: 'PremiereDate', desc: true }, rating: { label: 'best rated first', by: 'CommunityRating', desc: true }, critics: { label: 'by critics', by: 'CriticRating', desc: true }, runtime: { label: 'shortest first', by: 'Runtime' }, random: { label: 'at random', by: 'Random' } };
const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950];
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** Endless grid of posters for any question put to the library. */
export function Endless({ id, params, empty }: { id: unknown[]; params: Params; empty?: { title: string; text: string } }) {
  const c = useClient(), end = useRef<HTMLDivElement>(null), size = 60;
  const q = useInfiniteQuery({ queryKey: ['grid', ...id, params], initialPageParam: 0, queryFn: ({ pageParam, signal }) => c.items({ ...params, startIndex: pageParam, limit: size }, signal), getNextPageParam: (last, all) => { const n = all.reduce((a, p) => a + p.Items.length, 0); return last.Items.length && n < last.TotalRecordCount ? n : undefined; }, staleTime: 5 * 60_000 });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => { const o = new IntersectionObserver(e => { if (e[0].isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage(); }, { rootMargin: '1200px' }); if (end.current) o.observe(end.current); return () => o.disconnect(); }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const items = q.data?.pages.flatMap(p => p.Items) ?? [];
  if (q.isError) return <Empty title="This list did not load" text="Check the connection to your server."><button className="btn soft" onClick={() => q.refetch()}>Try again</button></Empty>;
  if (!q.isPending && !items.length) return <Empty title={empty?.title ?? 'No matches'} text={empty?.text ?? 'Try removing a filter.'} />;
  return <>{!!q.data && <p className="count">{q.data.pages[0].TotalRecordCount.toLocaleString()} {q.data.pages[0].TotalRecordCount === 1 ? 'title' : 'titles'}</p>}<Grid items={items} loading={q.isPending || isFetchingNextPage} /><div ref={end} /></>;
}
function useUrl() { const [sp, set] = useSearchParams(); return { get: (k: string) => sp.get(k) ?? '', put: (p: Record<string, string>) => set(o => { const n = new URLSearchParams(o); for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true, preventScrollReset: true }) }; }

/** A word in the sentence that opens its own choices. */
const Word = Select;
export function Browse({ type }: { type: 'Movie' | 'Series' }) {
  const c = useClient(), u = useUrl(), featured = useFeatured(type).data, genres = useGenres(type).data ?? [], ratings = useQuery({ queryKey: ['filters', type], staleTime: 60 * 60_000, queryFn: () => c.filters({ includeItemTypes: type }) }).data?.OfficialRatings ?? [];
  const f = { genre: u.get('genre'), sort: u.get('sort'), decade: u.get('decade'), cert: u.get('cert'), watch: u.get('watch'), letter: u.get('letter'), quality: u.get('quality') }, all = u.get('view') === 'all' || Object.values(f).some(Boolean), s = SORTS[f.sort] ?? SORTS.az, noun = type === 'Movie' ? 'Movies' : 'Shows';
  const params: Params = { includeItemTypes: type, sortBy: s.by + ',SortName', sortOrder: s.desc ? 'Descending' : 'Ascending', genres: f.genre || undefined, years: f.decade ? Array.from({ length: 10 }, (_, i) => +f.decade + i).join(',') : undefined, officialRatings: f.cert || undefined, isPlayed: f.watch === 'seen' ? true : f.watch === 'unseen' ? false : undefined, filters: f.watch === 'started' ? 'IsResumable' : undefined, nameStartsWith: f.letter && f.letter !== '#' ? f.letter : undefined, nameLessThan: f.letter === '#' ? 'A' : undefined, is4K: f.quality === '4k' ? true : undefined, isHd: f.quality === 'hd' ? true : undefined };
  const best = useQuery({ queryKey: ['best-unseen', type], staleTime: 10 * 60_000, queryFn: () => c.items({ includeItemTypes: type, isPlayed: false, sortBy: 'CommunityRating', sortOrder: 'Descending', imageTypes: 'Backdrop', limit: 12 }).then(r => r.Items) }).data?.filter(x => !featured?.some(y => y.Id === x.Id)).slice(0, 3);
  const active = Object.entries(f).filter(([k, v]) => v && k !== 'sort').length;
  return <div className={all ? 'page plain' : 'page'}>
    {!all && !!featured?.length && <Hero items={featured} />}
    {all && <div className="ask"><h1>Show me <Word label="Watched" value={f.watch} options={[{ value: '', label: 'all' }, { value: 'unseen', label: 'unwatched' }, { value: 'started', label: 'half-finished' }, { value: 'seen', label: 'watched' }]} onChange={v => u.put({ watch: v, view: 'all' })} /> <Word label="Genre" value={f.genre} options={[{ value: '', label: 'kinds of' }, ...genres.map(g => ({ value: g.Name, label: g.Name.toLowerCase() }))]} onChange={v => u.put({ genre: v, view: 'all' })} /> {noun.toLowerCase()} from <Word label="Decade" value={f.decade} options={[{ value: '', label: 'any year' }, ...DECADES.map(d => ({ value: String(d), label: `the ${d}s` }))]} onChange={v => u.put({ decade: v, view: 'all' })} />{ratings.length > 1 && <>, rated <Word label="Age rating" value={f.cert} options={[{ value: '', label: 'for any age' }, ...ratings.map(r => ({ value: r, label: r }))]} onChange={v => u.put({ cert: v, view: 'all' })} /></>}{type === 'Movie' && <>, in <Word label="Quality" value={f.quality} options={[{ value: '', label: 'any quality' }, { value: '4k', label: '4K' }, { value: 'hd', label: 'HD' }]} onChange={v => u.put({ quality: v, view: 'all' })} /></>}, sorted <Word label="Sort by" value={f.sort || 'az'} options={Object.entries(SORTS).map(([value, x]) => ({ value, label: x.label }))} onChange={v => u.put({ sort: v, view: 'all' })} />.</h1>{(active > 0 || u.get('view')) && <button className="btn soft" onClick={() => u.put({ genre: '', sort: '', decade: '', cert: '', watch: '', letter: '', quality: '', view: '' })}><X size={18} />Start over</button>}</div>}
    {all ? <div className="with-letters"><div className="grow"><Endless id={[type]} params={params} /></div>{(!f.sort || f.sort === 'az') && <div className="letters" aria-label="Jump to a letter">{LETTERS.map(l => <button key={l} aria-pressed={f.letter === l} onClick={() => u.put({ letter: f.letter === l ? '' : l, view: 'all' })}>{l}</button>)}</div>}</div>
      : <div className="rows lifted">
        <LazyRow id={['b-new', type]} title="Just added" lead more="?sort=new&view=all" min={1} load={() => c.items({ includeItemTypes: type, sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 }).then(r => r.Items)} />
        {!!best?.length && <Section title="Best rated you have not seen" more="?sort=rating&watch=unseen&view=all"><Panels items={best} /></Section>}
        <GenreExplorer types={type} />
        <div className="more-all"><button className="btn soft" onClick={() => { u.put({ view: 'all' }); pageScroll(0); }}>Browse all {noun.toLowerCase()}</button></div></div>}
  </div>;
}
export function Genre() { const { name = '' } = useParams(), g = decodeURIComponent(name); usePageMood(null); return <div className="page plain"><div className="bar-wrap"><h1>{g}</h1></div><Endless id={['genre-page']} params={{ includeItemTypes: 'Movie,Series', genres: g, sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' }} /></div>; }
export function MyList() { usePageMood(null); return <div className="page plain"><div className="bar-wrap"><h1>My List</h1></div><Endless id={['mylist']} params={{ includeItemTypes: 'Movie,Series', isFavorite: true, sortBy: 'SortName' }} empty={{ title: 'Your list is empty', text: 'Use the plus button on any movie or show to keep it here.' }} /></div>; }
export function Library({ of }: { of?: string } = {}) {
  const params = useParams(), id = of ?? params.id, it = useItem(id).data, set = it?.Type === 'BoxSet'; usePageMood(null);
  return <div className="page plain"><div className="bar-wrap"><h1>{it?.Name ?? ''}</h1>{it?.Overview && <p className="lead">{it.Overview}</p>}</div>{it && <Endless id={['library', id]} params={{ parentId: id, recursive: it.CollectionType === 'boxsets', includeItemTypes: it.CollectionType === 'boxsets' ? 'BoxSet' : undefined, sortBy: set ? 'PremiereDate,SortName' : 'IsFolder,SortName' }} empty={{ title: 'Nothing in here', text: 'This library is empty for your profile.' }} />}</div>;
}
