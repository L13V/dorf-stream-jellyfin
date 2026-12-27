import { useEffect, useState } from 'react';
import { BRAND, coloursOf, images, outOfFocus, readPaint, type Item, type JellyfinClient, type Paint } from '@dorf/core';
import { useClient } from './session';
// Colour for the whole interface, taken from the artwork on screen.
const known = new Map<string, Promise<Paint>>();
/** Reads a picture's colours once. One that does not arrive is asked for again the next time. */
const read = (url: string): Promise<Paint> => readPaint(url, { w: 64 }).then(p => { if (!p) known.delete(url); return p ?? BRAND; });
export function paintOf(c: JellyfinClient, it: Item, from: 'scene' | 'poster' = 'scene') { const url = from === 'scene' ? images.backdrop(c, it, 160) ?? images.poster(c, it, 160) : images.poster(c, it, 160) ?? images.backdrop(c, it, 160); if (!url) return Promise.resolve(BRAND); if (!known.has(url)) known.set(url, read(url)); return known.get(url)!; }
const hsl = ([h, s, l]: number[]) => `hsl(${h} ${s}% ${l}%)`;
export const vars = (p: Paint): React.CSSProperties => { const c = coloursOf(p); return { '--accent': hsl(c.accent), '--ink': hsl(c.ink), '--tone': hsl(c.tone) } as React.CSSProperties; };
const skies = new Map<string, HTMLCanvasElement>();
function blurred(p: Paint) { const had = skies.get(p.url); if (had) return had; const cv = outOfFocus(p, 2); if (skies.size > 60) skies.delete(skies.keys().next().value!); skies.set(p.url, cv); return cv; }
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
function apply(p: Paint, whole: boolean) { paintSky(p); if (!host || !whole) return; host.style.setProperty('--bg', hsl(coloursOf(p).page)); for (const [k, v] of Object.entries(vars(p))) host.style.setProperty(k, String(v)); }
/** The page itself takes this title's colours. */
export function usePageMood(it: Item | undefined | null) { const c = useClient(); useEffect(() => { let live = true; if (it) paintOf(c, it).then(p => { if (live) { base = p; apply(p, true); } }); else { base = BRAND; apply(BRAND, true); } return () => { live = false; }; }, [it?.Id]); } // eslint-disable-line
/** The background follows the card under the mouse, and drifts back when you leave. */
export const glow = (p: Paint | null) => { clearTimeout(back); back = window.setTimeout(() => apply(p ?? base, false), p ? 90 : 350); };
export function usePaint(it: Item, on = true, from: 'scene' | 'poster' = 'scene') { const c = useClient(), [p, set] = useState<Paint | null>(null); useEffect(() => { let live = true; if (on) paintOf(c, it, from).then(x => live && set(x)); return () => { live = false; }; }, [it.Id, on]); return p; } // eslint-disable-line
export type { Paint };
