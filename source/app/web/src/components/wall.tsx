// The full list: a wall of posters that knows its whole length from the start, and the A–Z slider beside it, which narrows it to one letter.
// Only what is near the screen is drawn and fetched, so going to T does not load everything before it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { JellyfinClient, Page } from '@dorf/core';
import { useClient } from '../lib/session';
import { pageScroll } from '../lib/host';
import { isTv, land } from '../lib/remote';
import { Poster } from './cards';
import { Empty, cx } from './ui';

export type Params = Record<string, string | number | boolean | undefined>;
const SIZE = 60, NEAR = 900, LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], LAST = LETTERS.length - 1, ALL = -1;
const spoken = (i: number) => (i === 0 ? 'a number or symbol' : LETTERS[i]);

/** Where each letter begins in the list, as positions, with the total at the end. The server counts, so its own order decides ("The Matrix" is under M). */
async function findLetters(c: JellyfinClient, params: Params, total: number, signal?: AbortSignal) {
  const starts: number[] = Array(LETTERS.length + 1).fill(0); starts[LETTERS.length] = total; let next = 1;
  const work = async () => { while (next <= LAST) { const i = next++; starts[i] = (await c.items({ ...params, sortBy: undefined, sortOrder: undefined, nameLessThan: LETTERS[i], limit: 0, fields: undefined, enableImageTypes: undefined }, signal)).TotalRecordCount; } };
  await Promise.all([work(), work(), work(), work()]); return starts;
}
const letterAt = (starts: number[], n: number) => { let i = LAST; while (i > 0 && (starts[i] > n || starts[i] === starts[i + 1])) i--; return i; };
const filled = (starts: number[], i: number) => starts[i + 1] > starts[i];
/** The nearest letter that has titles. */
function settle(starts: number[], i: number) { for (let d = 0; d <= LAST; d++) for (const j of [i + d, i - d]) if (j >= 0 && j <= LAST && filled(starts, j)) return j; return ALL; }
/** One letter as a question to the server, for lists in another order than A to Z. */
const onlyLetter = (i: number): Params => (i === 0 ? { nameLessThan: 'A' } : i === LAST ? { nameStartsWithOrGreater: 'Z' } : { nameStartsWith: LETTERS[i] });

interface Props { id: unknown[]; params: Params; empty?: { title: string; text: string }; /** Show the A–Z slider: always, or only on a list long enough to need it. */ letters?: 'always' | 'long'; /** False when the list is not in A to Z order. */ az?: boolean }
export function Endless(p: Props) { return <Wall key={JSON.stringify(p.id)} {...p} />; }

/** The chosen letter. It is kept in the address, so coming back from a title finds the same list; a quick slide writes it once, at the end. */
function useLetter(on: boolean) {
  const [sp, set] = useSearchParams(), there = on ? sp.get('letter') ?? '' : '', [pick, setPick] = useState(() => LETTERS.indexOf(there)), wrote = useRef(there), put = useRef(set); put.current = set;
  useEffect(() => { if (there !== wrote.current) { wrote.current = there; setPick(LETTERS.indexOf(there)); } }, [there]);
  useEffect(() => { const l = LETTERS[pick] ?? ''; if (l === wrote.current) return; const t = setTimeout(() => { wrote.current = l; put.current(o => { const n = new URLSearchParams(o); if (l) n.set('letter', l); else n.delete('letter'); return n; }, { replace: true, preventScrollReset: true }); }, 220); return () => clearTimeout(t); }, [pick]);
  return [pick, setPick] as const;
}

function Wall({ id, params, empty, letters, az = true }: Props) {
  const c = useClient(), grid = useRef<HTMLDivElement>(null), [geo, setGeo] = useState({ cols: 0, row: 0, gap: 0 }), [view, setView] = useState({ from: 0, to: 0, at: 0 }), [load, setLoad] = useState([0, 0]), known = useRef(0), held = useRef(false), [pick, setPick] = useLetter(!!letters), one = pick !== ALL;

  // ---------- fetching ----------
  // In A to Z order a letter is simply a stretch of the full list, so nothing new has to be asked. In any other order the server picks the titles out.
  const from = one && !az ? { ...params, ...onlyLetter(pick) } : params, wanted = Array.from({ length: load[1] - load[0] + 1 }, (_, i) => load[0] + i), ask = (q: Params, p: number) => ({ queryKey: ['grid', ...id, q, p], queryFn: ({ signal }: { signal: AbortSignal }) => c.items({ ...q, startIndex: p * SIZE, limit: SIZE }, signal), staleTime: 5 * 60_000 });
  const extra = from === params ? wanted.filter(p => p > 0) : wanted, pages = useQueries({ queries: [ask(params, 0), ...extra.map(p => ask(from, p))] });
  const first = pages[0], got = new Map<number, Page>(); if (from === params && first.data) got.set(0, first.data); extra.forEach((p, i) => { const d = pages[i + 1].data; if (d) got.set(p, d); });
  if (first.data) known.current = first.data.TotalRecordCount; const all = first.data?.TotalRecordCount ?? known.current;
  const starts = useQuery({ queryKey: ['letters', ...id, { ...params, sortBy: '', sortOrder: '' }, all], enabled: !!letters && !!first.data && all > 0, staleTime: 5 * 60_000, queryFn: ({ signal }) => findLetters(c, params, all, signal) }).data;
  const ready = !one || !!starts, total = !one ? all : starts ? starts[pick + 1] - starts[pick] : 0, base = one && az && starts ? starts[pick] : 0, rows = geo.cols ? Math.ceil(total / geo.cols) : 0;

  // ---------- what is on the screen ----------
  const line = useCallback(() => isTv() ? innerHeight * 0.24 : ((grid.current?.getRootNode() as ShadowRoot | undefined)?.querySelector<HTMLElement>('.nav')?.offsetHeight ?? 72) + 14, []);
  const look = useCallback(() => {
    const e = grid.current; if (!e || !geo.row) return; const top = e.getBoundingClientRect().top, max = Math.max(0, rows - 1), from = Math.min(max, Math.max(0, Math.floor((-top - NEAR) / geo.row))), to = Math.min(rows, Math.max(from + 1, Math.ceil((innerHeight - top + NEAR) / geo.row))), at = Math.min(max, Math.max(0, Math.floor((line() - top + 4) / geo.row)));
    setView(o => o.from === from && o.to === to && o.at === at ? o : { from, to, at });
  }, [geo, rows, line]);
  const there = ready && (total > 0 || !first.data);
  useLayoutEffect(() => { const e = grid.current; if (!e) return; const f = () => { const s = getComputedStyle(e), t = s.gridTemplateColumns.split(' '), gap = parseFloat(s.rowGap) || 0, row = parseFloat(t[0]) * 1.5 + gap; if (row > gap) setGeo(o => o.cols === t.length && Math.abs(o.row - row) < 0.01 ? o : { cols: t.length, row, gap }); }; f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, [there]);
  // Another letter starts at its beginning.
  const last = useRef(pick); useLayoutEffect(() => { if (last.current === pick) return; last.current = pick; const e = grid.current; if (!e) return; const y = Math.max(0, scrollY + e.getBoundingClientRect().top - line()); if (scrollY > y) pageScroll(y); }, [pick, line]);
  useLayoutEffect(() => { look(); addEventListener('scroll', look, { passive: true }); addEventListener('resize', look); return () => { removeEventListener('scroll', look); removeEventListener('resize', look); }; }, [look, pick]);
  // A quick slide passes many letters; only the one you stop at is fetched. One page ahead is always on its way.
  const a = geo.cols ? Math.floor((base + view.from * geo.cols) / SIZE) : 0, b = geo.cols && total ? Math.min(Math.floor((base + total - 1) / SIZE), Math.floor((base + Math.max(0, view.to * geo.cols - 1)) / SIZE) + 1) : a;
  useEffect(() => { const t = setTimeout(() => setLoad(o => o[0] === a && o[1] === b ? o : [a, Math.max(a, b)]), held.current ? 220 : 60); return () => clearTimeout(t); }, [a, b]);

  /** From the slider into the posters: to the first one of a letter just chosen, or back to where you were. */
  const enter = (back: HTMLElement | null) => { if (back?.isConnected) return void land(back); let tries = 0; const go = () => { const e = grid.current?.querySelector<HTMLElement>('.slot[data-n="0"] .tile-hit'); if (e) land(e); else if (tries++ < 60) setTimeout(go, 50); }; go(); };

  if (first.isError) return <Empty title="This list did not load" text="Check the connection to your server."><button className="btn soft" onClick={() => first.refetch()}>Try again</button></Empty>;
  if (first.data && !all) return <Empty title={empty?.title ?? 'No matches'} text={empty?.text ?? 'Try removing a filter.'} />;
  const blank = (n: number) => <div key={'s' + n} className="slot"><div className="tile skel" /></div>, lo = view.from * geo.cols, hi = Math.min(total, Math.max(view.to * geo.cols, geo.cols ? 0 : 14)), words = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'title' : 'titles'}`;
  return <>
    {all > 0 && <p className="count">{one ? <>{ready && `${words(total)} starting with ${spoken(pick)}`}<button className="btn soft small" data-all onClick={() => setPick(ALL)}>Show all {all.toLocaleString()}</button></> : words(all)}</p>}
    {ready && one && !total ? <Empty title={`Nothing starting with ${spoken(pick)}`} text="Pick another letter, or show everything." /> : <div ref={grid} className="grid wall" style={rows && ready ? { height: rows * geo.row - geo.gap, paddingTop: view.from * geo.row } : undefined}>
      {all && ready ? Array.from({ length: Math.max(0, hi - lo) }, (_, i) => { const n = lo + i, k = base + n, it = got.get(Math.floor(k / SIZE))?.Items[k % SIZE]; return it ? <Poster key={k + it.Id} it={it} n={n} /> : blank(k); }) : Array.from({ length: 14 }, (_, n) => blank(n))}
    </div>}
    {letters && all > (letters === 'always' ? 1 : 30) && <Letters starts={starts} pick={pick} here={starts && az && !one ? letterAt(starts, view.at * geo.cols) : ALL} choose={setPick} hold={on => { held.current = on; }} enter={enter} />}
  </>;
}

/** The slider itself: point, press and drag, or step through it with the arrows or a remote. "All" is at the top. Letters without titles are passed over. */
function Letters({ starts, pick, here, choose, hold, enter }: { starts?: number[]; pick: number; here: number; choose(i: number): void; hold(on: boolean): void; enter(back: HTMLElement | null): void }) {
  const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState<number | null>(null), [down, setDown] = useState(false), [keys, setKeys] = useState(false), from = useRef<HTMLElement | null>(null), now = useRef(pick), same = useRef(false); if (!down) now.current = pick; const N = LETTERS.length + 1;
  const under = (y: number) => { const r = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(N - 1, Math.floor((y - r.top) / r.height * N))) - 1; };
  const go = (j: number) => { if (j === now.current) return; now.current = j; same.current = false; choose(j); };
  const slide = (y: number) => { const i = under(y); setNear(i); if (i === ALL) go(ALL); else if (starts) go(settle(starts, i)); };
  const step = (d: number) => { if (!starts) return; let j = now.current + d; while (j >= 0 && j <= LAST && !filled(starts, j)) j += d; if (j >= ALL && j <= LAST) { from.current = null; go(j); } };
  const act = useRef({ step, enter }); act.current = { step, enter };
  useEffect(() => { const e = ref.current!, f = (x: Event) => { const d = (x as CustomEvent<number>).detail; if (d) act.current.step(d); else act.current.enter(from.current); }; e.addEventListener('dorf:letter', f); return () => e.removeEventListener('dorf:letter', f); }, []);
  const key = (e: React.KeyboardEvent) => { const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (d) step(d); else if (e.key === 'Home') go(ALL); else if (e.key === 'End') { if (starts) go(settle(starts, LAST)); } else if (e.key === 'Enter') enter(from.current); else return; e.preventDefault(); e.stopPropagation(); };
  const focus = (e: React.FocusEvent) => { if (!e.currentTarget.matches(':focus-visible')) return; from.current = e.relatedTarget as HTMLElement | null; hold(true); setKeys(true); };
  const up = () => { setDown(false); hold(false); if (same.current && pick !== ALL) choose(ALL); same.current = false; }; // the chosen letter pressed again lets go of it
  const spot = down || keys ? pick : near, busy = down || keys;
  return <div ref={ref} className={cx('letters', busy && 'busy')} role="slider" tabIndex={0} aria-label="Show one letter" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={N - 1} aria-valuenow={pick + 1} aria-valuetext={LETTERS[pick] ?? 'All'}
    onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); hold(true); setDown(true); same.current = under(e.clientY) === pick; slide(e.clientY); }} onPointerMove={e => { if (down) slide(e.clientY); else if (e.pointerType === 'mouse') setNear(under(e.clientY)); }} onPointerUp={up} onPointerCancel={() => { same.current = false; setNear(null); up(); }} onPointerLeave={() => setNear(null)}
    onKeyDown={key} onFocus={focus} onBlur={() => { if (keys) { setKeys(false); hold(false); } }}>
    {['All', ...LETTERS].map((l, n) => { const i = n - 1; return <span key={l} aria-hidden="true" className={cx(i === pick && 'at', i === here && here !== ALL && 'here', i === ALL && 'every', !!starts && i !== ALL && !filled(starts, i) && 'none')} style={{ '--k': spot === null ? 0 : Math.max(0, 1 - Math.abs(i - spot) / 3.2) } as React.CSSProperties}><i>{l}</i></span>; })}
    {busy && spot !== null && <b aria-hidden="true" className={spot === ALL ? 'every' : undefined} style={{ top: `${(spot + 1.5) / N * 100}%` }}>{LETTERS[spot] ?? 'All'}</b>}
  </div>;
}
