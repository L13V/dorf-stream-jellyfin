import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, Download, Film, Play, RotateCcw } from 'lucide-react';
import { bytes, images, minutesLeft, qualityBadges, runtime, TITLES, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { titleHref, useItem, useUpNext } from '../lib/data';
import { Row, Scroller } from '../components/cards';
import { syncHost, wakeFile } from '../lib/host';
import { getSet } from '../lib/head';
import { usePageMood } from '../lib/mood';
import { Library } from './browse';
import { BigPicture, FavoriteButton, MetaLine, PlayButton, ProgressBar, TitleArt, usePlay, WatchedButton } from '../components/media';
import { Empty, Img, Spinner, Trailer, cx } from '../components/ui';
import { MoreSeasons, NotHere } from '../components/seerr';

export function Title() {
  const { id } = useParams(), c = useClient(), q = useItem(id), it = q.data, go = useNavigate(), play = usePlay(); usePageMood(it && ['Movie', 'Series', 'Video'].includes(it.Type) ? it : null);
  useEffect(() => { if (it?.SeriesId && (it.Type === 'Episode' || it.Type === 'Season')) go(titleHref(it), { replace: true }); }, [it, go]);
  const similar = useQuery({ queryKey: ['similar', id], queryFn: () => c.similar(id!), enabled: !!it }), extras = useQuery({ queryKey: ['extras', id], queryFn: () => c.extras(id!), enabled: !!it?.SpecialFeatureCount });
  if (q.isError) return <div className="fill"><Empty title="This title is not available" text="It may have been removed, or your profile cannot see it."><Link className="btn soft" to="/">Back to home</Link></Empty></div>;
  if (it?.Type === 'Person') return <Person id={it.Id} />;
  if (it?.Type === 'BoxSet' || it?.Type === 'Playlist') return <Library of={it.Id} />;
  if (!it || it.Type === 'Episode' || it.Type === 'Season') return <div className="fill"><Spinner big /></div>;
  if (!['Movie', 'Series', 'Video', 'MusicVideo', 'Trailer'].includes(it.Type)) return <Unsupported />;
  const cast = (it.People ?? []).filter(p => p.Type === 'Actor' || p.Type === 'GuestStar').slice(0, 24);
  return <div className="page title-page">
    <Top it={it} />
    <div className="rows">
      {it.Type === 'Series' && <Episodes series={it} />}
      {!!cast.length && <section className="row"><header><h2 className="row-title">{TITLES.cast}</h2></header><Scroller id="cast">{cast.map((p, i) => <Link key={p.Id + i} to={`/person/${p.Id}`} className="person"><span className="face"><Img src={images.personImage(c, p.Id, p.PrimaryImageTag, 240)} /><i>{p.Name.split(' ').map(x => x[0]).slice(0, 2).join('')}</i></span><b>{p.Name}</b><small>{p.Role}</small></Link>)}</Scroller></section>}
      {!!extras.data?.length && <section className="row"><header><h2 className="row-title">{TITLES.extras}</h2></header><Scroller id="extras">{extras.data.map(x => <button key={x.Id} onClick={() => play(x)} className="card wide"><span className="card-art"><Img src={images.primary(c, x, 480) ?? images.backdrop(c, it, 480)} /><span className="card-play"><Play size={22} fill="currentColor" /></span></span><span className="card-under"><span><b>{x.Name}</b><small>{runtime(x.RunTimeTicks)}</small></span></span></button>)}</Scroller></section>}
      <Row title={TITLES.similar} items={similar.data} />
      <NotHere it={it} />
      <About it={it} />
    </div>
  </div>;
}
/** Music, books and the like keep Jellyfin's own page. */
function Unsupported() { useEffect(() => { document.documentElement.classList.remove('dorf-on'); syncHost(); return () => { document.documentElement.classList.add('dorf-on'); }; }, []); return null; }
function Top({ it }: { it: Item }) {
  const c = useClient(), play = usePlay(), next = useUpNext(it).data, target = it.Type === 'Series' ? next : it, [trailer, setTrailer] = useState(false), left = target ? minutesLeft(target) : 0;
  useEffect(() => { const t = setTimeout(() => { wakeFile(c, target); getSet(c, target); }, 350); return () => clearTimeout(t); }, [c, target?.Id]); // eslint-disable-line
  const directors = (it.People ?? []).filter(x => x.Type === 'Director').slice(0, 2), stars = (it.People ?? []).filter(x => x.Type === 'Actor').slice(0, 3), url = it.RemoteTrailers?.[0]?.Url;
  return <section className="hero top"><div className="hero-art"><BigPicture it={it} /><div className="hero-shade" /></div>
    <div className="hero-text"><TitleArt it={it} width={900} as="h1" />{it.Taglines?.[0] && <p className="tagline">{it.Taglines[0]}</p>}<MetaLine it={it} ends={it.Type !== 'Series'} />
      <div className="actions"><PlayButton it={it} target={target} />
        {left > 0 && target && <button className="round" aria-label="Play from the beginning" title="Play from the beginning" onClick={() => play(target, true)}><RotateCcw size={20} /></button>}
        {url && <button className="btn soft" onClick={() => setTrailer(true)}><Film size={20} />Trailer</button>}<FavoriteButton it={it} />
        <WatchedButton it={it} />
        {it.CanDownload && it.Type === 'Movie' && <a className="round" href={c.downloadUrl(it.Id)} aria-label="Download" title={`Download ${bytes(it.MediaSources?.[0]?.Size)}`}><Download size={20} /></a>}</div>
      <p className="hero-plot full">{it.Overview}</p>
      <dl className="credits">{!!stars.length && <><dt>Starring</dt><dd>{stars.map(x => x.Name).join(', ')}</dd></>}{!!directors.length && <><dt>Director</dt><dd>{directors.map(x => x.Name).join(', ')}</dd></>}{!!it.Genres?.length && <><dt>Genres</dt><dd>{it.Genres.map((g, i) => <span key={g}>{i > 0 && ', '}<Link to={`/genre/${encodeURIComponent(g)}`}>{g}</Link></span>)}</dd></>}</dl>
    </div>{trailer && url && <Trailer url={url} title={it.Name} onClose={() => setTrailer(false)} />}</section>;
}
function Episodes({ series }: { series: Item }) {
  const c = useClient(), [sp, setSp] = useSearchParams(), next = useUpNext(series).data, seasons = useQuery({ queryKey: ['seasons', series.Id], queryFn: () => c.seasons(series.Id) }).data;
  const start = useRef<string | null>(null); if (start.current === null && next?.ParentIndexNumber !== undefined) start.current = String(next.ParentIndexNumber); // stays put when you mark things watched
  const want = sp.get('season') ?? start.current, season = seasons?.find(s => String(s.IndexNumber) === want) ?? seasons?.find(s => (s.IndexNumber ?? 0) > 0) ?? seasons?.[0];
  const eps = useQuery({ queryKey: ['episodes', series.Id, season?.Id], queryFn: () => c.episodes(series.Id, { seasonId: season!.Id }), enabled: !!season, placeholderData: keepPreviousData });
  if (seasons && !seasons.length) return null;
  return <section className="row episodes"><header><h2 className="row-title">{TITLES.episodes}</h2>{seasons && <div className="season-tabs" role="tablist" aria-label="Seasons">{seasons.map(x => { const n = x.ChildCount ?? 0, seen = x.UserData?.Played ? 1 : n ? 1 - (x.UserData?.UnplayedItemCount ?? n) / n : 0; return <button key={x.Id} role="tab" aria-selected={x.Id === season?.Id} title={`${Math.round(seen * n)} of ${n} watched`} onClick={() => setSp({ season: String(x.IndexNumber ?? 0) }, { replace: true, preventScrollReset: true })}><i style={{ width: `${seen * 100}%` }} /><span>{x.Name}</span><small>{seen >= 1 ? 'Watched' : seen > 0 ? `${Math.round(seen * n)} of ${n}` : `${n} episodes`}</small></button>; })}</div>}</header>
    <div className={cx('ep-grid', eps.isPlaceholderData && 'waiting')}>{eps.data?.map(e => <Episode key={e.Id} it={e} series={series} current={e.Id === next?.Id} />) ?? Array.from({ length: 4 }, (_, i) => <div key={i} className="ep"><div className="card-art skel" /></div>)}</div>{seasons && <MoreSeasons it={series} have={seasons.map(s => s.IndexNumber ?? -1)} />}</section>;
}
function Episode({ it, series, current }: { it: Item; series: Item; current: boolean }) {
  const c = useClient(), play = usePlay(), left = minutesLeft(it), future = it.PremiereDate && new Date(it.PremiereDate) > new Date();
  return <article className={cx('ep', current && 'current')}><button onClick={() => play(it)} className="card-art" aria-label={`Play episode ${it.IndexNumber}, ${it.Name}`}><Img src={images.primary(c, it, 560) ?? images.backdrop(c, series, 560)} /><span className="card-play"><Play size={24} fill="currentColor" /></span>{it.UserData?.Played && <span className="seen"><Check size={14} strokeWidth={3} /></span>}<ProgressBar it={it} /></button>
    <div className="ep-head"><h3><span>{it.IndexNumber}.</span> {it.Name}</h3><WatchedButton it={it} small /></div>
    <p className="ep-meta">{[runtime(it.RunTimeTicks), left ? `${left}m left` : '', it.PremiereDate ? new Date(it.PremiereDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '', future ? 'Not aired yet' : ''].filter(Boolean).join(' · ')}</p><p className="ep-plot">{it.Overview}</p></article>;
}
function About({ it }: { it: Item }) {
  const src = it.MediaSources?.[0], streams = src?.MediaStreams ?? [], by = (t: string) => [...new Set((it.People ?? []).filter(p => p.Type === t).map(p => p.Name))].slice(0, 6).join(', ');
  const langs = (t: string) => [...new Set(streams.filter(s => s.Type === t).map(s => s.Language && s.Language !== 'und' ? new Intl.DisplayNames(undefined, { type: 'language', fallback: 'code' }).of(s.Language) : null).filter(Boolean))].slice(0, 12).join(', ');
  const rows = useMemo(() => ([['Director', by('Director')], ['Writer', by('Writer')], ['Studio', it.Studios?.slice(0, 4).map(s => s.Name).join(', ')], ['Released', it.PremiereDate && new Date(it.PremiereDate).toLocaleDateString(undefined, { dateStyle: 'long' })], ['Critics', it.CriticRating ? `${Math.round(it.CriticRating)}% positive` : ''], ['Audio', langs('Audio')], ['Subtitles', langs('Subtitle')], ['File', src && [qualityBadges(streams).filter(x => x !== 'CC').join(', '), streams.find(s => s.Type === 'Video')?.Codec?.toUpperCase(), bytes(src.Size)].filter(Boolean).join(' · ')]] as [string, string | undefined][]).filter(r => r[1]), [it]); // eslint-disable-line
  return <section className="row about"><header><h2 className="row-title">About {it.Name}</h2></header><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{!!it.ExternalUrls?.length && <p className="links">{it.ExternalUrls.map(u => <a key={u.Url} href={u.Url} target="_blank" rel="noreferrer">{u.Name}</a>)}</p>}</section>;
}
function Person({ id }: { id: string }) {
  const c = useClient(), it = useItem(id).data, works = useQuery({ queryKey: ['works', id], queryFn: () => c.items({ personIds: id, includeItemTypes: 'Movie,Series', sortBy: 'PremiereDate', sortOrder: 'Descending', limit: 100 }).then(r => r.Items) }).data;
  if (!it) return <div className="fill"><Spinner big /></div>;
  const born = it.PremiereDate ? new Date(it.PremiereDate).toLocaleDateString(undefined, { dateStyle: 'long' }) : '';
  return <div className="page plain"><div className="person-top"><span className="portrait"><Img src={images.primary(c, it, 480)} eager /></span><div><h1>{it.Name}</h1>{born && <p className="faint">Born {born}</p>}<p className="bio">{it.Overview}</p></div></div><Row title="In your library" items={works} /></div>;
}
