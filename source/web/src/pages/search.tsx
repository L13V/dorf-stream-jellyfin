import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search as Icon, X } from 'lucide-react';
import { FOUND, ask, genreArt, genreHue, images, seerrSearch, TITLES, type Found, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { useGenres, useSeerr } from '../lib/data';
import { usePrefs } from '../lib/prefs';
import { EpisodeCard, Grid, LazyRow, Scroller, Section } from '../components/cards';
import { usePageMood } from '../lib/mood';
import { Empty, Img } from '../components/ui';
import { SeerrCard } from '../components/seerr';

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
  const found: Record<Found, () => ReactNode> = {
    titles: () => !!titles.data?.length && <Grid items={titles.data} />,
    people: () => !!people.data?.length && <section className="row"><header><h2 className="row-title">{TITLES.people}</h2></header><Scroller id="people">{people.data.map(p => <Link key={p.Id} to={`/person/${p.Id}`} className="person"><span className="face"><Img src={images.primary(c, p, 240)} /><i>{p.Name.split(' ').map(x => x[0]).slice(0, 2).join('')}</i></span><b>{p.Name}</b></Link>)}</Scroller></section>,
    episodes: () => !!eps.data?.length && <Section title={TITLES.episodes}><Scroller id="eps">{eps.data.map(e => <EpisodeCard key={e.Id} it={e} />)}</Scroller></Section>,
    missing: () => !!missing.length && <section className="row"><header><h2 className="row-title">{TITLES.missing}</h2><p>Ask for any of these to be added.</p></header><Scroller id="missing">{missing.map(t => <SeerrCard key={t.type + t.id} t={t} />)}</Scroller></section>,
  };
  return <div className="page plain search"><div className="search-box"><Icon size={26} /><input ref={input} type="search" tabIndex={tv ? -1 : 0} value={text} onChange={e => setText(e.target.value)} placeholder="Movies, shows, people" aria-label="Search" autoComplete="off" spellCheck={false} enterKeyHint="search" />{text && <button className="round" aria-label="Clear search" onClick={() => { setText(''); input.current?.focus(); }}><X size={20} /></button>}</div>
    {tv && <Keys add={k => setText(x => (x + k).slice(0, 40))} del={() => setText(x => x.slice(0, -1))} clear={() => setText('')} />}
    {!on ? <><section className="row"><header><h2 className="row-title">{TITLES.genres}</h2></header><div className="genre-grid">{genres.slice(0, 24).map(g => <GenreTile key={g.Id} name={g.Name} it={art[g.Name]} />)}</div></section><LazyRow id={['s-new']} title={TITLES.added} min={1} load={() => c.items({ includeItemTypes: 'Movie,Series', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 }).then(r => r.Items)} /></>
      : nothing ? <Empty title={`Nothing found for “${term}”`} text="Check the spelling, or try an actor or a genre." />
      : <>{FOUND.map(k => <Fragment key={k}>{found[k]()}</Fragment>)}</>}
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
  const c = useClient(), pool = useQuery(ask.genreArt(c)).data; return useMemo(() => genreArt(names, pool), [names.join(), pool]); // eslint-disable-line
}
