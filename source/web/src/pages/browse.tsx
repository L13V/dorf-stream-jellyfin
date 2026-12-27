import { ask, BROWSE_ROWS, listParams, newOf, TITLES, WORDS, type BrowseRow } from '@dorf/core';
import { Fragment, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useClient } from '../lib/session';
import { useFeatured, useGenres, useItem } from '../lib/data';
import { pageScroll } from '../lib/host';
import { LazyRow, Panels, Section } from '../components/cards';
import { Endless } from '../components/wall';
import { GenreExplorer } from '../components/genres';
import { usePageMood } from '../lib/mood';
import { Hero } from '../components/hero';
import { Select } from '../components/ui';


function useUrl() { const [sp, set] = useSearchParams(); return { get: (k: string) => sp.get(k) ?? '', put: (p: Record<string, string>) => set(o => { const n = new URLSearchParams(o); for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true, preventScrollReset: true }) }; }

/** A word in the sentence that opens its own choices. */
const Word = Select;
export function Browse({ type }: { type: 'Movie' | 'Series' }) {
  const c = useClient(), u = useUrl(), featured = useFeatured(type).data, genres = useGenres(type).data ?? [], ratings = useQuery(ask.ratings(c, type)).data?.OfficialRatings ?? [];
  const f = { genre: u.get('genre'), sort: u.get('sort'), decade: u.get('decade'), cert: u.get('cert'), watch: u.get('watch'), quality: u.get('quality') }, all = u.get('view') === 'all' || !!u.get('letter') || Object.values(f).some(Boolean), noun = type === 'Movie' ? 'Movies' : 'Shows';
  const best = useQuery(ask.best(c, type)).data?.filter(x => !featured?.some(y => y.Id === x.Id)).slice(0, 3);
  const active = Object.entries(f).filter(([k, v]) => v && k !== 'sort').length;
  const rows: Record<BrowseRow, () => ReactNode> = {
    added: () => <LazyRow id={['b-new', type]} title={TITLES.added} lead more="?sort=new&view=all" min={1} load={() => newOf(c, type)} />, best: () => best?.length === 3 && <Section title={TITLES.best} more="?sort=rating&watch=unseen&view=all"><Panels items={best} /></Section>, mood: () => <GenreExplorer types={type} />,
  };
  return <div className={all ? 'page plain' : 'page'}>
    {!all && (featured ? !!featured.length && <Hero items={featured} /> : <section className="hero" aria-hidden="true" />)}
    {all && <div className="ask"><h1>Show me <Word label="Watched" value={f.watch} options={WORDS.watch} onChange={v => u.put({ watch: v, view: 'all' })} /> <Word label="Genre" value={f.genre} options={WORDS.genre(genres.map(g => g.Name))} onChange={v => u.put({ genre: v, view: 'all' })} /> {noun.toLowerCase()} from <Word label="Decade" value={f.decade} options={WORDS.decade} onChange={v => u.put({ decade: v, view: 'all' })} />{ratings.length > 1 && <>, rated <Word label="Age rating" value={f.cert} options={WORDS.cert(ratings)} onChange={v => u.put({ cert: v, view: 'all' })} /></>}{type === 'Movie' && <>, in <Word label="Quality" value={f.quality} options={WORDS.quality} onChange={v => u.put({ quality: v, view: 'all' })} /></>}, sorted <Word label="Sort by" value={f.sort || 'az'} options={WORDS.sort()} onChange={v => u.put({ sort: v, view: 'all' })} />.</h1>{(active > 0 || u.get('view')) && <button className="btn soft" onClick={() => u.put({ genre: '', sort: '', decade: '', cert: '', watch: '', letter: '', quality: '', view: '' })}><X size={18} />Start over</button>}</div>}
    {all ? <Endless id={[type]} params={listParams(type, f)} letters="always" az={!f.sort || f.sort === 'az'} />
      : <div className="rows lifted">
        {BROWSE_ROWS.map(k => <Fragment key={k}>{rows[k]()}</Fragment>)}
        {!!featured && !!best && <div className="more-all"><button className="btn soft" onClick={() => { u.put({ view: 'all' }); pageScroll(0); }}>Browse all {noun.toLowerCase()}</button></div>}</div>}
  </div>;
}
export function Genre() { const { name = '' } = useParams(), g = decodeURIComponent(name); usePageMood(null); return <div className="page plain"><div className="bar-wrap"><h1>{g}</h1></div><Endless id={['genre-page']} params={{ includeItemTypes: 'Movie,Series', genres: g, sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' }} /></div>; }
export function MyList() { usePageMood(null); return <div className="page plain"><div className="bar-wrap"><h1>My List</h1></div><Endless id={['mylist']} params={{ includeItemTypes: 'Movie,Series', isFavorite: true, sortBy: 'SortName' }} letters="long" empty={{ title: 'Your list is empty', text: 'Use the plus button on any movie or show to keep it here.' }} /></div>; }
export function Library({ of }: { of?: string } = {}) {
  const params = useParams(), id = of ?? params.id, it = useItem(id).data, set = it?.Type === 'BoxSet', named = it?.Type === 'CollectionFolder' && [undefined, 'movies', 'tvshows', 'boxsets'].includes(it.CollectionType); usePageMood(null);
  return <div className="page plain"><div className="bar-wrap"><h1>{it?.Name ?? ''}</h1>{it?.Overview && <p className="lead">{it.Overview}</p>}</div>{it && <Endless id={['library', id]} params={{ parentId: id, recursive: it.CollectionType === 'boxsets', includeItemTypes: it.CollectionType === 'boxsets' ? 'BoxSet' : undefined, sortBy: set ? 'PremiereDate,SortName' : named ? 'SortName' : 'IsFolder,SortName' }} letters={named ? 'long' : undefined} empty={{ title: 'Nothing in here', text: 'This library is empty for your profile.' }} />}</div>;
}
