import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search as Icon, X } from 'lucide-react';
import { images, seerrSearch, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { useSeerr } from '../lib/data';
import { usePrefs } from '../lib/prefs';
import { EpisodeCard, Grid, LazyRow, Scroller, Section } from '../components/cards';
import { genreHue } from '../components/genres';
import { usePageMood } from '../lib/mood';
import { Empty, Img } from '../components/ui';
import { SeerrCard } from '../components/seerr';
import { useGenres } from './home';

export function Search() {
  const [sp, setSp] = useSearchParams(), [text, setText] = useState(sp.get('q') ?? ''), [term, setTerm] = useState(text.trim()), input = useRef<HTMLInputElement>(null), c = useClient(), seerr = useSeerr(), genres = useGenres('Movie,Series').data ?? [], art = useGenreArt(genres.slice(0, 24).map(g => g.Name));
  usePageMood(null);
  const { tv } = usePrefs(); useEffect(() => { if (!tv) input.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => { setTerm(text.trim()); setSp(text.trim() ? { q: text.trim() } : {}, { replace: true, preventScrollReset: true }); }, 220); return () => clearTimeout(t); }, [text]); // eslint-disable-line
  const on = term.length > 1, opts = { enabled: on, placeholderData: keepPreviousData, staleTime: 60_000 };
  const titles = useQuery({ queryKey: ['s', term], queryFn: ({ signal }) => c.items({ searchTerm: term, includeItemTypes: 'Movie,Series,BoxSet', limit: 40 }, signal).then(r => r.Items), ...opts });
  const eps = useQuery({ queryKey: ['s-ep', term], queryFn: ({ signal }) => c.items({ searchTerm: term, includeItemTypes: 'Episode', limit: 20 }, signal).then(r => r.Items), ...opts });
  const people = useQuery({ queryKey: ['s-p', term], queryFn: () => c.people(term, 20), ...opts });
  const wanted = useQuery({ queryKey: ['s-r', term], queryFn: () => seerrSearch(c, term), ...opts, enabled: on && seerr === 'on' }), missing = (wanted.data ?? []).filter(x => x.status !== 'available' && x.poster).slice(0, 20);
  const nothing = on && titles.data && !titles.isFetching && !titles.data.length && !eps.data?.length && !people.data?.length && !missing.length;
  return <div className="page plain search"><div className="search-box"><Icon size={26} /><input ref={input} type="search" tabIndex={tv ? -1 : 0} value={text} onChange={e => setText(e.target.value)} placeholder="Movies, shows, people" aria-label="Search" autoComplete="off" spellCheck={false} enterKeyHint="search" />{text && <button className="round" aria-label="Clear search" onClick={() => { setText(''); input.current?.focus(); }}><X size={20} /></button>}</div>
    {tv && <Keys add={k => setText(x => (x + k).slice(0, 40))} del={() => setText(x => x.slice(0, -1))} clear={() => setText('')} />}
    {!on ? <><section className="row"><header><h2 className="row-title">Browse by genre</h2></header><div className="genre-grid">{genres.slice(0, 24).map(g => <GenreTile key={g.Id} name={g.Name} it={art[g.Name]} />)}</div></section><LazyRow id={['s-new']} title="Just added" min={1} load={() => c.items({ includeItemTypes: 'Movie,Series', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 }).then(r => r.Items)} /></>
      : nothing ? <Empty title={`Nothing found for “${term}”`} text="Check the spelling, or try an actor or a genre." />
      : <>{!!titles.data?.length && <Grid items={titles.data} />}
        {!!people.data?.length && <section className="row"><header><h2 className="row-title">People</h2></header><Scroller id="people">{people.data.map(p => <Link key={p.Id} to={`/person/${p.Id}`} className="person"><span className="face"><Img src={images.primary(c, p, 240)} /><i>{p.Name.split(' ').map(x => x[0]).slice(0, 2).join('')}</i></span><b>{p.Name}</b></Link>)}</Scroller></section>}
        {!!eps.data?.length && <Section title="Episodes"><Scroller id="eps">{eps.data.map(e => <EpisodeCard key={e.Id} it={e} />)}</Scroller></Section>}
        {!!missing.length && <section className="row"><header><h2 className="row-title">Not in the library yet</h2><p>Ask for any of these to be added.</p></header><Scroller id="missing">{missing.map(t => <SeerrCard key={t.type + t.id} t={t} />)}</Scroller></section>}</>}
  </div>;
}
/** Letters for people holding a remote. */
function Keys({ add, del, clear }: { add(k: string): void; del(): void; clear(): void }) { return <div className="keys" aria-label="Keyboard">{[...'abcdefghijklmnopqrstuvwxyz0123456789'].map(k => <button key={k} onClick={() => add(k)}>{k}</button>)}<button className="long" onClick={() => add(' ')}>Space</button><button className="long" onClick={del}>Delete</button><button className="long" onClick={clear}>Clear</button></div>; }
function GenreTile({ name, it }: { name: string; it?: Item }) {
  const c = useClient();
  return <Link to={`/genre/${encodeURIComponent(name)}`} className="genre" style={{ '--h': genreHue(name) } as React.CSSProperties}>{it && <Img src={images.poster(c, it, 240)} />}<span>{name}</span></Link>;
}
/** Gives every genre its own picture, best rated titles first. */
function useGenreArt(names: string[]) {
  const c = useClient(), pool = useQuery({ queryKey: ['genre-art'], staleTime: Infinity, queryFn: () => c.items({ includeItemTypes: 'Movie,Series', imageTypes: 'Backdrop', sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 300 }).then(r => r.Items) }).data;
  return useMemo(() => { const used = new Set<string>(), out: Record<string, Item> = {}; for (const n of [...names].sort((a, b) => (pool ?? []).filter(i => i.Genres?.includes(a)).length - (pool ?? []).filter(i => i.Genres?.includes(b)).length)) { const own = (pool ?? []).filter(i => i.Genres?.includes(n)), it = own.find(i => !used.has(i.Id)) ?? own[0]; if (it) { used.add(it.Id); out[n] = it; } } return out; }, [names.join(), pool]); // eslint-disable-line
}
