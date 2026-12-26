// Everything about asking for titles the library does not have. Used by the Requests page, search and title pages.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Film, Play, Plus } from 'lucide-react';
import { images, seerrCollection, seerrDetail, seerrRequest, seerrSimilar, runtime, type Item, type SeerrStatus, type SeerrTitle } from '@dorf/core';
import { useClient } from '../lib/session';
import { useSeerr } from '../lib/data';
import { Scroller } from './cards';
import { Dialog, Img, Spinner, Trailer, cx, toast } from './ui';

const LABEL: Record<SeerrStatus, string> = { none: '', requested: 'Requested', processing: 'On its way', partial: 'Partly available', available: 'Available' };
export function SeerrCard({ t }: { t: SeerrTitle }) {
  const [open, set] = useState(false);
  return <div className="card tall"><button className="card-art" onClick={() => set(true)} aria-label={`${t.title}, ${t.year}${LABEL[t.status] ? ', ' + LABEL[t.status] : ''}`}><Img src={t.poster} />{!t.poster && <span className="card-name">{t.title}</span>}{t.status !== 'none' && <span className={cx('state', t.status)}>{LABEL[t.status]}</span>}</button><div className="ask-name" aria-hidden="true"><b>{t.title}</b><small>{[t.year, t.type === 'tv' ? 'Show' : 'Movie'].filter(Boolean).join(' · ')}</small></div>{open && <RequestDialog t={t} onClose={() => set(false)} />}</div>;
}
export function RequestDialog({ t, onClose, here }: { t: SeerrTitle; onClose(): void; here?: boolean }) {
  const c = useClient(), qc = useQueryClient(), go = useNavigate(), q = useQuery({ queryKey: ['seerr-t', t.type, t.id], queryFn: () => seerrDetail(c, t) }), d = q.data, [picked, setPicked] = useState<number[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [trailer, setTrailer] = useState(false);
  const open = d?.seasons.filter(s => s.status === 'none') ?? [], chosen = picked ?? open.map(s => s.number), status = d?.status ?? t.status, can = t.type === 'movie' ? status === 'none' : open.length > 0;
  const send = async () => { setBusy(true); setError(''); try { await seerrRequest(c, t, t.type === 'tv' ? chosen : undefined); toast(`Requested ${t.title}`); qc.invalidateQueries({ queryKey: ['seerr-t'] }); qc.invalidateQueries({ queryKey: ['seerr-row'] }); for (const k of ['s-r', 'seerr-asks', 'seerr-quota', 'seerr-more']) qc.invalidateQueries({ queryKey: [k] }); onClose(); } catch (e) { const m = (e as Error).message; setError(/quota/i.test(m) ? 'You have used all your requests for now.' : /permission|403/i.test(m) ? 'Your profile is not allowed to request this.' : 'The request did not go through. Try again.'); } finally { setBusy(false); } };
  if (trailer && d?.trailer) return <Trailer url={d.trailer} title={t.title} onClose={() => setTrailer(false)} />;
  return <Dialog label={t.title} onClose={onClose} className="request"><div className="rq-art"><Img src={t.backdrop ?? t.poster} eager /><div className="pc-shade" /><h2>{t.title}</h2></div><div className="rq-body">
    <div className="meta">{t.rating > 0 && <span>{t.rating.toFixed(1)} rating</span>}<span>{t.year}</span><span>{t.type === 'tv' ? 'Show' : 'Movie'}</span>{!!d?.runtime && <span>{runtime(d.runtime * 6e8)}</span>}{status !== 'none' && <span className="tag">{LABEL[status]}</span>}</div>
    <p>{t.overview}</p>{!!d?.genres.length && <p className="faint">{d.genres.join(' · ')}</p>}{!!d?.cast.length && <p className="faint">With {d.cast.join(', ')}</p>}
    {q.isPending && <Spinner />}
    {t.type === 'tv' && !!d?.seasons.length && <fieldset className="seasons"><legend>Seasons</legend>{d.seasons.map(s => <label key={s.number} className={cx(s.status !== 'none' && 'off')}><input type="checkbox" disabled={s.status !== 'none'} checked={s.status !== 'none' || chosen.includes(s.number)} onChange={e => setPicked(e.target.checked ? [...chosen, s.number] : chosen.filter(x => x !== s.number))} /><span>{s.name}<small>{s.status !== 'none' ? LABEL[s.status] : `${s.episodes} episodes`}</small></span></label>)}</fieldset>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">{!here && t.jellyfinId && (status === 'available' || status === 'partial') && <button className="btn primary" onClick={() => { onClose(); go(`/title/${t.jellyfinId}`); }}><Play size={20} fill="currentColor" />Go to title</button>}
      {can ? <button className={cx('btn', t.jellyfinId && !here ? 'soft' : 'primary')} disabled={busy || !d || (t.type === 'tv' && !chosen.length)} onClick={send}>{busy ? <Spinner /> : <Plus size={20} />}{t.type === 'tv' ? (chosen.length === 1 ? 'Request 1 season' : `Request ${chosen.length} seasons`) : 'Request'}</button> : d && status !== 'available' && <span className="btn soft done">{status === 'requested' ? <Clock size={20} /> : <Check size={20} />}{LABEL[status]}</span>}
      {d?.trailer && <button className="btn soft" onClick={() => setTrailer(true)}><Film size={20} />Trailer</button>}</div></div></Dialog>;
}
export function SeerrRow({ id, title, load }: { id: string; title: string; load(): Promise<SeerrTitle[]> }) { const q = useQuery({ queryKey: ['seerr-row', id], queryFn: load, staleTime: 5 * 60_000 }); if (q.isError || (q.data && !q.data.length)) return null; return <section className="row"><header><h2 className="row-title">{title}</h2></header><Scroller id={id}>{q.data?.map(t => <SeerrCard key={t.type + t.id} t={t} />) ?? Array.from({ length: 9 }, (_, i) => <div key={i} className="card tall"><div className="card-art skel" /></div>)}</Scroller></section>; }

const tmdbOf = (it: Item) => { const id = Number((it.ProviderIds as Record<string, string> | undefined)?.Tmdb); return id > 0 ? id : 0; };
/** On a show: seasons the library lacks. */
export function MoreSeasons({ it, have }: { it: Item; have: number[] }) {
  const c = useClient(), on = useSeerr() === 'on', id = tmdbOf(it), [open, set] = useState(false), d = useQuery({ queryKey: ['seerr-t', 'tv', id], queryFn: () => seerrDetail(c, { id, type: 'tv' }), enabled: on && !!id, staleTime: 5 * 60_000, retry: false }).data;
  const gone = d?.seasons.filter(s => s.episodes > 0 && !have.includes(s.number)) ?? [], ask = gone.filter(s => s.status === 'none'), wait = gone.filter(s => s.status === 'requested' || s.status === 'processing'); if (!d || (!ask.length && !wait.length)) return null;
  const names = (l: typeof gone) => (l.length === 1 ? l[0].name : `${l.length} more seasons`);
  return <div className="more-seasons"><p>{ask.length ? <><b>{names(ask)}</b> {ask.length === 1 ? 'is' : 'are'} not in the library.</> : <><b>{names(wait)}</b> {wait.length === 1 ? 'has' : 'have'} been requested.</>}</p>{!!ask.length && <button className="btn soft" onClick={() => set(true)}><Plus size={20} />Request</button>}{open && <RequestDialog here t={{ ...d, backdrop: d.backdrop ?? images.backdrop(c, it, 1280) }} onClose={() => set(false)} />}</div>;
}
/** On any title: the rest of a film series first, then similar titles, only ones the library lacks. */
export function NotHere({ it }: { it: Item }) {
  const c = useClient(), on = useSeerr() === 'on', id = tmdbOf(it), type = it.Type === 'Series' ? 'tv' : 'movie';
  const q = useQuery({ queryKey: ['seerr-more', type, id], enabled: on && !!id && (type === 'tv' || it.Type === 'Movie'), staleTime: 5 * 60_000, retry: false, queryFn: async () => {
    const lacks = (l: SeerrTitle[]) => l.filter(x => x.id !== id && x.status !== 'available' && x.status !== 'partial' && x.poster);
    const [set, like] = await Promise.all([type === 'movie' ? seerrDetail(c, { id, type }).then(async d => (d.collection ? { name: d.collection.name, list: lacks(await seerrCollection(c, d.collection.id)) } : null)).catch(() => null) : null, seerrSimilar(c, type, id).then(lacks).catch(() => [])]);
    return { set, like: like.filter(x => !set?.list.some(y => y.id === x.id)).slice(0, 14) }; } }).data;
  if (!q) return null; const row = (key: string, title: string, l: SeerrTitle[]) => <section className="row" key={key}><header><h2 className="row-title">{title}</h2><p>Not in the library yet. Pick one to request it.</p></header><Scroller id={key}>{l.map(t => <SeerrCard key={t.id} t={t} />)}</Scroller></section>;
  return <>{!!q.set?.list.length && row('rq-set', `Missing from ${q.set.name}`, q.set.list)}{q.like.length > 2 && row('rq-like', 'Similar titles to request', q.like)}</>;
}
