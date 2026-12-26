import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Film, Play, Plus } from 'lucide-react';
import { seerrDetail, seerrMovies, seerrRequest, seerrShows, seerrTrending, seerrUpcoming, runtime, type SeerrStatus, type SeerrTitle } from '@dorf/core';
import { useClient } from '../lib/session';
import { usePageMood } from '../lib/mood';
import { Scroller } from '../components/cards';
import { Dialog, Img, Spinner, Trailer, cx, toast } from '../components/ui';

const LABEL: Record<SeerrStatus, string> = { none: '', requested: 'Requested', processing: 'On its way', partial: 'Partly available', available: 'Available' };
export function SeerrCard({ t }: { t: SeerrTitle }) {
  const [open, set] = useState(false);
  return <div className="card tall"><button className="card-art" onClick={() => set(true)} aria-label={`${t.title}, ${t.year}${LABEL[t.status] ? ', ' + LABEL[t.status] : ''}`}><Img src={t.poster} />{!t.poster && <span className="card-name">{t.title}</span>}{t.status !== 'none' && <span className={cx('state', t.status)}>{LABEL[t.status]}</span>}</button>{open && <RequestDialog t={t} onClose={() => set(false)} />}</div>;
}
function RequestDialog({ t, onClose }: { t: SeerrTitle; onClose(): void }) {
  const c = useClient(), qc = useQueryClient(), go = useNavigate(), q = useQuery({ queryKey: ['seerr-t', t.type, t.id], queryFn: () => seerrDetail(c, t) }), d = q.data, [picked, setPicked] = useState<number[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [trailer, setTrailer] = useState(false);
  const open = d?.seasons.filter(s => s.status === 'none') ?? [], chosen = picked ?? open.map(s => s.number), status = d?.status ?? t.status, can = t.type === 'movie' ? status === 'none' : open.length > 0;
  const send = async () => { setBusy(true); setError(''); try { await seerrRequest(c, t, t.type === 'tv' ? chosen : undefined); toast(`Requested ${t.title}`); qc.invalidateQueries({ queryKey: ['seerr-t'] }); qc.invalidateQueries({ queryKey: ['seerr-row'] }); qc.invalidateQueries({ queryKey: ['s-r'] }); onClose(); } catch (e) { const m = (e as Error).message; setError(/quota/i.test(m) ? 'You have used all your requests for now.' : /permission|403/i.test(m) ? 'Your profile is not allowed to request this.' : 'The request did not go through. Try again.'); } finally { setBusy(false); } };
  if (trailer && d?.trailer) return <Trailer url={d.trailer} title={t.title} onClose={() => setTrailer(false)} />;
  return <Dialog label={t.title} onClose={onClose} className="request"><div className="rq-art"><Img src={t.backdrop ?? t.poster} eager /><div className="pc-shade" /><h2>{t.title}</h2></div><div className="rq-body">
    <div className="meta">{t.rating > 0 && <span>{t.rating.toFixed(1)} rating</span>}<span>{t.year}</span><span>{t.type === 'tv' ? 'Show' : 'Movie'}</span>{!!d?.runtime && <span>{runtime(d.runtime * 6e8)}</span>}{status !== 'none' && <span className="tag">{LABEL[status]}</span>}</div>
    <p>{t.overview}</p>{!!d?.genres.length && <p className="faint">{d.genres.join(' · ')}</p>}{!!d?.cast.length && <p className="faint">With {d.cast.join(', ')}</p>}
    {q.isPending && <Spinner />}
    {t.type === 'tv' && !!d?.seasons.length && <fieldset className="seasons"><legend>Seasons</legend>{d.seasons.map(s => <label key={s.number} className={cx(s.status !== 'none' && 'off')}><input type="checkbox" disabled={s.status !== 'none'} checked={s.status !== 'none' || chosen.includes(s.number)} onChange={e => setPicked(e.target.checked ? [...chosen, s.number] : chosen.filter(x => x !== s.number))} /><span>{s.name}<small>{s.status !== 'none' ? LABEL[s.status] : `${s.episodes} episodes`}</small></span></label>)}</fieldset>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">{t.jellyfinId && (status === 'available' || status === 'partial') && <button className="btn primary" onClick={() => { onClose(); go(`/title/${t.jellyfinId}`); }}><Play size={20} fill="currentColor" />Go to title</button>}
      {can ? <button className={cx('btn', t.jellyfinId ? 'soft' : 'primary')} disabled={busy || !d || (t.type === 'tv' && !chosen.length)} onClick={send}>{busy ? <Spinner /> : <Plus size={20} />}{t.type === 'tv' ? (chosen.length === 1 ? 'Request 1 season' : `Request ${chosen.length} seasons`) : 'Request'}</button> : d && status !== 'available' && <span className="btn soft done">{status === 'requested' ? <Clock size={20} /> : <Check size={20} />}{LABEL[status]}</span>}
      {d?.trailer && <button className="btn soft" onClick={() => setTrailer(true)}><Film size={20} />Trailer</button>}</div></div></Dialog>;
}
function SeerrRow({ id, title, load }: { id: string; title: string; load(): Promise<SeerrTitle[]> }) { const q = useQuery({ queryKey: ['seerr-row', id], queryFn: load, staleTime: 10 * 60_000 }); if (q.isError || (q.data && !q.data.length)) return null; return <section className="row"><header><h2 className="row-title">{title}</h2></header><Scroller id={id}>{q.data?.map(t => <SeerrCard key={t.type + t.id} t={t} />) ?? Array.from({ length: 9 }, (_, i) => <div key={i} className="card tall"><div className="card-art skel" /></div>)}</Scroller></section>; }
export function Requests() { const c = useClient(); usePageMood(null); return <div className="page plain"><div className="bar-wrap"><h1>Requests</h1><p className="lead">Pick something and it will be added to the library.</p></div><SeerrRow id="trending" title="Trending now" load={() => seerrTrending(c)} /><SeerrRow id="movies" title="Popular movies" load={() => seerrMovies(c)} /><SeerrRow id="shows" title="Popular shows" load={() => seerrShows(c)} /><SeerrRow id="soon" title="Coming soon" load={() => seerrUpcoming(c)} /></div>; }
