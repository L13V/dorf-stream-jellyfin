import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Item } from '@dorf/core';
import { useCompanion } from '../lib/data';
import { useOpening, useVideoPage } from '../lib/player';
import { useClient } from '../lib/session';
import { overlay } from '../lib/shadow';
import { cx } from './ui';

/** Proper trailers before teasers, TV spots and clips. */
const rank = (n = '') => (/official.*trailer|trailer.*official|main trailer/i.test(n) ? 0 : /trailer/i.test(n) ? 1 : 3) + (/teaser|spot|clip|review|now playing|tickets|featurette|behind|\bimax\b|anniversary|re-?release|recap/i.test(n) ? 4 : 0);
const tubeId = (u: string) => /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(u)?.[1];
const tubesOf = (it: Item) => [...new Set([...(it.RemoteTrailers ?? [])].sort((a, b) => rank(a.Name) - rank(b.Name)).map(t => tubeId(t.Url)).filter((x): x is string => !!x))].slice(0, 5);
const HOST = 'https://www.youtube-nocookie.com', SKIP = 7; // most trailers open with a rating card
const canMove = 'moveBefore' in Element.prototype;

/** How far each trailer got, so coming back to one carries on instead of starting over. */
const left = new Map<string, number>();
interface Ears { play(): void; fail(): void; end(): void; time(part: number): void }
/**
 * One YouTube player that is started once and then handed from card to card.
 * A warm player changes trailer in about a quarter of a second; a new one needs one to two seconds.
 */
class Player {
  frame = document.createElement('iframe'); ears: Ears | null = null; private want = ''; private now = ''; private up = false; private open = false; private length = 0; private queue: string[] = []; private late = 0; private from = SKIP;
  constructor(first: string, public w: number, public h: number, auto: boolean) {
    const f = this.frame; f.width = String(w); f.height = String(h); f.allow = 'autoplay; encrypted-media'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.tabIndex = -1; f.title = 'Trailer';
    f.src = `${HOST}/embed/${first}?autoplay=${auto ? 1 : 0}&mute=1&controls=0&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&start=${SKIP}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    if (auto) { this.want = first; this.now = first; this.guard(); }
    const hello = setInterval(() => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), HOST), 150);
    addEventListener('message', e => {
      if (e.source !== f.contentWindow) return; let d: { event?: string; info?: { playerState?: number; currentTime?: number; duration?: number; videoData?: { video_id?: string } } }; try { d = JSON.parse(e.data); } catch { return; }
      if (!this.open) { this.open = true; clearInterval(hello); this.queue.forEach(m => f.contentWindow?.postMessage(m, HOST)); this.queue = []; }
      if (!this.want) return; if (d.event === 'onError') return this.fail(); const i = d.info; if (!i || typeof i !== 'object') return;
      if (i.videoData?.video_id) this.now = i.videoData.video_id; if (this.now !== this.want) return; if (i.duration) this.length = i.duration;
      if (i.playerState === 0 && this.up) { left.delete(this.want); }
      if (i.playerState === 0 && this.up) return this.ears?.end(); if (i.currentTime === undefined) return; if (this.up) left.set(this.want, i.currentTime);
      if (!this.up && i.currentTime > this.from + 0.05) { this.up = true; clearTimeout(this.late); this.ears?.play(); } if (this.up && this.length) this.ears?.time(i.currentTime / this.length);
    });
  }
  private guard() { clearTimeout(this.late); this.late = window.setTimeout(() => { if (!this.up) this.fail(); }, 8000); }
  private fail() { clearTimeout(this.late); this.want = ''; this.ears?.fail(); }
  say(func: string, args: unknown[] = []) { const m = JSON.stringify({ event: 'command', func, args }); if (this.open) this.frame.contentWindow?.postMessage(m, HOST); else this.queue = [...this.queue.filter(q => JSON.parse(q).func !== func), m]; }
  show(id: string) { this.up = false; this.length = 0; if (this.want === id && this.now === id) return; this.want = id; this.from = left.get(id) ?? SKIP; this.say('loadVideoById', [{ videoId: id, startSeconds: this.from }]); this.guard(); }
  rest() { this.ears = null; this.want = ''; this.up = false; clearTimeout(this.late); this.say('stopVideo'); this.say('mute'); }
}
const pool = new Map<string, Player>(); let garage: HTMLElement | null = null;
const parking = () => { if (!garage?.isConnected) { garage = document.createElement('div'); garage.className = 'garage'; overlay().append(garage); } return garage; };
/** Gets the shared card player running before it is needed. */
export function warmUp(it: Item) { if (!canMove || pool.has('card')) return; const id = tubesOf(it)[0]; if (!id) return; const p = new Player(id, 1280, 720, false); pool.set('card', p); parking().append(p.frame); }

/**
 * The title's real trailer, playing quietly with nothing around it.
 * A trailer file in the library comes first, then a short clip the plugin cut from the film itself,
 * then the trailers its metadata lists, one after another until one plays.
 */
type Live = { it: Item; sound: boolean; active?: boolean; big?: boolean; onPlay?(on: boolean): void; onEnd?(): void; onTime?(part: number): void };
/** Nothing plays behind a film: pressing Play ends every trailer, picture and sound, at once. */
export function LiveTrailer(p: Live) { const film = useVideoPage(), opening = useOpening(); return film || opening ? null : <Trailing {...p} />; }
function Trailing({ it, sound, active = true, big, onPlay, onEnd, onTime }: Live) {
  const c = useClient(), plugin = useCompanion(), local = useQuery({ queryKey: ['local-trailers', it.Id], enabled: !!it.LocalTrailerCount, staleTime: Infinity, queryFn: () => c.localTrailers(it.Id) }), [step, setStep] = useState(0), [on, setOn] = useState(false);
  useEffect(() => { onPlay?.(on); }, [on]); // eslint-disable-line
  if (it.LocalTrailerCount && local.isPending) return null;
  const files = (local.data ?? []).map(t => c.url(`/Videos/${t.Id}/stream`, { Static: true, ApiKey: c.session?.token })), clip = plugin?.previews ? [c.url(`/DorfStream/Preview/${it.Id}`, { ApiKey: c.session?.token })] : [], list = plugin?.trailers === false ? [] : [...files.map(f => ({ f, y: '' })), ...clip.map(f => ({ f, y: '' })), ...(plugin?.youtube === false ? [] : tubesOf(it)).map(y => ({ f: '', y }))], now = list[step]; if (!now) return null;
  const next = () => { setOn(false); setStep(s => s + 1); }, end = () => { setOn(false); onEnd?.(); }, hear = { sound, active, onPlay: () => setOn(true), onFail: next, onEnd: end, onTime };
  return <div className={cx('live', on && 'on', big && 'big')}>{now.f ? <FilePlayer key={now.f} src={now.f} onEndUsed={!!onEnd} {...hear} /> : <Tube key="tube" id={now.y} big={big} {...hear} />}</div>;
}
interface P { sound: boolean; active: boolean; onPlay(): void; onFail(): void; onEnd(): void; onTime?(part: number): void }
function FilePlayer({ src, onEndUsed, sound, active, onPlay, onFail, onEnd, onTime }: P & { src: string; onEndUsed: boolean }) { const r = useRef<HTMLVideoElement>(null); useEffect(() => { if (r.current) r.current.muted = !sound; }, [sound]); useEffect(() => { if (active) r.current?.play().catch(() => {}); else r.current?.pause(); }, [active]); return <video ref={r} src={src} muted autoPlay playsInline loop={!onEndUsed} tabIndex={-1} aria-hidden="true" onPlaying={onPlay} onTimeUpdate={e => onTime?.(e.currentTarget.currentTime / (e.currentTarget.duration || 1))} onError={onFail} onEnded={onEnd} />; }
function Tube({ id, big, sound, active, onPlay, onFail, onEnd, onTime }: P & { id: string; big?: boolean }) {
  const box = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), said = useRef({ onPlay, onFail, onEnd, onTime }), [playing, setPlaying] = useState(false); said.current = { onPlay, onFail, onEnd, onTime };
  useLayoutEffect(() => {
    const el = box.current!, key = big ? 'hero' : 'card', size = big ? [1920, 1080] : [1280, 720]; let p = canMove ? pool.get(key) : undefined;
    if (!p) { p = new Player(id, size[0], size[1], true); el.append(p.frame); if (canMove) pool.set(key, p); } else (el as unknown as { moveBefore(n: Node, r: Node | null): void }).moveBefore(p.frame, null);
    player.current = p; const me: Ears = { play: () => { setPlaying(true); said.current.onPlay(); }, fail: () => said.current.onFail(), end: () => said.current.onEnd(), time: x => said.current.onTime?.(x) }; p.ears = me;
    // Drawn large and shrunk, a little oversized, so black bars and player labels fall outside the frame.
    const o = new ResizeObserver(([e]) => { const k = Math.max(e.contentRect.width / size[0], e.contentRect.height / size[1]) * 1.34; p!.frame.style.transform = `translate(-50%, -50%) scale(${k})`; }); o.observe(el);
    return () => { o.disconnect(); if (p!.ears !== me) return; p!.rest(); if (canMove) (parking() as unknown as { moveBefore(n: Node, r: Node | null): void }).moveBefore(p!.frame, null); };
  }, [big]); // eslint-disable-line
  useLayoutEffect(() => { setPlaying(false); player.current?.show(id); }, [id]);
  // Only speak to the player when something changes: every command makes it flash an icon.
  const was = useRef({ sound: false, active: true });
  useEffect(() => { if (!playing) { was.current = { sound: false, active: true }; return; } const want = sound && navigator.userActivation?.hasBeenActive !== false; if (want !== was.current.sound) { was.current.sound = want; if (want) { player.current?.say('unMute'); player.current?.say('setVolume', [55]); } else player.current?.say('mute'); } if (active !== was.current.active) { was.current.active = active; player.current?.say(active ? 'playVideo' : 'pauseVideo'); } }, [sound, active, playing]);
  return <div className="tube" ref={box} aria-hidden="true" />;
}
