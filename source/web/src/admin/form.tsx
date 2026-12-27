// Settings as data: a page says which fields there are, this draws them, keeps what was changed until it is saved, and lets the search find them.
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, FolderOpen, Minus, Plus, X } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Select, cx, toast, useClient } from '../kit';
import { useAsk, why } from './api';
import { Fold, Part, PickFolder, Wait } from './parts';

type Values = Record<string, any>;
export interface Choice { value: string | number; label: string; note?: string }
export interface Field {
  k: string; label: string; help?: ReactNode; kind: 'switch' | 'number' | 'text' | 'choice' | 'words' | 'area' | 'folder' | 'checks' | 'order' | 'secret';
  options?: Choice[] | ((v: Values) => Choice[]); /** A list the server keeps. */ from?: 'cultures' | 'countries' | 'languages' | 'people';
  min?: number; max?: number; step?: number; unit?: string; /** The server's number is this many times ours. */ times?: number; /** The server says it the other way round. */ not?: boolean; placeholder?: string; when?(v: Values): boolean; /** Only counts after a restart. */ restart?: boolean; /** Words that are numbers. */ nums?: boolean; /** The empty choice is "nothing" for the server, not an empty word. */ none?: boolean;
}
export interface Group { title: string; note?: ReactNode; fields: Field[]; folded?: boolean; when?(v: Values): boolean }

const read = (o: Values, k: string) => k.split('.').reduce<any>((a, x) => a?.[x], o);
function write(o: Values, k: string, v: unknown): Values { const [a, ...rest] = k.split('.'); return { ...o, [a]: rest.length ? write(o[a] ?? {}, rest.join('.'), v) : v }; }
// ---------- what was changed and not saved yet. Kept while you look at another page. ----------
const drafts = new Map<string, Values>(), hears = new Set<() => void>(); let beat = 0; const tell = () => { beat++; hears.forEach(f => f()); };
export const useDrafts = () => { useSyncExternalStore(f => (hears.add(f), () => { hears.delete(f); }), () => beat); return drafts; };
addEventListener('beforeunload', e => { if (drafts.size) e.preventDefault(); });
/** `load` asks the server, `save` hands it back whole. Before saving it is asked again, so a change made elsewhere in the meantime survives. */
export function useDraft(name: string, load: () => Promise<Values>, save: (v: Values) => Promise<unknown>, after: string[] = []) {
  const qc = useQueryClient(), all = useDrafts(), key = ['admin', 'draft', name], q = useQuery<Values>({ queryKey: key, queryFn: load, staleTime: 0, refetchOnMount: 'always', retry: 1 }), mine = all.get(name) ?? {}, [busy, setBusy] = useState(false), v = useMemo(() => (q.data ? Object.entries(mine).reduce((o, [k, x]) => write(o, k, x), q.data) : undefined), [q.data, mine]);
  const set = (k: string, x: unknown) => { const next = { ...drafts.get(name), [k]: x }; if (q.data && JSON.stringify(read(q.data, k) ?? null) === JSON.stringify(x ?? null)) delete next[k]; if (Object.keys(next).length) drafts.set(name, next); else drafts.delete(name); tell(); };
  const undo = () => { drafts.delete(name); tell(); };
  const keep = async () => { const changes = drafts.get(name); if (!changes || busy) return false; setBusy(true); try { const now = Object.entries(changes).reduce((o, [k, x]) => write(o, k, x), await load()); await save(now); qc.setQueryData(key, now); drafts.delete(name); tell(); toast('Saved'); void qc.invalidateQueries({ queryKey: key }); for (const p of ['/System/Info', ...after]) void qc.invalidateQueries({ queryKey: ['admin', p] }); return true; } catch (e) { toast(why(e)); return false; } finally { setBusy(false); } };
  return { v, set, undo, keep, busy, changed: Object.keys(mine), failed: q.isError && !q.data, again: () => void q.refetch() };
}
export type Draft = ReturnType<typeof useDraft>;
export function useNamed(key: string) { const c = useClient(), p = '/System/Configuration' + (key && '/' + key); return useDraft(key || 'system', () => c.get<Values>(p), v => c.post(p, v)); }

function useLists(groups: Group[]) {
  const need = (n: Field['from']) => groups.some(g => g.fields.some(f => f.from === n)), a = useAsk<{ DisplayName: string; TwoLetterISOLanguageName: string }[]>(need('cultures') ? '/Localization/Cultures' : null).data, b = useAsk<{ DisplayName: string; TwoLetterISORegionName: string }[]>(need('countries') ? '/Localization/Countries' : null).data, l = useAsk<{ Name: string; Value: string }[]>(need('languages') ? '/Localization/Options' : null).data, p = useAsk<{ Name: string; Id: string }[]>(need('people') ? '/Users' : null).data;
  return useMemo(() => ({ cultures: [{ value: '', label: 'Not set' }, ...(a ?? []).filter(x => x.TwoLetterISOLanguageName).map(x => ({ value: x.TwoLetterISOLanguageName, label: x.DisplayName }))], countries: [{ value: '', label: 'Not set' }, ...(b ?? []).map(x => ({ value: x.TwoLetterISORegionName, label: x.DisplayName }))], languages: (l ?? []).map(x => ({ value: x.Value, label: x.Name })), people: [{ value: '', label: 'Nobody' }, ...(p ?? []).map(x => ({ value: x.Id, label: x.Name }))] }), [a, b, l, p]);
}
/** All groups of a page, with the bar that saves them. */
export function Form({ groups, d, children, bare }: { groups: Group[]; d: Draft; children?: ReactNode; /** The page has one bar for several forms. */ bare?: boolean }) {
  const lists = useLists(groups), [sp] = useSearchParams(), find = sp.get('find');
  if (d.failed) return <p className="ad-none">These settings did not load. <button type="button" className="btn text" onClick={d.again}>Try again</button></p>; if (!d.v) return <Wait lines={7} />; const v = d.v;
  return <>{groups.filter(g => !g.when || g.when(v)).map(g => { const list = g.fields.filter(f => !f.when || f.when(v)), hit = list.some(f => f.k === find || d.changed.includes(f.k)), body = <div className="ad-fields">{list.map(f => <One key={f.k} f={f} v={v} set={d.set} changed={d.changed.includes(f.k)} lists={lists} hot={f.k === find} />)}</div>; if (!list.length) return null; return g.folded ? <Fold key={g.title} title={g.title} open={hit} note={g.note as string}>{body}</Fold> : <Part key={g.title} title={g.title} note={g.note}>{body}</Part>; })}{children}{!bare && <SaveBar d={d} restart={groups.some(g => g.fields.some(f => f.restart && d.changed.includes(f.k)))} />}</>;
}
export function SaveBar({ d, restart }: { d: Draft | Draft[]; restart?: boolean }) {
  const all = Array.isArray(d) ? d : [d], n = all.reduce((x, y) => x + y.changed.length, 0); return <div className={cx('ad-save', !!n && 'on')} inert={!n}><span>{n === 1 ? '1 change' : `${n} changes`} not saved{restart && <small>Some only count after a restart</small>}</span><button type="button" className="btn text small" onClick={() => all.forEach(x => x.undo())}>Undo</button><button type="button" className="btn primary small" disabled={all.some(x => x.busy)} onClick={async () => { for (const x of all) if (x.changed.length) await x.keep(); }}>Save</button></div>;
}
function One({ f, v, set, changed, lists, hot }: { f: Field; v: Values; set(k: string, x: unknown): void; changed: boolean; lists: Record<string, Choice[]>; hot: boolean }) {
  const now = read(v, f.k), put = (x: unknown) => set(f.k, x), id = 'f-' + f.k.replace(/\W/g, '-'), [ref, setRef] = useState<HTMLElement | null>(null), [folder, setFolder] = useState(false); useEffect(() => { if (hot && ref) { ref.scrollIntoView({ block: 'center' }); ref.classList.remove('hot'); void ref.offsetWidth; ref.classList.add('hot'); } }, [hot, ref]);
  const words = <div><b>{f.label}{changed && <i className="ad-dot" title="Changed, not saved" />}</b>{f.help && <p>{f.help}</p>}{f.restart && <p className="ad-restart">Needs a restart</p>}</div>;
  if (f.kind === 'switch') { const on = f.not ? !now : !!now; return <button ref={setRef} type="button" role="switch" aria-checked={on} data-k={f.k} className="set-line set-switch" onClick={() => put(f.not ? on : !on)}>{words}<i aria-hidden="true" /></button>; }
  const opts = f.from ? lists[f.from] : typeof f.options === 'function' ? f.options(v) : f.options ?? [], tall = f.kind === 'area' || f.kind === 'words' || f.kind === 'checks' || f.kind === 'order';
  return <div ref={setRef} data-k={f.k} className={cx('set-line', tall && 'tall')}>{words}
    {f.kind === 'choice' && <Select label={f.label} align="right" value={now ?? ''} options={opts.some(o => o.value === (now ?? '')) || now === undefined || now === null || now === '' ? opts : [{ value: now, label: String(now) }, ...opts]} onChange={x => put(f.none && x === '' ? null : x)} />}
    {f.kind === 'number' && <NumberIn f={f} now={now} put={put} />}
    {f.kind === 'text' && <input id={id} className="set-text" aria-label={f.label} placeholder={f.placeholder} spellCheck={false} value={now ?? ''} onChange={e => put(e.target.value)} />}
    {f.kind === 'secret' && <input id={id} className="set-text" type="password" autoComplete="new-password" aria-label={f.label} placeholder={f.placeholder} value={now ?? ''} onChange={e => put(e.target.value)} />}
    {f.kind === 'folder' && <span className="ad-in"><input className="set-text" aria-label={f.label} placeholder={f.placeholder ?? 'Automatic'} spellCheck={false} value={now ?? ''} onChange={e => put(e.target.value)} /><button type="button" className="round tiny" aria-label={`Choose: ${f.label}`} onClick={() => setFolder(true)}><FolderOpen size={17} /></button></span>}{folder && <PickFolder start={now} title={f.label} onClose={() => setFolder(false)} onPick={p => { put(p); setFolder(false); }} />}
    {f.kind === 'area' && <textarea rows={5} spellCheck={false} aria-label={f.label} placeholder={f.placeholder} value={now ?? ''} onChange={e => put(e.target.value)} />}
    {f.kind === 'words' && <Words label={f.label} list={(now ?? []).map(String)} set={l => put(f.nums ? l.map(Number).filter(n => n > 0) : l)} placeholder={f.placeholder} />}
    {f.kind === 'checks' && <div className="ad-checks">{opts.map(o => { const list = (now ?? []) as (string | number)[], inIt = list.includes(o.value), on = f.not ? !inIt : inIt; return <button key={o.value} type="button" role="checkbox" aria-checked={on} onClick={() => put(inIt ? list.filter(x => x !== o.value) : [...list, o.value])}>{o.label}</button>; })}{!opts.length && <span className="faint">None on this server</span>}</div>}
    {f.kind === 'order' && <Order opts={opts} now={now ?? []} set={put} />}</div>;
}
function NumberIn({ f, now, put }: { f: Field; now: any; put(x: unknown): void }) {
  const t = f.times ?? 1, val = now === null || now === undefined ? '' : String(+(now / t).toFixed(3)), [typed, set] = useState<string | null>(null), step = f.step ?? 1, go = (n: number) => put(Math.round(Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, n)) * t * 1000) / 1000), done = () => { if (typed !== null) { if (typed.trim() !== '' && Number.isFinite(+typed)) go(+typed); set(null); } };
  return <div className="ad-in"><div className="stepper"><button type="button" aria-label={`${f.label}: less`} disabled={+val <= (f.min ?? -Infinity)} onClick={() => go(+(+val - step).toFixed(3))}><Minus size={18} /></button><input inputMode="decimal" aria-label={f.label} style={{ width: `${Math.max(3.4, val.length + 1.6)}em` }} value={typed ?? val} onChange={e => set(e.target.value.replace(/[^\d.-]/g, ''))} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} /><button type="button" aria-label={`${f.label}: more`} disabled={+val >= (f.max ?? Infinity)} onClick={() => go(+(+val + step).toFixed(3))}><Plus size={18} /></button></div>{f.unit && <small className="ad-unit">{f.unit}</small>}</div>;
}
/** A list of words: tags, addresses, networks. */
export function Words({ label, list, set, placeholder }: { label: string; list: string[]; set(l: string[]): void; placeholder?: string }) {
  const [v, setV] = useState(''), add = () => { const n = v.split(/[,\n]/).map(x => x.trim()).filter(x => x && !list.includes(x)); if (n.length) set([...list, ...n]); setV(''); };
  return <div className="ad-words">{list.map(x => <span key={x}>{x}<button type="button" aria-label={`Remove ${x}`} onClick={() => set(list.filter(y => y !== x))}><X size={14} /></button></span>)}<input aria-label={`Add to: ${label}`} placeholder={placeholder ?? 'Type and press Enter'} spellCheck={false} value={v} onChange={e => setV(e.target.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } if (e.key === 'Backspace' && !v && list.length) set(list.slice(0, -1)); }} /></div>;
}
/** Sources that are asked one after another: switch each on or off, and move it up or down. */
export function Sources({ all, on, order, set }: { all: string[]; on(n: string): boolean; order: string[]; set(on: string[], order: string[]): void }) {
  const at = (n: string) => { const i = order.indexOf(n); return i < 0 ? 999 : i; }, list = [...all].sort((a, b) => at(a) - at(b)), move = (i: number, d: number) => { const l = [...list]; [l[i], l[i + d]] = [l[i + d], l[i]]; set(l.filter(on), l); };
  return <div className="ad-order">{list.map((n, i) => <div key={n}><button type="button" role="checkbox" aria-checked={on(n)} onClick={() => set(list.filter(x => (x === n ? !on(x) : on(x))), list)}>{n}</button><button type="button" className="round tiny" aria-label={`Move ${n} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16} /></button><button type="button" className="round tiny" aria-label={`Move ${n} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button></div>)}{!all.length && <span className="faint">None on this server</span>}</div>;
}
function Order({ opts, now, set }: { opts: Choice[]; now: string[]; set(l: string[]): void }) { return <Sources all={opts.map(o => String(o.value))} on={n => now.includes(n)} order={now} set={on => set(on)} />; }
