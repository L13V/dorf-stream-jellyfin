import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Info, Play, X } from 'lucide-react';
import { episodeCode, images, minutesLeft, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { fetchSoon } from '../lib/queue';
import { titleHref, useItem, useItemActions, useUpNext } from '../lib/data';
import { glow, paintOf, usePaint, vars } from '../lib/mood';
import { getPrefs, usePrefs } from '../lib/prefs';
import { Img, cx } from './ui';
import { FavoriteButton, MetaLine, PlayButton, ProgressBar, SoundButton, TitleArt, fetchAhead, markOf, usePlay } from './media';
import { LiveTrailer, warmUp } from './trailer';

export type Shape = 'wide' | 'tall';
const mouse = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const isFolder = (it: Item) => ['BoxSet', 'Playlist', 'CollectionFolder', 'Folder'].includes(it.Type);

/**
 * One title. Closed it is a poster; open it widens into a scene and its trailer starts.
 * `live` is true under the mouse; a card can also be open just to look inviting.
 */
function Tile({ it, open, live }: { it: Item; open: boolean; live: boolean }) {
  const { previews } = usePrefs(), c = useClient(), paint = usePaint(it, open), [bad, setBad] = useState(false);
  const qc = useQueryClient(); useEffect(() => { if (!live) return; const t = setTimeout(() => { fetchAhead(c, it); qc.prefetchQuery({ queryKey: ['item', it.Id], queryFn: () => c.item(it.Id), staleTime: 60_000 }); }, 150); return () => clearTimeout(t); }, [live, it.Id]); // eslint-disable-line
  useEffect(() => { if (open && live && paint) { glow(paint); return () => glow(null); } }, [open, live, paint]);
  const src = images.poster(c, it, 420);
  return <div className={cx('tile', open && 'open')} style={paint ? vars(paint) : undefined}>
    <Link to={titleHref(it)} className="tile-hit" aria-label={it.Name} draggable={false} />
    <div className="poster"><span className="card-name" aria-hidden="true">{it.Name}</span>{!bad && <Img src={src} onFail={() => setBad(true)} />}{it.UserData?.Played && <span className="seen" title="Watched"><Check size={14} strokeWidth={3} /></span>}<ProgressBar it={it} /></div>
    {open && !isFolder(it) && <Scene it={it} live={live && previews} />}
  </div>;
}
function Scene({ it, live, onPlaying }: { it: Item; live?: boolean; onPlaying?(on: boolean): void }) {
  const c = useClient(), p = usePrefs(), full = useItem(it.Id).data ?? it, next = useUpNext(it.Type === 'Series' ? it : undefined).data, target = it.Type === 'Series' ? next : it;
  return <div className="scene"><Img src={images.backdrop(c, it, 800) ?? images.poster(c, it, 800)} eager />{live && <LiveTrailer it={it} sound={p.previewSound} onPlay={onPlaying} />}<div className="scene-shade" />
    <div className="scene-text"><TitleArt it={it} width={420} /><div className="scene-more"><MetaLine it={full} />{!!it.Genres?.length && <p>{it.Genres.slice(0, 3).join(' · ')}</p>}</div>
      <div className="scene-actions"><PlayButton it={it} target={target} small /><FavoriteButton it={full} /><Link to={titleHref(it)} className="round" aria-label={`More about ${it.Name}`} title="More info"><Info size={20} /></Link>{live && <SoundButton />}</div></div></div>;
}

const pos = { x: 0, y: 0 }; addEventListener('mousemove', e => { pos.x = e.clientX; pos.y = e.clientY; }, { passive: true, capture: true });
/** Fetches what a card will show before it is asked for, as soon as its row comes near the screen. */
function useReady(items: Item[] | undefined, ref: React.RefObject<HTMLElement | null>, trailers = false) {
  const c = useClient();
  useEffect(() => { const el = ref.current; if (!el || !items?.length || !mouse()) return; const o = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; o.disconnect(); if (trailers && getPrefs().previews) warmUp(items.find(i => i.RemoteTrailers?.length) ?? items[0]); items.slice(0, 7).forEach((it, n) => setTimeout(() => { if (!el.isConnected) return; fetchSoon(images.backdrop(c, it, 800)); const l = images.logo(c, it, 900); if (l) markOf(l); paintOf(c, it); }, 1400 + n * 90)); }, { rootMargin: '300px' }); o.observe(el); return () => o.disconnect(); }, [items, c, ref]);
}
/** Opens cards one at a time: a short rest on the first, quicker once you are moving along the row, and it stays open until you leave. */
function useOpener(start: string | null = null) {
  const [open, set] = useState<string | null>(start), [live, setLive] = useState(false), t = useRef(0), away = useRef(0), at = useRef({ x: -99, y: -99 }), next = useRef<string | null>(null);
  useEffect(() => { if (!live) set(start); }, [start]); // eslint-disable-line
  useEffect(() => () => { clearTimeout(t.current); clearTimeout(away.current); }, []);
  // The strip slides under a resting mouse, so only a mouse that has really moved may open another card.
  const enter = (id: string, e: React.MouseEvent) => { if (!mouse()) return; clearTimeout(away.current); const { clientX: x, clientY: y } = e; if (next.current === id || (live && open === id)) { if (open === id && next.current !== id) { clearTimeout(t.current); next.current = id; } return; } if (live && Math.hypot(x - at.current.x, y - at.current.y) < 16) return; clearTimeout(t.current); next.current = id; t.current = window.setTimeout(() => { at.current = { x: pos.x, y: pos.y }; set(id); setLive(true); }, live ? 45 : 80); };
  const leave = () => { clearTimeout(t.current); next.current = null; at.current = { x: -99, y: -99 }; away.current = window.setTimeout(() => { setLive(false); set(start); }, 260); };
  const focus = (id: string, e: React.FocusEvent) => { if ((e.target as HTMLElement).matches(':focus-visible')) { clearTimeout(away.current); set(id); setLive(true); } };
  const blur = (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) leave(); };
  return { open, live, enter, leave, focus, blur };
}
const offsets = new Map<string, number>(); // keeps each row where you left it when you come back
export function Scroller({ id, children, className, track }: { id: string; children: ReactNode; className?: string; track?: React.RefObject<HTMLDivElement | null> }) {
  const own = useRef<HTMLDivElement>(null), ref = track ?? own, loc = useLocation(), key = loc.pathname + id, [edge, setEdge] = useState({ l: false, r: false });
  const measure = useCallback(() => { const e = ref.current; if (e) setEdge(o => { const l = e.scrollLeft > 8, r = e.scrollLeft < e.scrollWidth - e.clientWidth - 8; return o.l === l && o.r === r ? o : { l, r }; }); }, [ref]);
  useLayoutEffect(() => { const e = ref.current!; e.scrollLeft = offsets.get(key) ?? 0; }, [key, ref]);
  useLayoutEffect(() => { measure(); const o = new ResizeObserver(measure); o.observe(ref.current!); return () => o.disconnect(); }, [measure, children, ref]);
  const page = (d: number) => { const e = ref.current!; e.scrollBy({ left: d * (e.clientWidth * 0.82), behavior: getPrefs().previews ? 'smooth' : 'auto' }); };
  return <div className={cx('scroller', className)}>
    <div className="track" ref={ref} onScroll={() => { offsets.set(key, ref.current!.scrollLeft); measure(); }}>{children}</div>
    {edge.l && <button className="page l" tabIndex={-1} aria-label="Scroll back" onClick={() => page(-1)}><ChevronLeft size={30} /></button>}
    {edge.r && <button className="page r" tabIndex={-1} aria-label="Scroll forward" onClick={() => page(1)}><ChevronRight size={30} /></button>}
  </div>;
}
/** A strip of posters where the one under the pointer opens and the others make room. */
export function Reel({ id, items, lead }: { id: string; items: Item[] | undefined; lead?: boolean }) {
  const first = lead && items?.length && innerWidth > 860 ? items[0].Id : null, o = useOpener(first), track = useRef<HTMLDivElement>(null), before = useRef<string | null>(first), raf = useRef(0), wrap = useRef<HTMLDivElement>(null); useReady(items, wrap, true);
  // Slide the strip along with the opening card, so it always ends up fully in view.
  useLayoutEffect(() => {
    const e = track.current, was = before.current; before.current = o.open; if (!e || !o.open || !o.live || was === o.open) return;
    const slots = [...e.children] as HTMLElement[], i = slots.findIndex(s => s.dataset.id === o.open), j = slots.findIndex(s => s.dataset.id === was), slot = slots[i]; if (!slot) return;
    const h = slot.offsetHeight, grow = h * (16 / 9) - h * (2 / 3), pad = parseFloat(getComputedStyle(e).paddingLeft), left = slot.offsetLeft - (j >= 0 && j < i ? grow : 0), rightEdge = left + h * (16 / 9), from = e.scrollLeft;
    let to = from; if (rightEdge - from > e.clientWidth - pad) to = rightEdge - e.clientWidth + pad; if (left - to < pad) to = Math.max(0, left - pad); if (Math.abs(to - from) < 2) return;
    cancelAnimationFrame(raf.current); const t0 = performance.now(), step = (t: number) => { const k = Math.min(1, (t - t0) / 300), s = 1 - (1 - k) ** 3; e.scrollLeft = from + (to - from) * s; if (k < 1) raf.current = requestAnimationFrame(step); }; raf.current = requestAnimationFrame(step);
  }, [o.open, o.live]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return <div ref={wrap} className={cx('reel', o.live && 'busy')} onMouseLeave={o.leave} onBlur={o.blur}><Scroller id={id} track={track}>{items ? items.map(it => <div key={it.Id} data-id={it.Id} className={cx('slot', o.open === it.Id && !isFolder(it) && 'open')} onMouseMove={e => o.enter(it.Id, e)} onFocus={e => o.focus(it.Id, e)}><Tile it={it} open={o.open === it.Id} live={o.live && o.open === it.Id} />{isFolder(it) && <b className="slot-name">{it.Name}</b>}</div>) : Array.from({ length: 9 }, (_, n) => <div key={n} className="slot"><div className="tile skel" /></div>)}</Scroller></div>;
}
/** The everyday poster: stays where it is, and tells you the basics when you point at it. */
export const Poster = memo(function Poster({ it, rank, n, hit }: { it: Item; rank?: number; n?: number; hit?: boolean }) {
  const qc = useQueryClient(), c = useClient(), play = usePlay(), [bad, setBad] = useState(false), [near, setNear] = useState(false), wait = useRef(0), src = images.poster(c, it, 420), folder = isFolder(it), next = useUpNext(near && it.Type === 'Series' ? it : undefined).data, target = it.Type === 'Series' ? next : it;
  useEffect(() => () => clearTimeout(wait.current), []);
  const enter = () => { setNear(true); clearTimeout(wait.current); wait.current = window.setTimeout(() => { paintOf(c, it).then(glow); fetchAhead(c, it); qc.prefetchQuery({ queryKey: ['item', it.Id], queryFn: () => c.item(it.Id), staleTime: 60_000 }); }, 90); }, leave = () => { clearTimeout(wait.current); glow(null); };
  return <div data-n={n} className={cx('slot calm', rank !== undefined && 'with-rank', hit && 'hit')} onMouseEnter={() => mouse() && enter()} onMouseLeave={leave} onFocus={e => e.target.matches(':focus-visible') && enter()} onBlur={leave}>{rank !== undefined && <span className="rank" aria-hidden="true">{rank}</span>}
    <div className="tile"><Link to={titleHref(it)} className="tile-hit" aria-label={it.Name} draggable={false} /><div className="poster"><span className="card-name" aria-hidden="true">{it.Name}</span>{!bad && <Img src={src} onFail={() => setBad(true)} />}{it.UserData?.Played && <span className="seen" title="Watched"><Check size={14} strokeWidth={3} /></span>}<ProgressBar it={it} /></div>
      {!folder && <div className="peek"><MetaLine it={it} badges={false} /><div className="peek-actions"><button className="round" aria-label={`Play ${it.Name}`} title={it.Type === 'Series' && target ? `Play ${episodeCode(target)}` : 'Play'} onClick={() => target && play(target)}><Play size={18} fill="currentColor" /></button><FavoriteButton it={it} /></div></div>}</div>{folder && <b className="slot-name">{it.Name}</b>}</div>;
});
/** An ordinary row of posters. */
export function Strip({ id, items, ranked }: { id: string; items: Item[] | undefined; ranked?: boolean }) { return <div className={cx('strip', ranked && 'ranked')}><Scroller id={id}>{items?.map((it, n) => <Poster key={it.Id} it={it} rank={ranked ? n + 1 : undefined} />) ?? Array.from({ length: 9 }, (_, n) => <div key={n} className="slot"><div className="tile skel" /></div>)}</Scroller></div>; }
export function Section({ title, more, side, children, note }: { title: ReactNode; more?: string; side?: ReactNode; note?: string; children: ReactNode }) { return <section className="row"><header><h2 className="row-title">{title}</h2>{note && <p>{note}</p>}{side}{more && <Link to={more} className="see">See all <ArrowRight size={17} /></Link>}</header>{children}</section>; }
export function Row({ title, items, lead, more }: { title: ReactNode; items: Item[] | undefined; lead?: boolean; more?: string }) { if (items && !items.length) return null; return <Section title={title} more={more}>{lead ? <Reel id={String(title)} items={items} lead /> : <Strip id={String(title)} items={items} />}</Section>; }
export function LazyRow({ id, load, min = 4, ...rest }: { id: unknown[]; load(): Promise<Item[]>; min?: number } & Omit<Parameters<typeof Row>[0], 'items'>) { const q = useQuery({ queryKey: ['row', ...id], queryFn: load, staleTime: 10 * 60_000 }); if (q.isError || (q.data && q.data.length < min)) return null; return <Row items={q.data} {...rest} />; }

/** Things in progress: a frame with the title on it, how far along you are, one click to carry on. */
export function Continue({ items }: { items: Item[] | undefined }) { if (items && !items.length) return null; return <Section title="Continue watching"><Scroller id="continue">{items?.map(i => <ResumeCard key={i.Id} it={i} />) ?? Array.from({ length: 6 }, (_, n) => <div key={n} className="card wide"><div className="card-art skel" /></div>)}</Scroller></Section>; }
function ResumeCard({ it }: { it: Item }) {
  const c = useClient(), act = useItemActions(), play = usePlay(), paint = usePaint(it, true, 'scene'), ep = it.Type === 'Episode', left = minutesLeft(it), name = ep ? it.SeriesName ?? it.Name : it.Name, art = images.thumb(c, it, 560), scene = art ?? images.backdrop(c, it, 560) ?? images.primary(c, it, 560);
  return <div className="card wide" style={paint ? vars(paint) : undefined} onMouseEnter={() => mouse() && glow(paint)} onMouseLeave={() => glow(null)} onFocus={e => e.target.matches(':focus-visible') && glow(paint)} onBlur={() => glow(null)}><button className="card-art" onClick={() => play(it)} aria-label={`Play ${name} ${episodeCode(it)}`}><span className="card-name" aria-hidden="true">{name}</span><Img src={scene} />{scene && !art && <><span className="card-shade" />{images.logo(c, it, 260) ? <Img src={images.logo(c, it, 260)} className="card-logo" /> : <span className="card-title">{name}</span>}</>}<span className="card-play"><Play size={24} fill="currentColor" /></span><ProgressBar it={it} /></button>
    <div className="card-under"><div><b>{name}</b><small>{ep ? `${episodeCode(it)} · ${left ? `${left}m left` : 'Next episode'}` : left ? `${left}m left` : it.ProductionYear}</small></div>{left > 0 && <button className="round tiny" aria-label={`Remove ${name} from Continue Watching`} title="Remove from Continue Watching" onClick={() => act.forget(it)}><X size={16} /></button>}</div></div>;
}
export function EpisodeCard({ it }: { it: Item }) { const c = useClient(), play = usePlay(); return <div className="card wide"><button className="card-art" onClick={() => play(it)} aria-label={`Play ${it.SeriesName} ${it.Name}`}><Img src={images.primary(c, it, 480) ?? images.backdrop(c, it, 480)} /><span className="card-play"><Play size={24} fill="currentColor" /></span><ProgressBar it={it} /></button><Link className="card-under" to={titleHref(it)}><div><b>{it.SeriesName}</b><small>{episodeCode(it)} · {it.Name}</small></div></Link></div>; }

/** Three big scenes side by side; each one comes alive in place. */
export function Panels({ items }: { items: Item[] | undefined }) { const o = useOpener(), ref = useRef<HTMLDivElement>(null); useReady(items, ref, true); return <div ref={ref} className="panels" onMouseLeave={o.leave} onBlur={o.blur}>{(items ?? [null, null, null]).slice(0, 3).map((it, n) => it ? <PanelTile key={it.Id} it={it} live={o.live && o.open === it.Id} dim={o.live && o.open !== it.Id} enter={e => o.enter(it.Id, e)} focus={e => o.focus(it.Id, e)} /> : <div key={n} className="panel-tile skel" />)}</div>; }
function PanelTile({ it, live, dim, enter, focus }: { it: Item; live: boolean; dim: boolean; enter(e: React.MouseEvent): void; focus(e: React.FocusEvent): void }) { const paint = usePaint(it, true, 'scene'), p = usePrefs(), [playing, setPlaying] = useState(false); useEffect(() => { if (live && paint) { glow(paint); return () => glow(null); } setPlaying(false); }, [live, paint]); return <div className={cx('panel-tile tile open', playing && 'playing', live && 'live-now', dim && 'dim')} style={paint ? vars(paint) : undefined} onMouseMove={enter} onFocus={focus}><Link to={titleHref(it)} className="tile-hit" aria-label={it.Name} /><Scene it={it} live={live && p.previews} onPlaying={setPlaying} /></div>; }

/** Wall of posters. */
export function Grid({ items, loading }: { items: Item[]; loading?: boolean }) { return <div className="grid">{items.map(it => <Poster key={it.Id} it={it} />)}{loading && Array.from({ length: 14 }, (_, n) => <div key={'s' + n} className="slot"><div className="tile skel" /></div>)}</div>; }
