// The full list: a wall of posters that knows its whole length from the start, and the A–Z slider beside it.
// Only what is near the screen is drawn and fetched, so sliding to T does not load everything before it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { JellyfinClient, Page } from '@dorf/core';
import { useClient } from '../lib/session';
import { pageScroll } from '../lib/host';
import { isTv, land } from '../lib/remote';
import { Poster } from './cards';
import { Empty, cx } from './ui';

export type Params = Record<string, string | number | boolean | undefined>;
const SIZE = 60, NEAR = 900, LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], LAST = LETTERS.length - 1;

/** Where each letter begins in the list, as positions, with the total at the end. The server counts, so its own order decides ("The Matrix" is under M). */
async function findLetters(c: JellyfinClient, params: Params, total: number, signal?: AbortSignal) {
  const starts: number[] = Array(LETTERS.length + 1).fill(0); starts[LETTERS.length] = total; let next = 1;
  const work = async () => { while (next <= LAST) { const i = next++; starts[i] = (await c.items({ ...params, sortBy: undefined, sortOrder: undefined, nameLessThan: LETTERS[i], limit: 0, fields: undefined, enableImageTypes: undefined }, signal)).TotalRecordCount; } };
  await Promise.all([work(), work(), work(), work()]); return starts;
}
const letterAt = (starts: number[], n: number) => { let i = LAST; while (i > 0 && (starts[i] > n || starts[i] === starts[i + 1])) i--; return i; };
const filled = (starts: number[], i: number) => starts[i + 1] > starts[i];
/** The nearest letter that has titles, looking `way` first. */
function settle(starts: number[], i: number, way = 1, only = false) { for (let d = 0; d <= LAST; d++) for (const j of only ? [i + d * way] : [i + d * way, i - d * way]) if (j >= 0 && j <= LAST && filled(starts, j)) return j; return -1; }

interface Props { id: unknown[]; params: Params; empty?: { title: string; text: string }; /** Show the A–Z slider: always, or only on a list long enough to need it. */ letters?: 'always' | 'long'; /** The list is in another order now; the slider puts it back to A–Z with this. */ toAz?(): void }
export function Endless(p: Props) { return <Wall key={JSON.stringify(p.id)} {...p} />; }

function Wall({ id, params, empty, letters, toAz }: Props) {
  const c = useClient(), grid = useRef<HTMLDivElement>(null), [geo, setGeo] = useState({ cols: 0, row: 0, gap: 0 }), [view, setView] = useState({ from: 0, to: 0, at: 0 }), [load, setLoad] = useState([0, 0]), known = useRef(0);
  const [pick, setPick] = useState<number | null>(null), [lit, setLit] = useState(false), aim = useRef(-1), held = useRef(false), fade = useRef(0);

  // ---------- fetching ----------
  const wanted = [0, ...Array.from({ length: load[1] - load[0] + 1 }, (_, i) => load[0] + i).filter(p => p > 0)];
  const pages = useQueries({ queries: wanted.map(p => ({ queryKey: ['grid', ...id, params, p], queryFn: ({ signal }: { signal: AbortSignal }) => c.items({ ...params, startIndex: p * SIZE, limit: SIZE }, signal), staleTime: 5 * 60_000 })) });
  const first = pages[0], got = new Map<number, Page>(); wanted.forEach((p, i) => { const d = pages[i].data; if (d) got.set(p, d); });
  if (first.data) known.current = first.data.TotalRecordCount; const total = first.data?.TotalRecordCount ?? known.current, rows = geo.cols ? Math.ceil(total / geo.cols) : 0;
  const starts = useQuery({ queryKey: ['letters', ...id, { ...params, sortBy: '', sortOrder: '' }, total], enabled: !!letters && !!first.data && total > 0, staleTime: 5 * 60_000, queryFn: ({ signal }) => findLetters(c, params, total, signal) }).data;

  // ---------- what is on the screen ----------
  const line = useCallback(() => isTv() ? innerHeight * 0.24 : ((grid.current?.getRootNode() as ShadowRoot | undefined)?.querySelector<HTMLElement>('.nav')?.offsetHeight ?? 72) + 14, []);
  const look = useCallback(() => {
    const e = grid.current; if (!e || !geo.row) return; const top = e.getBoundingClientRect().top, max = Math.max(0, rows - 1), from = Math.min(max, Math.max(0, Math.floor((-top - NEAR) / geo.row))), to = Math.min(rows, Math.max(from + 1, Math.ceil((innerHeight - top + NEAR) / geo.row))), at = Math.min(max, Math.max(0, Math.floor((line() - top + 4) / geo.row)));
    setView(o => o.from === from && o.to === to && o.at === at ? o : { from, to, at });
  }, [geo, rows, line]);
  const there = total > 0;
  useLayoutEffect(() => { const e = grid.current; if (!e) return; const f = () => { const s = getComputedStyle(e), t = s.gridTemplateColumns.split(' '), gap = parseFloat(s.rowGap) || 0, row = parseFloat(t[0]) * 1.5 + gap; if (row > gap) setGeo(o => o.cols === t.length && Math.abs(o.row - row) < 0.01 ? o : { cols: t.length, row, gap }); }; f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, [there]);
  useLayoutEffect(() => {
    look(); const f = () => { if (aim.current >= 0 && !held.current && Math.abs(scrollY - aim.current) > 6) { aim.current = -1; setPick(null); setLit(false); } look(); };
    addEventListener('scroll', f, { passive: true }); addEventListener('resize', f); return () => { removeEventListener('scroll', f); removeEventListener('resize', f); };
  }, [look]);
  // A quick slide passes many pages; only the one you stop at is fetched. One page ahead is always on its way.
  const a = geo.cols ? Math.floor(view.from * geo.cols / SIZE) : 0, b = geo.cols && total ? Math.min(Math.floor((total - 1) / SIZE), Math.floor(Math.max(0, view.to * geo.cols - 1) / SIZE) + 1) : 0;
  useEffect(() => { const t = setTimeout(() => setLoad(o => o[0] === a && o[1] === b ? o : [a, b]), held.current ? 220 : 90); return () => clearTimeout(t); }, [a, b]);

  // ---------- the slider ----------
  useLayoutEffect(() => {
    const e = grid.current; if (pick === null || !starts || !e || !geo.row || held.current === false && aim.current >= 0) return;
    const y = scrollY + e.getBoundingClientRect().top + Math.floor(starts[pick] / geo.cols) * geo.row - line(); pageScroll(Math.max(0, y)); aim.current = scrollY; look();
  }, [pick, starts, geo, rows]); // eslint-disable-line
  useEffect(() => () => clearTimeout(fade.current), []);
  const choose = (i: number) => { if (toAz) toAz(); aim.current = -1; clearTimeout(fade.current); setPick(i); setLit(true); };
  const release = () => { held.current = false; clearTimeout(fade.current); fade.current = window.setTimeout(() => setLit(false), 1100); };
  /** From the slider into the posters: to the first title of the chosen letter, or back to where you were. */
  const enter = (back: HTMLElement | null) => {
    if (pick === null || !starts) { if (!land(back?.isConnected ? back : grid.current?.querySelector<HTMLElement>('.tile-hit'))) return; return release(); }
    const n = starts[pick]; let tries = 0; const go = () => { const e = grid.current?.querySelector<HTMLElement>(`.slot[data-n="${n}"] .tile-hit`); if (e) { land(e); release(); } else if (tries++ < 60) setTimeout(go, 50); }; go();
  };

  if (first.isError) return <Empty title="This list did not load" text="Check the connection to your server."><button className="btn soft" onClick={() => first.refetch()}>Try again</button></Empty>;
  if (first.data && !total) return <Empty title={empty?.title ?? 'No matches'} text={empty?.text ?? 'Try removing a filter.'} />;
  const blank = (n: number) => <div key={'s' + n} className="slot"><div className="tile skel" /></div>, lo = view.from * geo.cols, hi = Math.min(total, Math.max(view.to * geo.cols, geo.cols ? 0 : 14)), range = lit && pick !== null && starts && !toAz ? [starts[pick], starts[pick + 1]] : null;
  return <>
    {total > 0 && <p className="count">{total.toLocaleString()} {total === 1 ? 'title' : 'titles'}</p>}
    <div ref={grid} className={cx('grid wall', range && 'picking')} style={rows ? { height: rows * geo.row - geo.gap, paddingTop: view.from * geo.row } : undefined}>
      {total ? Array.from({ length: Math.max(0, hi - lo) }, (_, i) => { const n = lo + i, it = got.get(Math.floor(n / SIZE))?.Items[n % SIZE]; return it ? <Poster key={n + it.Id} it={it} n={n} hit={!!range && n >= range[0] && n < range[1]} /> : blank(n); }) : Array.from({ length: 14 }, (_, n) => blank(n))}
    </div>
    {letters && total > (letters === 'always' ? 1 : 30) && <Letters starts={starts} at={pick ?? (starts && !toAz ? letterAt(starts, view.at * geo.cols) : -1)} choose={choose} hold={() => { held.current = true; clearTimeout(fade.current); }} release={release} enter={enter} />}
  </>;
}

/** The slider itself: point, press and drag, or step through it with the arrows or a remote. Letters without titles are passed over. */
function Letters({ starts, at, choose, hold, release, enter }: { starts?: number[]; at: number; choose(i: number): void; hold(): void; release(): void; enter(back: HTMLElement | null): void }) {
  const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState(-1), [down, setDown] = useState(false), [keys, setKeys] = useState(false), from = useRef<HTMLElement | null>(null), now = useRef(at); if (!down) now.current = at;
  const under = (y: number) => { const r = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(LAST, Math.floor((y - r.top) / r.height * LETTERS.length))); };
  const slide = (y: number, start?: boolean) => { const i = under(y); setNear(i); if (!starts) return; const j = settle(starts, i); if (j >= 0 && (start || j !== now.current)) { now.current = j; choose(j); } };
  const step = (d: number) => { if (!starts) return; const j = now.current < 0 ? settle(starts, d > 0 ? 0 : LAST, d, true) : settle(starts, now.current + d, d, true); if (j >= 0) { now.current = j; choose(j); } };
  const act = useRef({ step, enter }); act.current = { step, enter };
  useEffect(() => { const e = ref.current!, f = (x: Event) => { const d = (x as CustomEvent<number>).detail; if (d) act.current.step(d); else act.current.enter(from.current); }; e.addEventListener('dorf:letter', f); return () => e.removeEventListener('dorf:letter', f); }, []);
  const key = (e: React.KeyboardEvent) => { const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (d) step(d); else if (e.key === 'Home' || e.key === 'End') { if (starts) { const j = e.key === 'Home' ? settle(starts, 0) : settle(starts, LAST, -1); if (j >= 0) choose(j); } } else if (e.key === 'Enter') enter(from.current); else return; e.preventDefault(); e.stopPropagation(); };
  const focus = (e: React.FocusEvent) => { if (!e.currentTarget.matches(':focus-visible')) return; from.current = e.relatedTarget as HTMLElement | null; hold(); setKeys(true); };
  const spot = down ? now.current : keys ? at : near, busy = down || keys;
  return <div ref={ref} className={cx('letters', busy && 'busy')} role="slider" tabIndex={0} aria-label="Jump to a letter" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={Math.max(0, at)} aria-valuetext={LETTERS[at] ?? 'not in A to Z order'}
    onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); hold(); setDown(true); slide(e.clientY, true); }} onPointerMove={e => { if (down) slide(e.clientY); else if (e.pointerType === 'mouse') setNear(under(e.clientY)); }} onPointerUp={() => { setDown(false); release(); }} onPointerCancel={() => { setDown(false); setNear(-1); release(); }} onPointerLeave={() => setNear(-1)}
    onKeyDown={key} onFocus={focus} onBlur={() => { if (keys) { setKeys(false); release(); } }}>
    {LETTERS.map((l, i) => <span key={l} aria-hidden="true" className={cx(i === at && 'at', !!starts && !filled(starts, i) && 'none')} style={{ '--k': spot < 0 ? 0 : Math.max(0, 1 - Math.abs(i - spot) / 3.2) } as React.CSSProperties}><i>{l}</i></span>)}
    {busy && spot >= 0 && <b aria-hidden="true" style={{ top: `${(spot + 0.5) / LETTERS.length * 100}%` }}>{LETTERS[spot]}</b>}
  </div>;
}
