import { useEffect, useState } from 'react';
import { images, type Item, type JellyfinClient } from '@dorf/core';
import { useClient } from './session';
// Colour for the whole interface, taken from the artwork on screen.
export interface Paint { h: number; h2: number; grey: boolean; light: number; url: string }
const BRAND: Paint = { h: 248, h2: 338, grey: true, light: 0, url: '' }, known = new Map<string, Promise<Paint>>();

function read(url: string): Promise<Paint> {
  return new Promise(done => {
    const im = new Image(); im.onerror = () => done(BRAND); let lum = 0;
    im.onload = () => { try {
      const n = 36, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0 })); let all = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), c = mx - mn, l = (mx + mn) / 2; lum += 0.2126 * r + 0.7152 * gr + 0.0722 * b; if (c < 0.09 || l < 0.08 || l > 0.94) continue; let h = mx === r ? ((gr - b) / c) % 6 : mx === gr ? (b - r) / c + 2 : (r - gr) / c + 4; h = (h * 60 + 360) % 360; const skin = h > 12 && h < 42 && c < 0.45 ? 0.35 : 1, w = c * c * skin * (1 - Math.abs(l - 0.5)), q = bins[Math.floor(h / 15) % 24]; q.w += w; q.x += Math.cos(h * Math.PI / 180) * w; q.y += Math.sin(h * Math.PI / 180) * w; all += w; }
      lum /= n * n; if (all < 6) return done({ ...BRAND, light: lum, url });
      const hue = (q: { x: number; y: number }) => (Math.atan2(q.y, q.x) * 180 / Math.PI + 360) % 360, by = [...bins].sort((a, b) => b.w - a.w), h = hue(by[0]), far = by.slice(1).find(q => q.w > by[0].w * 0.12 && Math.abs(((hue(q) - h + 540) % 360) - 180) > 38);
      done({ h, h2: far ? hue(far) : (h + (h > 180 ? 48 : -48) + 360) % 360, grey: false, light: lum, url });
    } catch { done(BRAND); } };
    im.src = url;
  });
}
export function paintOf(c: JellyfinClient, it: Item, from: 'scene' | 'poster' = 'scene') { const url = from === 'scene' ? images.backdrop(c, it, 160) ?? images.poster(c, it, 160) : images.poster(c, it, 160) ?? images.backdrop(c, it, 160); if (!url) return Promise.resolve(BRAND); if (!known.has(url)) known.set(url, read(url)); return known.get(url)!; }
const calm = (h: number) => (h > 26 && h < 100 ? 0.55 : h >= 100 && h < 165 ? 0.66 : 1); // yellow-greens turn muddy when dark, so they get less strength
export const vars = (p: Paint): React.CSSProperties => ({ '--accent': `hsl(${p.h} ${p.grey ? 82 : 74}% ${p.grey ? 74 : 67}%)`, '--ink': `hsl(${p.h} 70% 9%)`, '--tone': `hsl(${p.h} ${52 * calm(p.h)}% 12%)` } as React.CSSProperties);
let host: HTMLElement | null = null; let base = BRAND, sky: HTMLElement | null = null, shown = '-', back = 0;
export function moodHost(el: HTMLElement) { host = el; try { CSS.registerProperty({ name: '--cut', syntax: '<percentage>', inherits: true, initialValue: '44%' }); CSS.registerProperty({ name: '--bg', syntax: '<color>', inherits: true, initialValue: '#0a0a0f' }); } catch { /* colours change without a fade */ } apply(BRAND, true); }
export const skyRef = (el: HTMLElement | null) => { sky = el; shown = '-'; if (el) paintSky(base); };
/** The film in focus, out of focus: its own artwork, blurred far back and held to the same low brightness whatever the picture. */
function paintSky(p: Paint) {
  if (!sky || shown === p.url) return; shown = p.url; const old = [...sky.children] as HTMLElement[], d = document.createElement('div');
  if (p.url) { d.style.backgroundImage = `url("${p.url}")`; d.style.setProperty('--dim', String(Math.min(0.62, Math.max(0.1, 0.085 / Math.max(p.light, 0.05))))); } else d.className = 'plain';
  sky.append(d); requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('on'))); setTimeout(() => old.forEach(x => x.remove()), 900);
}
function apply(p: Paint, whole: boolean) { paintSky(p); if (!host) return; host.style.setProperty('--bg', `hsl(${p.h} ${30 * calm(p.h)}% 5.5%)`); if (whole) for (const [k, v] of Object.entries(vars(p))) host.style.setProperty(k, String(v)); }
/** The page itself takes this title's colours. */
export function usePageMood(it: Item | undefined | null) { const c = useClient(); useEffect(() => { let live = true; if (it) paintOf(c, it).then(p => { if (live) { base = p; apply(p, true); } }); else { base = BRAND; apply(BRAND, true); } return () => { live = false; }; }, [it?.Id]); } // eslint-disable-line
/** The background follows the card under the mouse, and drifts back when you leave. */
export const glow = (p: Paint | null) => { clearTimeout(back); if (p) apply(p, false); else back = window.setTimeout(() => apply(base, false), 350); };
export function usePaint(it: Item, on = true, from: 'scene' | 'poster' = 'scene') { const c = useClient(), [p, set] = useState<Paint | null>(null); useEffect(() => { let live = true; if (on) paintOf(c, it, from).then(x => live && set(x)); return () => { live = false; }; }, [it.Id, on]); return p; } // eslint-disable-line
