import { useEffect, useState } from 'react';
import { images, type Item, type JellyfinClient } from '@dorf/core';
import { useClient } from './session';
// Colour for the whole interface, taken from the artwork on screen.
export interface Paint { h: number; h2: number; grey: boolean; light: number; url: string; /** The picture itself, very small. */ small?: HTMLCanvasElement }
const BRAND: Paint = { h: 248, h2: 338, grey: true, light: 0, url: '' }, known = new Map<string, Promise<Paint>>();

function read(url: string): Promise<Paint> {
  return new Promise(done => {
    const im = new Image(); im.onerror = () => done(BRAND); let lum = 0;
    im.onload = () => { try {
      const small = document.createElement('canvas'); small.width = 64; small.height = Math.max(8, Math.round(64 * im.naturalHeight / im.naturalWidth)); small.getContext('2d', { willReadFrequently: true })!.drawImage(im, 0, 0, small.width, small.height);
      const n = 36, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0 })); let all = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), c = mx - mn, l = (mx + mn) / 2; lum += 0.2126 * r + 0.7152 * gr + 0.0722 * b; if (c < 0.09 || l < 0.08 || l > 0.94) continue; let h = mx === r ? ((gr - b) / c) % 6 : mx === gr ? (b - r) / c + 2 : (r - gr) / c + 4; h = (h * 60 + 360) % 360; const skin = h > 12 && h < 42 && c < 0.45 ? 0.35 : 1, w = c * c * skin * (1 - Math.abs(l - 0.5)), q = bins[Math.floor(h / 15) % 24]; q.w += w; q.x += Math.cos(h * Math.PI / 180) * w; q.y += Math.sin(h * Math.PI / 180) * w; all += w; }
      lum /= n * n; if (all < 6) return done({ ...BRAND, light: lum, url, small });
      const hue = (q: { x: number; y: number }) => (Math.atan2(q.y, q.x) * 180 / Math.PI + 360) % 360, by = [...bins].sort((a, b) => b.w - a.w), h = hue(by[0]), far = by.slice(1).find(q => q.w > by[0].w * 0.12 && Math.abs(((hue(q) - h + 540) % 360) - 180) > 38);
      done({ h, h2: far ? hue(far) : (h + (h > 180 ? 48 : -48) + 360) % 360, grey: false, light: lum, url, small });
    } catch { done(BRAND); } };
    im.src = url;
  });
}
export function paintOf(c: JellyfinClient, it: Item, from: 'scene' | 'poster' = 'scene') { const url = from === 'scene' ? images.backdrop(c, it, 160) ?? images.poster(c, it, 160) : images.poster(c, it, 160) ?? images.backdrop(c, it, 160); if (!url) return Promise.resolve(BRAND); if (!known.has(url)) known.set(url, read(url)); return known.get(url)!; }
const calm = (h: number) => (h > 26 && h < 100 ? 0.55 : h >= 100 && h < 165 ? 0.66 : 1); // yellow-greens turn muddy when dark, so they get less strength
export const vars = (p: Paint): React.CSSProperties => ({ '--accent': `hsl(${p.h} ${p.grey ? 82 : 74}% ${p.grey ? 74 : 67}%)`, '--ink': `hsl(${p.h} 70% 9%)`, '--tone': `hsl(${p.h} ${52 * calm(p.h)}% 12%)` } as React.CSSProperties);
/** The artwork far out of focus, as a small picture that is only stretched. A live blur over the whole window has to be worked out again by the graphics chip all the time. */
const skies = new Map<string, HTMLCanvasElement>();
function blurred(p: Paint) {
  const had = skies.get(p.url); if (had) return had; const { width: W, height: H } = p.small!, g0 = p.small!.getContext('2d')!, px = g0.getImageData(0, 0, W, H), d = px.data, t = new Float32Array(d.length), R = 2, k = Math.min(0.62, Math.max(0.1, 0.085 / Math.max(p.light, 0.05)));
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let i = -R; i <= R; i++) s += d[(Math.min(H - 1, Math.max(0, y + dy * i)) * W + Math.min(W - 1, Math.max(0, x + dx * i))) * 4 + c]; t[(y * W + x) * 4 + c] = s / (2 * R + 1); } for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = t[i]; }
  for (let i = 0; i < d.length; i += 4) { const m = 0.213 * d[i] + 0.715 * d[i + 1] + 0.072 * d[i + 2]; for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, m + (d[i + c] - m) * 1.5)) * k; d[i + 3] = 255; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d')!.putImageData(px, 0, 0); if (skies.size > 60) skies.delete(skies.keys().next().value!); skies.set(p.url, cv); return cv;
}
let host: HTMLElement | null = null; let base = BRAND, sky: HTMLElement | null = null, shown = '-', back = 0;
export function moodHost(el: HTMLElement) { host = el; try { CSS.registerProperty({ name: '--cut', syntax: '<percentage>', inherits: true, initialValue: '44%' }); CSS.registerProperty({ name: '--bg', syntax: '<color>', inherits: true, initialValue: '#0a0a0f' }); } catch { /* colours change without a fade */ } apply(BRAND, true); }
export const skyRef = (el: HTMLElement | null) => { sky = el; shown = '-'; if (el) paintSky(base); };
/** The film in focus, out of focus: its own artwork, blurred far back and held to the same low brightness whatever the picture. */
function paintSky(p: Paint) {
  if (!sky || shown === p.url) return; shown = p.url; const old = [...sky.children] as HTMLElement[], d = document.createElement(p.small ? 'canvas' : 'div');
  if (p.small) { const from = blurred(p), cv = d as HTMLCanvasElement; cv.width = from.width; cv.height = from.height; cv.getContext('2d')!.drawImage(from, 0, 0); } else d.className = 'plain';
  sky.append(d); requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('on'))); setTimeout(() => old.forEach(x => x.remove()), 900);
}
/** Colours the page's own parts are only changed with the page (`whole`): every element looks at them, so each change has the browser go through all of it. A card under the mouse only changes the background. */
function apply(p: Paint, whole: boolean) { paintSky(p); if (!host || !whole) return; host.style.setProperty('--bg', `hsl(${p.h} ${30 * calm(p.h)}% 5.5%)`); for (const [k, v] of Object.entries(vars(p))) host.style.setProperty(k, String(v)); }
/** The page itself takes this title's colours. */
export function usePageMood(it: Item | undefined | null) { const c = useClient(); useEffect(() => { let live = true; if (it) paintOf(c, it).then(p => { if (live) { base = p; apply(p, true); } }); else { base = BRAND; apply(BRAND, true); } return () => { live = false; }; }, [it?.Id]); } // eslint-disable-line
/** The background follows the card under the mouse, and drifts back when you leave. */
export const glow = (p: Paint | null) => { clearTimeout(back); back = window.setTimeout(() => apply(p ?? base, false), p ? 90 : 350); };
export function usePaint(it: Item, on = true, from: 'scene' | 'poster' = 'scene') { const c = useClient(), [p, set] = useState<Paint | null>(null); useEffect(() => { let live = true; if (on) paintOf(c, it, from).then(x => live && set(x)); return () => { live = false; }; }, [it.Id, on]); return p; } // eslint-disable-line
