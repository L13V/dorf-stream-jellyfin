// What happened on the server, from the list Jellyfin keeps.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Clapperboard, CircleAlert, Download, KeyRound, LogIn, LogOut, Play, Plug, ShieldAlert, Square, UserRound, Wrench } from 'lucide-react';
import { ago, time, useAsk, type Account, type Entry } from './api';
import { Select } from '../kit';
import { Away, Head, Seg, Wait } from './parts';
const ICON: [RegExp, typeof Play][] = [[/PlaybackStopped/, Square], [/Playback/, Play], [/AuthenticationFailed|LockedOut/, ShieldAlert], [/AuthenticationSucceeded|SessionStarted/, LogIn], [/SessionEnded/, LogOut], [/Password/, KeyRound], [/^User/, UserRound], [/Plugin/, Plug], [/Task|Update|Server/, Wrench], [/Download/, Download], [/Item|Library/, Clapperboard]];
export function EntryLine({ e, full }: { e: Entry; full?: boolean }) {
  const Icon = /Error|Critical/.test(e.Severity) ? CircleAlert : ICON.find(x => x[0].test(e.Type))?.[1] ?? Wrench, [open, set] = useState(false), more = e.Overview && e.Overview !== e.ShortOverview, words = <><b>{e.Name}</b>{e.ShortOverview && <small>{e.ShortOverview}</small>}</>;
  return <li className={/Error|Critical|Failed/.test(e.Severity + e.Type) ? 'bad' : undefined}><Icon size={18} aria-hidden="true" /><div>{full && e.ItemId ? <Link to={`/title/${e.ItemId}`}>{words}</Link> : words}{more && <button type="button" className="btn text small" aria-expanded={open} onClick={() => set(!open)}>{open ? 'Less' : 'Details'}</button>}{open && <pre>{e.Overview}</pre>}</div><time dateTime={e.Date} title={new Date(e.Date).toLocaleString()}>{full ? time(e.Date) : ago(e.Date)}</time></li>;
}
type Show = 'all' | 'watch' | 'signin' | 'bad' | 'server';
/** Jellyfin can only filter on one word in the kind, so each choice is one or two questions. */
const TYPES: Record<Show, Record<string, string | boolean>> = { all: {}, watch: { type: 'Playback' }, signin: { type: 'Authentication' }, bad: { severity: 'Error' }, server: { hasUserId: false } };
export function Activity() {
  const [sp, setSp] = useSearchParams(), show = (sp.get('show') as Show) in TYPES ? (sp.get('show') as Show) : 'all', who = sp.get('who') ?? '', [n, more] = useState(60), people = useAsk<Account[]>('/Users').data, q = useAsk<{ Items: Entry[]; TotalRecordCount: number }>('/System/ActivityLog/Entries', 15_000, { limit: n, ...TYPES[show], username: who || undefined }), put = (k: string, v: string) => { const x = new URLSearchParams(sp); if (v && v !== 'all') x.set(k, v); else x.delete(k); more(60); setSp(x, { replace: true }); };
  const days: [string, Entry[]][] = []; for (const e of q.data?.Items ?? []) { const d = new Date(e.Date).toDateString(); if (days[days.length - 1]?.[0] !== d) days.push([d, []]); days[days.length - 1][1].push(e); }
  return <><Head title="Activity" lead="What happened on the server, newest first." /><div className="ad-bar"><Seg label="Show" value={show} set={v => put('show', v)} options={[['all', 'Everything'], ['watch', 'Watching'], ['signin', 'Signing in'], ['server', 'Server'], ['bad', 'Errors']]} />{people && <Select label="Person" value={who} onChange={v => put('who', v)} options={[{ value: '', label: 'Everyone' }, ...people.map(p => ({ value: p.Name, label: p.Name }))]} />}</div>
    {q.isError && !q.data ? <Away again={() => void q.refetch()} /> : !q.data ? <Wait lines={10} /> : !days.length ? <p className="ad-none">Nothing of that kind.</p> : days.map(([d, l]) => <section key={d} className="ad-part"><h2 className="ad-day">{d === new Date().toDateString() ? 'Today' : new Date(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><ul className="ad-entries">{l.map(e => <EntryLine key={e.Id} e={e} full />)}</ul></section>)}
    {q.data && q.data.TotalRecordCount > n && <button type="button" className="btn soft ad-next" onClick={() => more(n + 100)}>Show more</button>}</>;
}
