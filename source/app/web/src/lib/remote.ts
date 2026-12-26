// TV mode: everything reachable with four arrows, OK and Back. Works with a keyboard, and with TV remotes that act like one.
import { useEffect } from 'react';
import { pageScroll, toPath } from './host';
import { getPrefs, onPrefs } from './prefs';
import { focused, overlay } from './shadow';

type Dir = 'up' | 'down' | 'left' | 'right';
export type Press = Dir | 'ok' | 'back' | 'play' | 'other';
const KEYS: Record<string, Press> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', NumpadEnter: 'ok', Select: 'ok', Escape: 'back', Backspace: 'back', BrowserBack: 'back', GoBack: 'back', XF86Back: 'back', MediaPlayPause: 'play', MediaPlay: 'play', MediaPause: 'play' };
const CODES: Record<number, Press> = { 10009: 'back', 461: 'back', 415: 'play', 19: 'play', 10252: 'play' }; // Samsung and LG remotes
export const isTv = () => getPrefs().tv;

/** While a film is on, it decides first what a press means. */
let film: ((k: Press) => boolean) | null = null; export const setFilmKeys = (f: typeof film) => { film = f; };
const root = () => overlay().getRootNode() as ShadowRoot, all = <T extends HTMLElement>(sel: string, from: ParentNode = root()) => [...from.querySelectorAll<T>(sel)];
const REACH = 'a[href], button:not(:disabled), input, [role=slider][tabindex]';
// On a card there is one thing to land on: the card. Its small mouse buttons are skipped.
const SKIP = '[tabindex="-1"], .scene-actions *, .peek-actions *, .card-under .round, .page.l, .page.r, .ep-head .round, .ctl-touch *, .ctl-vol input, .see, .upnext *, .below';
const seen = (e: HTMLElement) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
function scope(): HTMLElement | ShadowRoot { return all('.dialog').pop() ?? all('.pop').pop() ?? all('.ctl')[0] ?? root(); }
const stops = () => all(REACH, scope()).filter(e => !e.matches(SKIP) && seen(e));
/** The nearest thing in that direction, preferring what lines up over what is merely close. */
function toward(from: HTMLElement, dir: Dir) {
  const a = from.getBoundingClientRect(), sideways = dir === 'left' || dir === 'right', track = from.closest('.track, .shelf-list, .moods, .season-tabs, .keys'); let best: HTMLElement | null = null, score = Infinity, menu: HTMLElement | null = null; const part = sideways ? null : from.closest('.set-body, .settings > nav'), inMenu = !!from.closest('.nav');
  for (const e of stops()) {
    if (!inMenu && e.closest('.nav')) { if (dir === 'up' && (!menu || e.matches('.active'))) menu = e; continue; } // the floating menu is only reached from the very top
    if (part && !part.contains(e)) continue; if (e === from || from.contains(e) || (dir !== 'right' && e.matches('.letters'))) continue; const b = e.getBoundingClientRect(), gap = dir === 'right' ? b.left - a.left : dir === 'left' ? a.left - b.left : dir === 'down' ? b.top - a.top : a.top - b.top; if (gap < 6) continue;
    const over = sideways ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    if (sideways && over < Math.min(a.height, b.height) * 0.3) continue; if (sideways && track && !track.contains(e)) continue; // a row ends where it ends
    if (!sideways && Math.max(dir === 'down' ? b.top - a.bottom : a.top - b.bottom, 0) === 0 && over > 0 && gap < a.height * 0.5) continue;
    const edge = sideways ? Math.max(0, gap - a.width) : Math.max(0, dir === 'down' ? b.top - a.bottom : a.top - b.bottom), off = sideways ? Math.abs((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2) : over > 0 ? Math.abs(b.left - a.left) * 0.12 : Math.max(a.left - b.right, b.left - a.right) * 0.6 + 40, s = edge + off;
    if (s < score) { score = s; best = e; }
  }
  return best ?? menu;
}
// ---------- moving the view ----------
let raf = 0; const slides = new WeakMap<HTMLElement, number>();
function glide(get: () => number, set: (x: number) => void, to: number, hold: (n: number) => void) { const from = get(), t0 = performance.now(), ms = getPrefs().previews ? 300 : 1, step = (t: number) => { const k = Math.min(1, (t - t0) / ms); set(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) hold(requestAnimationFrame(step)); }; hold(requestAnimationFrame(step)); }
function reveal(e: HTMLElement) {
  const line = e.closest<HTMLElement>('.track, .shelf-list, .moods, .season-tabs'); if (line && !e.closest('.reel')) { const slot = e.closest<HTMLElement>('.slot, .card, .person') ?? e, a = slot.getBoundingClientRect(), b = line.getBoundingClientRect(), pad = b.width * 0.09, d = a.left < b.left + pad ? a.left - b.left - pad : a.right > b.right - pad ? a.right - b.right + pad : 0; if (d) { cancelAnimationFrame(slides.get(line) ?? 0); glide(() => line.scrollLeft, x => { line.scrollLeft = x; }, line.scrollLeft + d, n => slides.set(line, n)); } }
  if (e.closest('.player, .dialog, .pop, .nav, .settings > nav')) { if (e.closest('.nav')) { cancelAnimationFrame(raf); glide(() => scrollY, pageScroll, 0, n => { raf = n; }); } else e.scrollIntoView({ block: 'nearest' }); return; }
  const hero = e.closest('.hero'), row = e.closest<HTMLElement>('.grid .slot, .ep, .row, .genre'), b = (row ?? e).getBoundingClientRect(), tall = b.height > innerHeight * 0.8, y = hero ? 0 : scrollY + (tall ? e.getBoundingClientRect().top : b.top) - innerHeight * (row?.matches('.row') && !tall ? 0.16 : 0.24);
  cancelAnimationFrame(raf); glide(() => scrollY, pageScroll, Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight)), n => { raf = n; });
}
export function land(e: HTMLElement | null | undefined, keep = true) { if (!e) return false; e.focus({ preventScroll: true }); if (e.matches('.letters')) return true; reveal(e); if (keep && !e.closest('.nav, .player, .dialog, .pop')) places.set(here(), { name: nameOf(e), row: rowOf(e) }); return true; }

// ---------- remembering your place ----------
const places = new Map<string, { name: string; row: string }>(), nameOf = (e: HTMLElement) => e.getAttribute('aria-label') || e.textContent || '', rowOf = (e: HTMLElement) => e.closest('.row')?.querySelector('h2')?.textContent ?? '', here = () => (toPath(location.hash) ?? '').split('?')[0];
const first = () => all('.stage')[0] ?? all('.hero .btn.accent:not(:disabled)')[0] ?? all('main .keys button')[0] ?? all('.settings > nav a.active')[0] ?? (all('.hero').length ? undefined : all('main .tile-hit, main .card-art, main .ask button')[0] ?? stops().find(e => !e.closest('.nav')));
export function useArrival(path: string) { const page = path.split('?')[0]; useEffect(() => { if (!isTv()) return; const want = places.get(page); let n = 0; const t = setInterval(() => { const back = want && stops().find(e => nameOf(e) === want.name && rowOf(e) === want.row), hit = back || (!want || n > 32 ? first() : null); if (hit) { land(hit, !!back || !want); clearInterval(t); } else if (++n > 50) clearInterval(t); }, 100); return () => clearInterval(t); }, [page]); }

const LANES = '.track, .panels, [role=tablist]', lastIn = new WeakMap<Element, HTMLElement>();
/** Going down starts the next row at its left edge; going back up returns to where you were in it. Sliders open on what is chosen, and choose as you move. */
function arrive(from: HTMLElement, to: HTMLElement, k: Dir) {
  const lane = to.closest(LANES), old = from.closest(LANES); if (old) lastIn.set(old, from);
  if (lane && lane !== old && (k === 'up' || k === 'down')) {
    if (lane.matches('[role=tablist]')) to = lane.querySelector<HTMLElement>('[aria-selected=true]') ?? to;
    else { const own = [...lane.querySelectorAll<HTMLElement>(REACH)].filter(e => !e.matches(SKIP) && seen(e)), was = lastIn.get(lane); if (k === 'up' && was?.isConnected) to = was; else if (own[0]) { to = own[0]; if (lane.matches('.track')) { cancelAnimationFrame(slides.get(lane as HTMLElement) ?? 0); lane.scrollLeft = 0; } } }
  }
  land(to); if (lane === old && to.matches('[role=tab]') && to.getAttribute('aria-selected') !== 'true') to.click();
}
function press(k: Press, e: KeyboardEvent): boolean {
  const at = focused(), typing = at instanceof HTMLInputElement && at.type !== 'range';
  if (typing && (k === 'left' || k === 'right' || (k === 'back' && e.key === 'Backspace' && at.value))) return false;
  if (film?.(k)) return true;
  if (k === 'back') { const x = all('.dialog-x').pop(); if (x) { x.click(); return true; } if (all('.pop').length) { const b = all('[aria-expanded=true]').pop(); b?.click(); setTimeout(() => land(b), 30); return true; } const whole = !all('.player').length && all('[data-all]')[0]; if (whole) { whole.click(); setTimeout(() => land(all('.wall .tile-hit')[0] ?? first()), 120); return true; } if (all('.player').length || here() !== '/') { history.back(); return true; } land(first() ?? stops()[0]); return true; }
  if (at?.matches('.stage')) { if (k === 'left' || k === 'right') { at.dispatchEvent(new CustomEvent('dorf:turn', { detail: k === 'left' ? -1 : 1 })); return true; } if (k === 'down') { const b = all('.hero .actions .btn.accent')[0]; if (b) { b.focus({ preventScroll: true }); return true; } } if (k === 'up') return land(all('.nav nav a.active, .nav nav a')[0]); }
  // The A-Z slider: up and down change the letter, left or OK goes into its titles.
  if (at?.matches('.letters') && k !== 'play' && k !== 'other') { cancelAnimationFrame(raf); if (k !== 'right') at.dispatchEvent(new CustomEvent('dorf:letter', { detail: k === 'up' ? -1 : k === 'down' ? 1 : 0 })); return true; }
  if (k === 'up' && at?.closest('.hero:not(.top) .actions')) return land(all('.stage')[0]);
  if (k === 'down' && at?.closest('.nav') && all('.stage')[0]) return land(all('.stage')[0]);
  if (k === 'up' || k === 'down' || k === 'left' || k === 'right') { if (!at || !seen(at)) return land(first() ?? stops()[0]); const to = toward(at, k); if (to) arrive(at, to, k); return true; }
  return false;
}
let ready = false;
export function startRemote(host: HTMLElement) {
  if (ready) return; ready = true; const show = () => host.classList.toggle('tv', isTv()); onPrefs(show); show();
  addEventListener('keydown', e => {
    if (!isTv() || e.ctrlKey || e.metaKey || e.altKey || !/dorf-(on|player)/.test(document.documentElement.className) || document.querySelector('.dialogContainer .dialog.opened, .actionSheet.opened')) return;
    const k = KEYS[e.key] ?? CODES[e.keyCode]; if (!k) return; host.classList.add('keys-on');
    // OK on a focused control is an ordinary click; Jellyfin's own shortcuts underneath must not act on it as well.
    const done = press(k, e); if (done) e.preventDefault(); if (done || k === 'ok') e.stopImmediatePropagation();
  }, true);
  addEventListener('mousemove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) host.classList.remove('keys-on'); }, { passive: true });
}
