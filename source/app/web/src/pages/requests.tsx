import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Play, RotateCcw, Search, X } from 'lucide-react';
import { seerrAsks, seerrCancel, seerrDecide, seerrMovies, seerrQuota, seerrShows, seerrTrending, seerrUpcoming, type SeerrAsk } from '@dorf/core';
import { useClient, useSession } from '../lib/session';
import { useSeerr } from '../lib/data';
import { usePageMood } from '../lib/mood';
import { Scroller } from '../components/cards';
import { SeerrRow } from '../components/seerr';
import { Empty, Img, cx, toast } from '../components/ui';

/** One request as a ticket: what it is, how far along it is, and the one or two things you can do about it. */
function Ticket({ a, decide, who }: { a: SeerrAsk; decide: boolean; who: boolean }) {
  const c = useClient(), qc = useQueryClient(), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), at = { waiting: 1, approved: 2, partial: 3, ready: 3, declined: 0 }[a.step];
  const act = async (f: () => Promise<unknown>, done: string) => { setBusy(true); try { await f(); toast(done); await qc.invalidateQueries({ queryKey: ['seerr-asks'] }); for (const k of ['seerr-row', 'seerr-t', 'seerr-more', 'seerr-quota', 's-r']) qc.invalidateQueries({ queryKey: [k] }); } catch { toast('That did not work. Try again.'); } finally { setBusy(false); setSure(false); } };
  return <article className={cx('ticket', a.step)}><span className="ticket-art"><Img src={a.poster} /></span><div><h3>{a.title}</h3><small>{[a.year, a.type === 'tv' ? 'Show' : 'Movie', who && a.by && `asked by ${a.by}`].filter(Boolean).join(' · ')}</small>
    <div className="ask-steps" aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={cx(n <= at && 'done')} />)}</div><p>{a.label}</p>
    <div className="ticket-do">{decide && a.pending ? <><button className="btn primary small" disabled={busy} onClick={() => act(() => seerrDecide(c, a.id, true), `Approved ${a.title}`)}><Check size={18} />Approve</button><button className="btn soft small" disabled={busy} onClick={() => act(() => seerrDecide(c, a.id, false), `Declined ${a.title}`)}>Decline</button></>
      : a.jellyfinId && (a.step === 'ready' || a.step === 'partial') ? <Link className="btn primary small" to={`/title/${a.jellyfinId}`}><Play size={18} fill="currentColor" />Watch</Link>
      : a.canCancel && a.step !== 'ready' && <button className="btn soft small" disabled={busy} onBlur={() => setSure(false)} onClick={() => (sure ? act(() => seerrCancel(c, a.id), `Cancelled ${a.title}`) : setSure(true))}>{!sure && <X size={18} />}{sure ? 'Yes, cancel it' : 'Cancel'}</button>}</div></div></article>;
}
export function Requests() {
  const c = useClient(), { user } = useSession(), state = useSeerr(), qc = useQueryClient(), on = state === 'on', admin = !!user.Policy?.IsAdministrator; usePageMood(null);
  const mine = useQuery({ queryKey: ['seerr-asks'], queryFn: () => seerrAsks(c), enabled: on, staleTime: 30_000, refetchInterval: 60_000, retry: false }), asks = mine.isError ? undefined : mine.data, quota = useQuery({ queryKey: ['seerr-quota'], queryFn: () => seerrQuota(c), enabled: on, staleTime: 60_000 }).data ?? [];
  if (!on) return <div className="page plain"><Empty title={state === 'unlinked' ? 'Your account is not connected to Seerr yet' : state === 'unreachable' ? 'Seerr is not answering right now' : 'Requests are not set up on this server'}
    text={state === 'unlinked' ? (admin ? 'Sign in to Seerr once with your Jellyfin account. To connect everyone at once, run "Import Jellyfin Users to Seerr" in Dashboard > Scheduled Tasks.' : 'Sign in to Seerr once with the same account you use here, or ask whoever runs this server to connect you.') : state === 'unreachable' ? 'This page checks again every minute.' + (admin ? ' If it stays like this, check the Seerr address and key in the Jellyfin Enhanced settings.' : '') : 'They work through Jellyfin Enhanced and Seerr.'}>
    {state !== 'off' && <button className="btn soft" onClick={() => qc.invalidateQueries({ queryKey: ['seerr'] })}><RotateCcw size={20} />Check again</button>}</Empty></div>;
  const waiting = asks?.canApprove ? asks.list.filter(a => a.pending) : [], rest = asks?.list.filter(a => !waiting.includes(a)) ?? [];
  return <div className="page plain requests"><div className="bar-wrap"><h1>Requests</h1><p className="lead">Pick something and it will be added to the library.{quota.map(q => ` You have ${q.left} of ${q.limit} ${q.type === 'tv' ? 'show' : 'movie'} requests left (every ${q.days} days).`)}</p><Link className="btn soft" to="/search"><Search size={20} />Search for a title</Link></div>
    {mine.isError && <div className="more-seasons" role="status"><p><b>Seerr is not answering right now.</b> You can look around, but requests may not go through.</p><button className="btn soft" disabled={mine.isFetching} onClick={() => { qc.invalidateQueries({ queryKey: ['seerr'] }); mine.refetch(); }}><RotateCcw size={20} />Check again</button></div>}
    {!!waiting.length && <section className="row"><header><h2 className="row-title">Waiting for your approval</h2></header><Scroller id="rq-wait">{waiting.map(a => <Ticket key={a.id} a={a} decide who />)}</Scroller></section>}
    {!!rest.length && <section className="row"><header><h2 className="row-title">{asks!.canApprove ? 'All requests' : 'Your requests'}</h2></header><Scroller id="rq-mine">{rest.map(a => <Ticket key={a.id} a={a} decide={false} who={asks!.canApprove} />)}</Scroller></section>}
    <SeerrRow id="trending" title="Trending now" load={() => seerrTrending(c)} /><SeerrRow id="movies" title="Popular movies" load={() => seerrMovies(c)} /><SeerrRow id="shows" title="Popular shows" load={() => seerrShows(c)} /><SeerrRow id="soon" title="Coming soon" load={() => seerrUpcoming(c)} /></div>;
}
