import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronDown, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { pageScroll } from '../lib/host';
import { images, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { titleHref, useItem, useUpNext } from '../lib/data';
import { usePrefs } from '../lib/prefs';
import { usePageMood } from '../lib/mood';
import { focused, overlay } from '../lib/shadow';
import { LiveTrailer } from './trailer';
import { Img, cx } from './ui';
import { BigPicture, bigUrl, FavoriteButton, MetaLine, PlayButton, SoundButton, TitleArt } from './media';

/** With a remote: true while the selector is somewhere below the feature. */
function useAway(tv: boolean) { const [away, set] = useState(false); useEffect(() => { if (!tv) return set(false); const f = () => { const e = focused(); if (e) set(!!e.closest('.rows')); }; f(); const inside = overlay().getRootNode(); inside.addEventListener('focusin', f); return () => inside.removeEventListener('focusin', f); }, [tv]); return away; } // focus moving within the shadow root is only heard inside it
const HOLD = 11_000; let wasGrand = false;
/** Big opening feature. Moves through a handful of titles; each one starts to play quietly after a moment. */
export function Hero({ items, label }: { items: Item[]; label?: string }) {
  const nav = useNavigate(), { previews, tv } = usePrefs(), [i, setI] = useState(0), [moving, setMoving] = useState(false), [seen, setSeen] = useState(true), [held, setHeld] = useState(false), [part, setPart] = useState(0), ref = useRef<HTMLElement>(null), it = items[i % items.length];
  useEffect(() => { const o = new IntersectionObserver(e => setSeen(e[0].intersectionRatio > 0.45), { threshold: [0, 0.45, 1] }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  const away = useAway(tv); useEffect(() => { setMoving(false); setPart(0); }, [i, previews]); useEffect(() => { if (away) setMoving(false); }, [away]);
  useEffect(() => { if (!previews || !seen || away || moving || held || items.length < 2) return; const t = setTimeout(() => setI(x => (x + 1) % items.length), HOLD); return () => clearTimeout(t); }, [i, previews, seen, away, moving, held, items.length]);
  const next = items[(i + 1) % items.length], c = useClient(); usePageMood(it);
  // Once a trailer runs, the feature takes the whole screen and the rows wait just below it. It only changes while you are at the very top, so nothing moves under you.
  const [grand, setGrand] = useState(wasGrand); useEffect(() => { if (moving && !grand && scrollY < 40 && innerWidth > 860) { wasGrand = true; setGrand(true); } }, [moving, grand]); useEffect(() => { const page = ref.current?.closest('.page'); page?.classList.toggle('grand', grand); if (!grand) return; const t = setTimeout(() => page?.classList.add('bare'), 1100); return () => { clearTimeout(t); page?.classList.remove('bare'); }; }, [grand]);
  const jump = (n: number) => { setI(n); setPart(0); };
  return <section className="hero" ref={ref} aria-roledescription="carousel" aria-label="Featured">
    <HeroArt key={it.Id} it={it} seen={seen} away={away} onMoving={() => setMoving(true)} onTime={setPart} onEnd={() => jump((i + 1) % items.length)} />
    <link rel="prefetch" as="image" href={bigUrl(c, next) ?? undefined} />
    <HeroText key={'t' + it.Id} it={it} label={label} moving={moving} hold={setHeld} />
    {tv && <Stage name={it.Name} open={() => nav(titleHref(it))} turn={d => jump((i + d + items.length) % items.length)} many={items.length > 1} />}
    {items.length > 1 && <UpNext items={items} at={i % items.length} part={part} timed={previews && seen && !away && !moving && !held} onPick={jump} sound={moving} />}{grand && <Below />}
  </section>;
}
/** With a remote, the whole feature is one thing: left and right change the film, down brings its buttons. */
function Stage({ name, open, turn, many }: { name: string; open(): void; turn(d: number): void; many: boolean }) {
  const b = useRef<HTMLButtonElement>(null), last = useRef(turn); last.current = turn; useEffect(() => { const e = b.current!, f = (x: Event) => last.current((x as CustomEvent<number>).detail); e.addEventListener('dorf:turn', f); return () => e.removeEventListener('dorf:turn', f); }, []);
  return <button ref={b} className="stage" aria-label={`Featured: ${name}`} onClick={open}>{many && <><ChevronLeft size={44} /><ChevronRight size={44} /></>}</button>;
}
/** Names what is below, and takes you there. */
function Below() { const go = () => { const h = innerHeight - 76, t0 = performance.now(), y = scrollY, step = (t: number) => { const k = Math.min(1, (t - t0) / 620), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; pageScroll(y + (h - y) * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }; return <button className="below" onClick={go}><span>Scroll for more</span><ChevronDown size={22} /></button>; }
/** What is on now and what follows, in the titles' own artwork. The frame around the current one draws itself as its trailer plays. */
function UpNext({ items, at, part, timed, onPick, sound }: { items: Item[]; at: number; part: number; timed: boolean; onPick(n: number): void; sound: boolean }) {
  const c = useClient();
  return <div className="upnext"><div className="upnext-head"><span>Up next: {items[(at + 1) % items.length].Name}</span>{sound && <SoundButton />}</div><div className="upnext-list">{items.map((x, n) => <button key={x.Id} aria-label={`Show ${x.Name}`} aria-current={n === at} title={x.Name} onClick={() => onPick(n)}><span><Img src={images.thumb(c, x, 320) ?? images.backdrop(c, x, 320)} eager /></span>{n === at && <svg aria-hidden="true"><rect pathLength={100} /><rect pathLength={100} className={cx('run', timed && 'timed')} style={timed ? { animationDuration: HOLD + 'ms' } : { strokeDashoffset: 100 - part * 100 }} /></svg>}</button>)}</div></div>;
}
function HeroArt({ it, seen, away, onMoving, onEnd, onTime }: { it: Item; seen: boolean; away: boolean; onMoving(): void; onEnd(): void; onTime(part: number): void }) {
  const p = usePrefs(), [go, setGo] = useState(false);
  useEffect(() => { setGo(false); if (away || !p.previews || innerWidth < 900) return; const t = setTimeout(() => setGo(true), 500); return () => clearTimeout(t); }, [p.previews, away]);
  return <div className="hero-art"><BigPicture it={it} />{go && !away && <LiveTrailer big it={it} sound={p.previewSound} active={seen} onPlay={on => on && onMoving()} onEnd={onEnd} onTime={onTime} />}<div className="hero-shade" /></div>;
}
function HeroText({ it, label, moving, hold }: { it: Item; label?: string; moving: boolean; hold(on: boolean): void }) {
  const next = useUpNext(it).data, target = it.Type === 'Series' ? next : it, full = useItem(it.Id).data ?? it;
  return <div className={cx('hero-text', moving && 'moving')} onMouseEnter={() => hold(true)} onMouseLeave={() => hold(false)} onFocus={() => hold(true)} onBlur={() => hold(false)}>
    {label && <p className="hero-label">{label}</p>}<TitleArt it={it} width={900} as="h1" /><MetaLine it={full} ends={it.Type !== 'Series'} />
    <p className="hero-plot">{it.Overview}</p>
    <div className="actions"><PlayButton it={it} target={target} />
      <Link className="btn soft" to={titleHref(it)}><Info size={21} />More info</Link><FavoriteButton it={full} /></div>
  </div>;
}
