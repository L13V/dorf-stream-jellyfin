// A few tiny pictures kept on the device, so the very first frame already shows the film's colours and its title.
interface Kept { soft: Record<string, string>; mark: Record<string, { src: string; shape: number }> }
const KEY = 'dorf.first'; let kept: Kept = { soft: {}, mark: {} }; try { const k = JSON.parse(localStorage.getItem(KEY) || 'null') as Kept | null; if (k?.soft && k.mark) kept = k; } catch { /* start without */ }
const save = () => { for (const [part, most] of [['soft', 8], ['mark', 6]] as const) { const o = kept[part] as Record<string, unknown>, keys = Object.keys(o); for (const k of keys.slice(0, Math.max(0, keys.length - most))) delete o[k]; } try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { try { localStorage.removeItem(KEY); } catch { /* full or private */ } } };
const later = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1500));
const shrink = (i: CanvasImageSource, w: number, h: number, q: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(i, 0, 0, w, h); return c.toDataURL('image/webp', q); };
export const softNow = (url: string | null) => (url && kept.soft[url]) || null;
export const markNow = (url: string | null) => (url && kept.mark[url]) || null;
export function keepSoft(url: string, i: HTMLImageElement) { if (kept.soft[url] || i.src.startsWith('data:')) return; later(() => { try { kept.soft[url] = shrink(i, 96, 54, 0.6); save(); } catch { /* picture from elsewhere */ } }); }
export function keepMark(url: string, m: { src: string; shape: number }) { if (kept.mark[url] || !m.src) return; later(() => { const i = new Image(); i.onload = () => { try { const w = Math.min(560, i.naturalWidth), src = shrink(i, w, Math.round(w / m.shape), 0.8); if (src.length < 60_000) { kept.mark[url] = { src, shape: m.shape }; save(); } } catch { /* leave it */ } }; i.src = m.src; }); }
