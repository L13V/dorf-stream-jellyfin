// Listens in on the requests Jellyfin's player makes, so the loading screen knows what is really going on, and spares it repeated speed tests.
import { answerTo, earlyAnswer, learnAsk, waitFor } from './head';
export type Wire = { kind: 'item' | 'intros' | 'test' | 'info' | 'stream'; stage: 'sent' | 'ok' | 'bad'; status: number; body?: any };
let ear: ((w: Wire) => void) | null = null;
export const listen = (f: typeof ear) => { ear = f; };
/** Sign-in requests have a listener of their own. */
export type Auth = { what: 'password' | 'quick'; stage: Wire['stage']; status: number; body?: any };
let guard: ((a: Auth) => void) | null = null; export const onAuth = (f: typeof guard) => { guard = f; };
const authOf = (u: string): Auth['what'] | null => (!guard ? null : /\/Users\/AuthenticateByName/i.test(u) ? 'password' : /\/QuickConnect\/Initiate/i.test(u) ? 'quick' : null);
const kindOf = (u: string): Wire['kind'] | null => (/\/PlaybackInfo\b/i.test(u) ? 'info' : /\/Playback\/BitrateTest/i.test(u) ? 'test'  : /\/Intros\b/.test(u) ? 'intros' : /\/Users\/[^/]+\/Items\/[0-9a-f-]{32,36}(\?|$)/i.test(u) ? 'item' : /\/videos\/[^?]*\/(master|main)\.m3u8|\/hls1?\//i.test(u) ? 'stream' : null);
const parse = (x: unknown) => { try { return typeof x === 'string' ? JSON.parse(x) : x; } catch { return undefined; } };
const say = (w: Wire) => { try { ear?.(w); } catch { /* never in the way of the request itself */ } };

// ---------- connection speed ----------
// Jellyfin downloads up to 4.5 MB after every page load to learn the speed, and makes Play wait for it. The answer is kept for an hour, as Jellyfin itself does within one page.
const SPEED = 'dorf.speed', HOUR = 3_600_000, net = () => { const c = (navigator as { connection?: { type?: string; effectiveType?: string } }).connection; return `${c?.type ?? ''}/${c?.effectiveType ?? ''}`; };
let first = 0; // what the smallest test said just now
const known = () => { try { const s = JSON.parse(localStorage.getItem(SPEED) || 'null') as { bps: number; at: number; net: string } | null; return s && Date.now() - s.at < HOUR && s.net === net() && s.bps > 0 ? s.bps : 0; } catch { return 0; } };
const learn = (size: number, bps: number) => { if (size <= 500_000) first = bps; try { localStorage.setItem(SPEED, JSON.stringify({ bps: Math.round(bps), at: Date.now(), net: net() })); } catch { /* private window */ } };
/** Answers a speed test from memory, in the few steps Jellyfin's test looks at. */
function pretend(x: XMLHttpRequest, bps: number) {
  let state = 1, t0 = 0, size = 0; const later = (ms: number, f: () => void) => setTimeout(f, ms), fire = (n: string) => x.dispatchEvent(new ProgressEvent(n));
  Object.defineProperties(x, { readyState: { get: () => state }, status: { get: () => (state > 1 ? 200 : 0) }, response: { get: () => ({ size }) } });
  later(0, () => { state = 2; t0 = performance.now(); fire('readystatechange'); later(10, () => { size = bps * (performance.now() - t0) / 8000; state = 4; fire('readystatechange'); fire('load'); fire('loadend'); }); });
}

/** Gives a request its answer without sending it. */
function reply(x: XMLHttpRequest, text: string) {
  const json = parse(text); Object.defineProperties(x, { readyState: { get: () => 4 }, status: { get: () => 200 }, statusText: { get: () => 'OK' }, responseText: { get: () => text }, response: { get: () => (x.responseType === 'json' ? json : text) }, getAllResponseHeaders: { value: () => 'content-type: application/json\r\n' }, getResponseHeader: { value: (n: string) => (/^content-type$/i.test(n) ? 'application/json' : null) } });
  setTimeout(() => { for (const n of ['readystatechange', 'load', 'loadend']) x.dispatchEvent(n === 'readystatechange' ? new Event(n) : new ProgressEvent(n)); }, 0);
}
/** Told when the server refuses to store a setting, or cannot be reached for it. */
let refusedSave: (() => void) | null = null; export const onRefused = (f: typeof refusedSave) => { refusedSave = f; };
export function watchWire() {
  const f = window.fetch; window.fetch = function (this: unknown, ...a: Parameters<typeof fetch>) {
    const url = typeof a[0] === 'string' ? a[0] : a[0] instanceof URL ? a[0].href : a[0].url, kind = kindOf(url), kept = !a[1]?.method || a[1].method === 'GET' ? answerTo(url) : null;
    if (kept) { if (kind) { say({ kind, stage: 'sent', status: 0 }); queueMicrotask(() => say({ kind, stage: 'ok', status: 200 })); } return Promise.resolve(new Response(kept, { status: 200, headers: { 'Content-Type': 'application/json' } })); }
    const auth = authOf(url), p = f.apply(window, a); if (auth) { const g = guard; g?.({ what: auth, stage: 'sent', status: 0 }); p.then(async r => g?.({ what: auth, stage: r.ok ? 'ok' : 'bad', status: r.status, body: auth === 'quick' && r.ok ? await r.clone().json().catch(() => undefined) : undefined }), () => g?.({ what: auth, stage: 'bad', status: 0 })); }
    if (refusedSave && a[1]?.method === 'POST' && /\/DisplayPreferences\/|\/Users\/[^?]*Configuration/i.test(url)) p.then(r => { if (!r.ok) refusedSave?.(); }, () => refusedSave?.());
    if (!kind) return p;
    say({ kind, stage: 'sent', status: 0 });
    p.then(async r => say({ kind, stage: r.ok ? 'ok' : 'bad', status: r.status, body: kind === 'info' && r.ok ? await r.clone().json().catch(() => undefined) : undefined }), e => { if ((e as Error)?.name !== 'AbortError') say({ kind, stage: 'bad', status: 0 }); }); return p;
  };
  const X = XMLHttpRequest.prototype, open = X.open, send = X.send, tag = new WeakMap<XMLHttpRequest, { kind: Wire['kind']; url: string }>(), asked = new WeakMap<XMLHttpRequest, string>();
  X.open = function (this: XMLHttpRequest, ...a: unknown[]) { const url = String(a[1]), kind = kindOf(url); if (guard) asked.set(this, url); if (kind || /\/System\/Endpoint/i.test(url)) tag.set(this, { kind: kind ?? 'item', url }); else tag.delete(this); return (open as (...x: unknown[]) => void).apply(this, a); } as typeof X.open;
  X.send = function (this: XMLHttpRequest, ...a: [XMLHttpRequestBodyInit?]) {
    const auth = authOf(this.responseURL || asked.get(this) || ''); if (auth) { const g = guard; g?.({ what: auth, stage: 'sent', status: 0 }); this.addEventListener('loadend', () => g?.({ what: auth, stage: this.status >= 200 && this.status < 400 ? 'ok' : 'bad', status: this.status, body: auth === 'quick' ? parse(this.responseType === '' || this.responseType === 'text' ? this.responseText : this.response) : undefined })); }
    const t = tag.get(this); if (!t) return send.apply(this, a); const kept = answerTo(t.url); if (kept) return reply(this, kept); say({ kind: t.kind, stage: 'sent', status: 0 });
    if (t.kind === 'info') { learnAsk(a[0]); this.addEventListener('loadend', () => say({ kind: 'info', stage: this.status >= 200 && this.status < 400 ? 'ok' : 'bad', status: this.status, body: parse(this.responseType === '' || this.responseType === 'text' ? this.responseText : this.response) })); earlyAnswer(t.url, a[0]).then(e => (e ? reply(this, e) : send.apply(this, a)), () => send.apply(this, a)); return; }
    if (t.kind === 'test') {
      const size = Number(/size=(\d+)/i.exec(t.url)?.[1] ?? 0), memory = known();
      // On a slow line the bigger tests would take many seconds and say the same.
      if (memory && (size <= 500_000 ? !first : first === 0 || first < 8e6)) return pretend(this, first && size > 500_000 ? first : memory);
      let t0 = 0; this.addEventListener('readystatechange', () => { if (this.readyState === 2) t0 = performance.now(); }); this.addEventListener('load', () => { const n = (this.response as Blob | null)?.size ?? 0; if (this.status < 400 && n && t0) learn(size, n * 8000 / Math.max(1, performance.now() - t0)); });
    }
    const hold = t.kind === 'stream' ? waitFor(t.url) : null; let gone = false; this.addEventListener('abort', () => { gone = true; }); const abort = this.abort; if (hold) this.abort = function () { gone = true; abort.call(this); };
    this.addEventListener('loadend', () => { if (gone) return; say({ kind: t.kind, stage: this.status >= 200 && this.status < 400 ? 'ok' : 'bad', status: this.status }); });
    if (hold) { hold.then(() => { if (!gone) send.apply(this, a); }); return; }
    return send.apply(this, a);
  };
}
