// The pieces every page of the dashboard is made of.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Ellipsis, Folder as FolderIcon, CornerLeftUp, HardDrive } from 'lucide-react';
import { Dialog, Spinner, cx, useDismiss } from '../kit';
import { useAsk, useDo } from './api';

export function Head({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) { return <header className="ad-head"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div>{children && <div className="actions">{children}</div>}</header>; }
export function Part({ title, note, side, children, id }: { title?: ReactNode; note?: ReactNode; side?: ReactNode; children: ReactNode; id?: string }) { return <section className="ad-part" id={id}>{(title || side) && <div className="ad-part-head">{title && <h2>{title}</h2>}{side}</div>}{note && <p className="set-note">{note}</p>}{children}</section>; }
export function Fold({ title, note, open: first = false, children }: { title: string; note?: string; open?: boolean; children: ReactNode }) { const [open, set] = useState(first); useEffect(() => { if (first) set(true); }, [first]); return <section className="ad-part"><button type="button" className="set-fold" aria-expanded={open} onClick={() => set(!open)}>{title}<ChevronDown size={20} /></button>{open && <>{note && <p className="set-note">{note}</p>}{children}</>}</section>; }
export const Wait = ({ lines = 5 }: { lines?: number }) => <div className="ad-wait" aria-busy="true">{Array.from({ length: lines }, (_, i) => <i key={i} className="skel" />)}</div>;
export const Away = ({ again }: { again(): void }) => <p className="ad-none">This did not load. <button type="button" className="btn text" onClick={again}>Try again</button></p>;
/** A state in a word, with a mark in front, so it never depends on the color alone. */
export function State({ is, children }: { is: 'good' | 'warn' | 'bad' | 'idle' | 'busy'; children: ReactNode }) { return <span className={cx('ad-state', is)}>{is === 'busy' ? <Spinner /> : <i aria-hidden="true">{is === 'good' ? '✓' : is === 'warn' ? '!' : is === 'bad' ? '✕' : '–'}</i>}{children}</span>; }
export function Search({ value, set, label }: { value: string; set(v: string): void; label: string }) { return <input className="set-text ad-find" type="search" placeholder={label} aria-label={label} value={value} onChange={e => set(e.target.value)} />; }
export function Seg<T extends string>({ value, options, set, label }: { value: T; options: [T, string][]; set(v: T): void; label: string }) { return <div className="seg" role="tablist" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={v === value} onClick={() => set(v)}>{l}</button>)}</div>; }
export interface Act { name: string; icon?: ReactNode; go(): void; bad?: boolean }
/** The less common actions of a line, behind three dots. */
export function More({ label, acts }: { label: string; acts: (Act | false | null | undefined)[] }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null); useDismiss(open, () => set(false), ref); const list = acts.filter((a): a is Act => !!a); if (!list.length) return null;
  return <div className="more ad-more" ref={ref}><button type="button" className="round tiny" aria-expanded={open} aria-label={label} title={label} onClick={() => set(!open)}><Ellipsis size={19} /></button>{open && <div className="pop right">{list.map(a => <button key={a.name} type="button" className={cx(a.bad && 'bad')} onClick={() => { set(false); a.go(); }}>{a.icon}{a.name}</button>)}</div>}</div>;
}
export interface Question { title: string; text: ReactNode; yes: string; no?: string; go(): unknown; bad?: boolean; /** Has to be typed first, for what cannot be undone. */ type?: string }
/** "Are you sure", for what others notice or what cannot be undone. */
export function useSure() {
  const [q, set] = useState<Question | null>(null), [busy, setBusy] = useState(false), [typed, setTyped] = useState('');
  return { ask: (x: Question) => { setTyped(''); set(x); }, box: q && <Dialog label={q.title} onClose={() => set(null)}><form className="set-sure" onSubmit={async e => { e.preventDefault(); if (busy || (q.type && typed !== q.type)) return; setBusy(true); try { await q.go(); } finally { setBusy(false); set(null); } }}><h2>{q.title}</h2><div className="ad-text">{q.text}</div>{q.type && <label className="ad-label">Type <b>{q.type}</b> to go on<input className="set-text wide" autoComplete="off" spellCheck={false} value={typed} onChange={e => setTyped(e.target.value)} /></label>}<div className="actions"><button className={cx('btn', q.bad ? 'danger' : 'primary')} disabled={busy || (!!q.type && typed !== q.type)}>{q.yes}</button><button type="button" className="btn soft" onClick={() => set(null)}>{q.no ?? 'Cancel'}</button></div></form></Dialog> };
}
/** Walks through the server's folders. */
export function PickFolder({ start, onPick, onClose, title = 'Choose a folder on the server' }: { start?: string; onPick(path: string): void; onClose(): void; title?: string }) {
  const [at, set] = useState(start ?? ''), { c } = useDo(), drives = useAsk<{ Name: string; Path: string }[]>('/Environment/Drives').data, inside = useAsk<{ Name: string; Path: string }[]>(at ? '/Environment/DirectoryContents' : null, undefined, { path: at, includeDirectories: true, includeFiles: false }), up = async () => { const p = await c.get<string>('/Environment/ParentPath', { path: at }).catch(() => ''); set((typeof p === 'string' ? p : '').replace(/^"|"$/g, '')); };
  const list = at ? inside.data : drives; return <Dialog label={title} onClose={onClose}><div className="ad-pick"><h2>{title}</h2><form onSubmit={e => { e.preventDefault(); if (at) onPick(at); }}><input className="set-text wide" aria-label="Folder" placeholder="/media/movies" spellCheck={false} value={at} onChange={e => set(e.target.value)} /></form>
    <div className="ad-folders">{at && <button type="button" onClick={up}><CornerLeftUp size={18} />One up</button>}{list?.map(f => <button key={f.Path} type="button" onClick={() => set(f.Path)}>{at ? <FolderIcon size={18} /> : <HardDrive size={18} />}{f.Name || f.Path}</button>)}{at && inside.isError && <p className="ad-none">That folder cannot be opened.</p>}{at && list && !list.length && <p className="ad-none">No folders inside this one.</p>}{!list && !inside.isError && <Wait lines={4} />}</div>
    <div className="actions"><button type="button" className="btn primary" disabled={!at || inside.isError} onClick={() => onPick(at)}>Use this folder</button><button type="button" className="btn soft" onClick={onClose}>Cancel</button></div></div></Dialog>;
}
