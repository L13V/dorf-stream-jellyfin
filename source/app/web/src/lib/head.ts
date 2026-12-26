// A head start. What Jellyfin asks right after Play is answered from memory, and a title that needs converting is already being converted when you click.
import type { Item, JellyfinClient } from '@dorf/core';
import { deviceStore } from './host';

// ---------- things already known ----------
const known = new Map<string, { at: number; it: Item }>(), extras = new Map<string, { at: number; text: string }>(); let place = ''; // System/Endpoint: whether this browser is on the home network
/** Called with every title our own pages load in full. */
export const remember = (it: Item) => { known.set(it.Id.replace(/-/g, ''), { at: Date.now(), it }); if (known.size > 40) known.delete(known.keys().next().value!); };
let serving = ''; // answers are only given for the title that is starting
export const serve = (id: string | null) => { serving = id?.replace(/-/g, '') ?? ''; };
/** The answer to one of Jellyfin's questions, or null to let it ask the server. */
export function answerTo(url: string): string | null {
  if (!serving) return null; if (/\/System\/Endpoint(\?|$)/i.test(url)) return place || null;
  const m = /\/Users\/[^/]+\/Items\/([0-9a-f-]{32,36})(\/Intros)?(\?|$)/i.exec(url), id = m?.[1].replace(/-/g, ''); if (!m || id !== serving) return null;
  if (m[2]) { const x = extras.get(id); return x && Date.now() - x.at < 600_000 ? x.text : null; }
  const k = known.get(id); return k && Date.now() - k.at < 180_000 ? JSON.stringify(k.it) : null;
}
/** Collects those answers while someone is still reading the title page. */
export function getSet(c: JellyfinClient, it: Item | null | undefined) {
  if (!it || (it.Type !== 'Movie' && it.Type !== 'Episode')) return; const id = it.Id.replace(/-/g, ''), k = known.get(id), x = extras.get(id);
  if (!k || Date.now() - k.at > 90_000) c.item(it.Id).catch(() => {});
  if (!x || Date.now() - x.at > 300_000) c.get<unknown>(`/Users/${c.userId}/Items/${it.Id}/Intros`).then(r => extras.set(id, { at: Date.now(), text: JSON.stringify(r) })).catch(() => {});
  if (!place) c.get<unknown>('/System/Endpoint').then(r => { place = JSON.stringify(r); }).catch(() => {});
}

// ---------- starting the conversion early ----------
const ASK = 'dorf.ask'; type Ask = Record<string, unknown>;
interface Early { id: string; key: string; at: number; answer: string | null; session: string; stop: AbortController; used: boolean; ready: Promise<void> }
let early: Early | null = null;
const keyOf = (b: Ask) => { const { MaxStreamingBitrate: _, ...rest } = b; return JSON.stringify(rest, Object.keys(rest).sort()) + JSON.stringify(rest.DeviceProfile ?? null).length; };
/** Learns how this browser's player words its question. Only the plain form, without a chosen track or version. */
export function learnAsk(body: unknown) { try { const b = JSON.parse(String(body)) as Ask; if (b.AudioStreamIndex != null || b.SubtitleStreamIndex != null || b.MediaSourceId != null || b.LiveStreamId != null) return; deviceStore.set(ASK, JSON.stringify({ ...b, StartTimeTicks: 0 })); } catch { /* another form of question */ } }
/** The player's question about the file. If it is the one already asked, the same answer, and with it the conversion that is already running. */
export async function earlyAnswer(url: string, body: unknown): Promise<string | null> {
  const e = early, id = /\/Items\/([0-9a-f-]{32,36})\/PlaybackInfo/i.exec(url)?.[1].replace(/-/g, ''); if (!e || e.used || !id || e.id !== id || Date.now() - e.at > 25_000) return null;
  try { if (keyOf(JSON.parse(String(body))) !== e.key) { drop(); return null; } } catch { return null; }
  e.used = true; await e.ready; if (!e.answer) e.used = false; return e.answer;
}
const drop = () => { const e = early; early = null; if (!e || e.used) return; e.stop.abort(); if (e.session) client?.request('DELETE', '/Videos/ActiveEncodings', { deviceId: client.platform.deviceId, playSessionId: e.session }).catch(() => {}); };
let client: JellyfinClient | null = null, off = 0;
export function headStart(c: JellyfinClient, it: Item | null | undefined, fromStart = false) {
  const saved = deviceStore.get(ASK); if (!it || !saved || (it.Type !== 'Movie' && it.Type !== 'Episode')) return; client = c;
  const id = it.Id.replace(/-/g, ''), body = { ...(JSON.parse(saved) as Ask), UserId: c.userId.replace(/-/g, ''), StartTimeTicks: fromStart ? 0 : it.UserData?.PlaybackPositionTicks ?? 0 }, key = keyOf(body);
  clearTimeout(off); off = window.setTimeout(drop, 15_000); if (early && early.id === id && early.key === key && !early.used && Date.now() - early.at < 20_000) return; drop();
  const stop = new AbortController(), e: Early = { id, key, at: Date.now(), answer: null, session: '', stop, used: false, ready: Promise.resolve() }; early = e;
  e.ready = c.request<{ PlaySessionId?: string; ErrorCode?: string; MediaSources?: { TranscodingUrl?: string; SupportsDirectPlay?: boolean }[] }>('POST', `/Items/${it.Id}/PlaybackInfo`, {}, body, stop.signal).then(r => { if (r.ErrorCode || !r.MediaSources?.length) return; e.answer = JSON.stringify(r); const s = r.MediaSources[0]; if (s.TranscodingUrl && !s.SupportsDirectPlay) { e.session = r.PlaySessionId ?? ''; gate = { session: e.session, done: roll(c, s.TranscodingUrl, Number(body.StartTimeTicks) / 1e7, stop.signal).catch(() => {}) }; } }).catch(() => {});
}
/** Asks for the first piece at the right moment, which sets the server converting, and hangs up as soon as the piece is ready. */
async function roll(c: JellyfinClient, path: string, at: number, signal: AbortSignal) {
  const text = async (u: string) => (await fetch(u, { signal })).text(), master = new URL(c.server.replace(/\/$/, '') + path, location.href).href, line = (t: string) => t.split('\n').find(l => l && !l.startsWith('#'))?.trim(), m = line(await text(master)); if (!m) return;
  const list = new URL(m, master).href, body = await text(list); let t = 0, piece = ''; const init = /#EXT-X-MAP:URI="([^"]+)"/.exec(body)?.[1], rows = body.split('\n');
  for (let i = 0; i < rows.length; i++) { const d = /^#EXTINF:([\d.]+)/.exec(rows[i])?.[1]; if (!d) continue; let u = i + 1; while (rows[u]?.startsWith('#')) u++; piece = rows[u]?.trim() ?? ''; if (t + Number(d) > at + 0.05) break; t += Number(d); }
  // The piece comes first: asked for the header first, the server starts converting at the beginning of the film, and then all over again at the right place.
  for (const p of [piece, init]) if (p) { const r = await fetch(new URL(p, list).href, { signal }); await r.body?.cancel(); }
}
// ---------- one conversion instead of two ----------
let gate: { session: string; done: Promise<unknown> } | null = null; const sessionOf = (u: string) => /PlaySessionId=([0-9a-f]+)/i.exec(u)?.[1] ?? '';
/** The player is about to resume a title that needs converting: point the server at the right place before the player asks for the header. */
export function aim(c: JellyfinClient, body: any, ticks: number) {
  const s = body?.MediaSources?.[0], path = s?.TranscodingUrl as string | undefined; if (!path || s.SupportsDirectPlay || !/\.m3u8/.test(path) || ticks < 1e8) return; const session = body.PlaySessionId ?? sessionOf(path); if (gate?.session === session) return;
  const stop = new AbortController(); setTimeout(() => stop.abort(), 30_000); gate = { session, done: roll(c, path, ticks / 1e7, stop.signal).catch(() => {}) };
}
/** The header request waits until the server is converting at the right place, but never longer than 25 seconds. */
export const waitFor = (url: string): Promise<unknown> | null => (gate && /\/hls1\/[^/]+\/-1\./.test(url) && sessionOf(url) === gate.session ? Promise.race([gate.done, new Promise(r => setTimeout(r, 25_000))]) : null);
