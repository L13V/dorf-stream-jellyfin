// Who gets the line first. A browser only fetches a handful of things at once, so a film must not wait behind pictures nobody is looking at.
import { overlay } from './shadow';
let held: Map<HTMLImageElement, string> | null = null; const ahead = new Set<HTMLImageElement>();
/** Fetches a picture before it is needed, at the back of the line. */
export function fetchSoon(url: string | null) { if (!url || held) return; const i = new Image(); (i as { fetchPriority?: string }).fetchPriority = 'low'; ahead.add(i); i.onload = i.onerror = () => ahead.delete(i); i.src = url; }
/** While a film starts, every other picture that has not arrived yet waits its turn. */
export function holdLoads(on: boolean) {
  if (!on) { held?.forEach((src, i) => { if (i.isConnected && !i.getAttribute('src')) i.setAttribute('src', src); }); held = null; return; }
  if (held) return; held = new Map(); ahead.forEach(i => { i.onload = i.onerror = null; i.src = ''; }); ahead.clear();
  let root: ParentNode | null = null; try { root = overlay().getRootNode() as ShadowRoot; } catch { return; }
  for (const i of root.querySelectorAll<HTMLImageElement>('img[src]')) if (!i.complete && !i.closest('.player')) { held.set(i, i.getAttribute('src')!); i.removeAttribute('src'); }
}
