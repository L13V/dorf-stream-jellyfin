// What the artwork tells: its colours, the picture far out of focus, and where the drawing sits in a logo file. The website and the TV app both use this; how they show it is their own business.
/** The colours of one title. */
export interface Paint { h: number; h2: number; grey: boolean; /** 0 dark, 1 light */ light: number; url: string; /** The picture itself, very small. */ small: HTMLCanvasElement | null }
/** Our own violet, for pages without artwork and pictures without colour. */
export const BRAND: Paint = { h: 248, h2: 338, grey: true, light: 0, url: '', small: null };
/** Read back at once, so it is not worth sending to the graphics chip first. */
export const READ: CanvasRenderingContext2DSettings = { willReadFrequently: true };
/** `cors`: the picture comes from another address than the page. */
export interface Reading { cors?: boolean; /** Size of the small copy. Without a height it keeps the picture's own proportions. */ w: number; h?: number }
/** Finds the leading colour. Null when the picture does not arrive, so it can be tried again later. */
export function readPaint(url: string, o: Reading): Promise<Paint | null> {
  return new Promise(done => { const im = new Image(); if (o.cors) im.crossOrigin = 'anonymous'; im.onerror = () => done(null); im.onload = () => { try {
    const small = document.createElement('canvas'); small.width = o.w; small.height = o.h ?? Math.max(8, Math.round(o.w * im.naturalHeight / im.naturalWidth)); small.getContext('2d', READ)!.drawImage(im, 0, 0, small.width, small.height);
    const n = 36, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', READ)!; g.drawImage(im, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0 })); let all = 0, lum = 0;
    for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), c = mx - mn, l = (mx + mn) / 2; lum += 0.2126 * r + 0.7152 * gr + 0.0722 * b; if (c < 0.09 || l < 0.08 || l > 0.94) continue; let h = mx === r ? ((gr - b) / c) % 6 : mx === gr ? (b - r) / c + 2 : (r - gr) / c + 4; h = (h * 60 + 360) % 360; const skin = h > 12 && h < 42 && c < 0.45 ? 0.35 : 1, w = c * c * skin * (1 - Math.abs(l - 0.5)), q = bins[Math.floor(h / 15) % 24]; q.w += w; q.x += Math.cos(h * Math.PI / 180) * w; q.y += Math.sin(h * Math.PI / 180) * w; all += w; }
    const light = lum / (n * n); if (all < 6) return done({ ...BRAND, light, url, small }); const hue = (q: { x: number; y: number }) => (Math.atan2(q.y, q.x) * 180 / Math.PI + 360) % 360, by = [...bins].sort((a, b) => b.w - a.w), h = hue(by[0]), far = by.slice(1).find(q => q.w > by[0].w * 0.12 && Math.abs(((hue(q) - h + 540) % 360) - 180) > 38);
    done({ h, h2: far ? hue(far) : (h + (h > 180 ? 48 : -48) + 360) % 360, grey: false, light, url, small });
  } catch { done({ ...BRAND, url }); } }; im.src = url; });
}
/** The small copy far out of focus, held to the same low brightness whatever the picture. Only has to be stretched: a live blur over a whole screen costs a graphics chip a lot. `soft` asks for the TV's even softer one. */
export function outOfFocus(p: Paint, reach: number, soft = false): HTMLCanvasElement {
  const { width: W, height: H } = p.small!, px = p.small!.getContext('2d', READ)!.getImageData(0, 0, W, H), d = px.data, t = new Float32Array(d.length), k = Math.min(0.62, Math.max(0.1, 0.085 / Math.max(p.light, 0.05)));
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let i = -reach; i <= reach; i++) s += d[(Math.min(H - 1, Math.max(0, y + dy * i)) * W + Math.min(W - 1, Math.max(0, x + dx * i))) * 4 + c]; t[(y * W + x) * 4 + c] = s / (2 * reach + 1); } for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = t[i]; }
  for (let i = 0; i < d.length; i += 4) { const m = soft ? (d[i] + d[i + 1] + d[i + 2]) / 3 : 0.213 * d[i] + 0.715 * d[i + 1] + 0.072 * d[i + 2]; for (let c = 0; c < 3; c++) { const v = m + (d[i + c] - m) * 1.5; d[i + c] = soft ? Math.max(0, Math.min(255, v * k)) : Math.max(0, Math.min(255, v)) * k; } d[i + 3] = 255; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d')!.putImageData(px, 0, 0); return cv;
}
type Hsl = [number, number, number];
const calm = (h: number) => (h > 26 && h < 100 ? 0.55 : h >= 100 && h < 165 ? 0.66 : 1); // yellow-greens turn muddy when dark, so they get less strength
/** The colours a page takes from a title, as hue, strength and brightness: buttons, a lighter one, words on a button, cards, and the page itself. */
export const coloursOf = (p: Paint): { accent: Hsl; lighter: Hsl; ink: Hsl; tone: Hsl; page: Hsl } => ({ accent: [p.h, p.grey ? 82 : 74, p.grey ? 74 : 67], lighter: [p.h, p.grey ? 82 : 74, 84], ink: [p.h, 70, 9], tone: [p.h, 52 * calm(p.h), 12], page: [p.h, 30 * calm(p.h), 5.5] });

/** A title's logo: its file, the drawing's real proportions, and which part of the file it fills. */
export interface Logo { src: string; shape: number; x: number; y: number; w: number; h: number }
/** Logo files often carry a lot of empty space, and vector ones claim to be tiny. This finds the drawing in a small copy; the file itself is then shown with its empty edge hidden. Saving a cut-out one took a small TV up to five seconds. */
export function measureLogo(url: string, o: Reading, original = false): Promise<Logo | null> {
  return new Promise(done => { const im = new Image(); if (o.cors) im.crossOrigin = 'anonymous'; im.onerror = () => done(null); im.onload = () => { const nw = im.naturalWidth || 300, nh = im.naturalHeight || 150; try {
    // The server turns vector logos into thumbnails; the untouched file is sharp at any size.
    if (!original && im.naturalWidth < 200) return done(measureLogo(url.replace(/&?(maxWidth|quality)=[^&]*/g, '') + '&format=Svg', o, true));
    const w = o.w, h = Math.max(8, Math.round(w * nh / nw)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', READ)!; g.drawImage(im, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let l = w, t = h, r = -1, b = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    if (r < l || b < t) return done(null); l = Math.max(0, l - 1); t = Math.max(0, t - 1); const cw = Math.min(w, r + 2) - l, ch = Math.min(h, b + 2) - t; done({ src: url, shape: (cw / w * nw) / (ch / h * nh), x: l / w, y: t / h, w: cw / w, h: ch / h });
  } catch { done({ src: url, shape: nw / nh, x: 0, y: 0, w: 1, h: 1 }); } }; im.src = url; });
}
/** How to lay a logo's file in a frame of the drawing's size, so only the drawing shows. */
export const logoFit = (m: { x?: number; y?: number; w?: number; h?: number }) => { const w = m.w ?? 1, h = m.h ?? 1; return { width: `${100 / w}%`, height: `${100 / h}%`, left: `${-100 * (m.x ?? 0) / w}%`, top: `${-100 * (m.y ?? 0) / h}%` }; };
