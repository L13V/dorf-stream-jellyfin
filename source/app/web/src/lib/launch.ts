// From pressing Play to the first picture. Follows every step, tries again by itself, and always ends in a film or a plain explanation, never in nothing.
import { useSyncExternalStore } from 'react';
import type { Item, JellyfinClient } from '@dorf/core';
import { askServerToPlay, deliver, jellyfinReady } from './host';
import { listen } from './wire';
import { holdLoads } from './queue';
import { aim, serve } from './head';
import { onUpright } from './sideways';
import { onTaken, ownPlayer } from './apps';

export type Phase = 'asking' | 'preparing' | 'loading' | 'tap' | 'failed';
export interface Launch { id: number; item: Item; fromStart: boolean; phase: Phase; why: string; converting: boolean; /** The address of whatever was playing before, so the old film is not taken for the new one. */ before: string; /** The page Play was pressed on. */ from: string }
let now: Launch | null = null, count = 0, landed = 0, client: JellyfinClient | null = null; const subs = new Set<() => void>(), tell = () => { document.documentElement.classList.toggle('dorf-launch', !!now); subs.forEach(f => f()); };
const put = (x: Partial<Launch>) => { if (now) { now = { ...now, ...x }; tell(); } };
export const useLaunch = () => useSyncExternalStore(f => (subs.add(f), () => { subs.delete(f); }), () => now);
export const launching = () => now;
export const startedAt = { t: 0, took: 0 };
const video = () => document.querySelector<HTMLVideoElement>('video.htmlvideoplayer'), onVideo = () => /^#\/video/.test(location.hash);
const nap = (ms: number) => new Promise(r => setTimeout(r, ms));
/** The picture is moving: the loading screen has done its work. */
export const arrived = () => { if (!now) return; const me = now.id; landed = me; serve(null); startedAt.took = startedAt.t ? performance.now() - startedAt.t : 0; startedAt.t = 0; listen(null); const end = () => { removeEventListener('dorf:address', left); clearTimeout(t); if (now?.id === me) { now = null; tell(); } holdLoads(false); }, left = () => { if (!onVideo()) end(); }, t = setTimeout(end, 500); addEventListener('dorf:address', left); }; // leaving in that first half second takes the loading screen along

const SAYS: Record<string, string> = { NotAllowed: 'Your account is not allowed to play this.', NoCompatibleStream: 'This browser cannot play any version of this file.', RateLimitExceeded: 'Too many people are watching right now. Try again in a little while.' };
/** Jellyfin explains trouble in a window behind our loading screen. Its words are read and the window is closed. */
const read = new WeakSet<Element>(); // closing one also goes a page back, so never twice
function message(): string { for (const d of document.querySelectorAll<HTMLElement>('.dialogContainer .dialog')) { if (read.has(d) || d.classList.contains('hide') || d.classList.contains('actionSheet') || !d.getClientRects().length) continue; read.add(d); const text = (d.querySelector<HTMLElement>('.text, .formDialogContent') ?? d).innerText.trim().split('\n')[0].slice(0, 160); d.querySelector<HTMLElement>('button.btnOption, .formDialogFooterItem, button')?.click(); if (text) return text; } return ''; }

export async function launch(c: JellyfinClient, item: Item, fromStart = false): Promise<void> {
  const from = location.hash, id = ++count, mine = () => now?.id === id; client = c; unwanted = false; tries++; startedAt.t = performance.now(); startedAt.took = 0;
  now = { id, item, fromStart, phase: 'asking', why: '', converting: false, before: video()?.currentSrc ?? '', from: from.startsWith('#/video') ? now?.from ?? '#/home' : from }; tell(); holdLoads(true); serve(item.Id);
  const fail = (why: string) => { if (mine() && now!.phase !== 'failed') put({ phase: 'failed', why }); };
  let heard = 0, maybe = 0, bad = 0, moved = performance.now();
  listen(w => {
    if (!mine() || w.kind === 'test') return; if (w.kind === 'item') { maybe ||= performance.now(); return; } if (!heard) heard = performance.now();
    if (w.kind === 'info' && w.stage === 'sent') { moved = performance.now(); if (now!.phase === 'asking') put({ phase: 'preparing' }); }
    if (w.kind === 'info' && w.stage === 'ok') { moved = performance.now(); if (w.body?.ErrorCode) fail(SAYS[w.body.ErrorCode] ?? 'The server cannot play this title.'); else { aim(c, w.body, fromStart ? 0 : item.UserData?.PlaybackPositionTicks ?? 0); put({ converting: !!w.body?.MediaSources?.[0]?.TranscodingUrl && !w.body.MediaSources[0].SupportsDirectPlay, phase: now!.phase === 'failed' ? 'preparing' : now!.phase }); } }
    if (w.kind === 'info' && w.stage === 'bad') fail(w.status === 401 || w.status === 403 ? SAYS.NotAllowed : w.status ? `The server had a problem with this file (error ${w.status}).` : 'The server cannot be reached.');
    if (w.kind === 'stream' && w.stage === 'ok') { moved = performance.now(); bad = 0; if (now!.phase === 'preparing') put({ phase: 'loading' }); }
    if (w.kind === 'stream' && w.stage === 'bad' && ++bad >= 3) fail('The server could not convert this title for your browser.');
  });
  // In a phone app the film can go to the app's own player, on top of this page. Then there is nothing to wait for here.
  const gone = () => { if (!mine()) return; heard ||= performance.now(); landed = id; listen(null); serve(null); setTimeout(() => { if (mine()) { now = null; tell(); } holdLoads(false); }, 700); }; taken = gone;
  // Should the app not say so, the server knows what this phone is playing.
  const elsewhere = async () => { try { const s = await c.get<{ NowPlayingItem?: { Id: string } }[]>('/Sessions', { deviceId: c.platform.deviceId }); return s.some(x => x.NowPlayingItem?.Id === item.Id); } catch { return false; } };
  // Asking for the title itself may be the player, or another plugin. It earns a few more seconds, not a promise.
  const soon = async (ms: number) => { const end = performance.now() + ms; while (mine() && !heard && performance.now() < (maybe ? Math.max(end, maybe + 3000) : end)) await nap(30); return heard > 0; };
  if (!await jellyfinReady(20_000, mine)) return void fail('Jellyfin did not finish loading in this tab.'); if (!mine()) return;
  const order = { ItemIds: [item.Id], PlayCommand: 'PlayNow', StartPositionTicks: fromStart ? 0 : item.UserData?.PlaybackPositionTicks ?? 0 };
  // Straight to the player in this page first. If it does not stir, the long way round through the server, then once more.
  const app = ownPlayer(); let ok = deliver('Play', order) && await soon(app ? 6000 : 2000); maybe = 0; if (app && !ok && mine() && await elsewhere()) { gone(); return; }
  if (!ok && mine()) { await askServerToPlay(c, item.Id, order.StartPositionTicks).catch(() => {}); ok = await soon(3000); maybe = 0; }
  if (!ok && mine() && !app) ok = deliver('Play', order) && await soon(1500);
  if (!mine()) return; if (app && !ok && await elsewhere()) { gone(); return; } if (!ok) return void fail('The player in this tab stopped responding. Trying again reloads the page.');
  let was = false, stuck = 0, nudged = false, asked = 0;
  while (mine()) {
    await nap(200); if (!mine() || landed === id) return; const v = video(), t = performance.now(), fresh = v && v.currentSrc && v.currentSrc !== now!.before;
    // Jellyfin rearranges the browser's history when something fails. You stay on the page you came from.
    if (now!.phase === 'failed' && !onVideo()) home(now!.from);
    const words = message(); if (words && now!.phase !== 'failed') { fail(words); continue; }
    // The browser's own Back button, before the player has opened.
    if (!was && !onVideo() && location.hash !== from && now!.phase !== 'failed') return cancel();
    if (onVideo()) was = true; else if (was) { if (now!.phase === 'failed') continue; if (bad || v?.error || t - moved < 1500 && !v) fail('Jellyfin closed the player before it started.'); else return cancel(); }
    if (app && !v && now!.phase === 'asking' && t - heard > 2000 && t - asked > 1500) { asked = t; if (await elsewhere()) return gone(); if (!mine()) return; }
    if (fresh && now!.phase === 'preparing') put({ phase: 'loading' });
    // Ready but standing still: the browser wants a tap first, as iPhones do.
    if (fresh && v.paused && v.readyState >= 3) { stuck ||= t; if (t - stuck > 700 && !nudged) { nudged = true; v.play().catch(e => { if ((e as Error).name === 'NotAllowedError' && mine()) put({ phase: 'tap' }); else nudged = false; }); } } else { stuck = 0; if (now!.phase === 'tap' && v && !v.paused) put({ phase: 'loading' }); }
    if (now!.phase === 'asking' && t - heard > 15_000) fail('The player in this tab stopped responding. Trying again reloads the page.');
    if (now!.phase !== 'failed' && now!.phase !== 'tap' && t - moved > 60_000) fail('Nothing has arrived from the server for a whole minute.');
  }
}
export const tapToPlay = () => { video()?.play().catch(() => {}); };
let unwanted = false, tries = 0, code = -1e9, person = -1e9, taken: (() => void) | null = null;
// The app's own player asks before it opens. A film given up a moment ago is turned away at the door.
onTaken(() => { if (unwanted) { unwanted = false; setTimeout(stop, 300); return false; } taken?.(); });
/** The phone's or browser's own Back while a film is starting, or when it did not start: the film goes, and you stay on the page you pressed Play on. */
export function giveUp() { if (!now) return; const { from } = now; if (!onVideo() && location.hash !== from) history.pushState(null, '', from); cancel(); }
export function watchBack() {
  // Jellyfin goes back by itself when something fails. Only a Back that no code asked for is a person's.
  for (const k of ['back', 'go'] as const) { const real = history[k].bind(history) as (n?: number) => void; history[k] = (n?: number) => { code = performance.now(); if (n === undefined) real(); else real(n); }; }
  addEventListener('popstate', e => { if (!e.isTrusted || performance.now() - code <= 500) return; person = performance.now(); if (now && landed !== now.id) giveUp(); });
  addEventListener('pointerdown', () => { person = performance.now(); }, true);
  // In full screen, a phone spends the first Back on leaving it. We went full screen for the film, so leaving it leaves the film.
  onUpright(() => { if (now && landed !== now.id) giveUp(); else if (onVideo()) history.back(); });
}
const home = (hash: string) => { if (location.hash !== hash) history.replaceState(history.state, '', hash); };
const stop = () => { deliver('Playstate', { Command: 'Stop' }); };
/** Gives up on purpose. A film that turns up late is sent away again. */
export function cancel() {
  if (!now) return; const old = now.before, from = now.from, failed = now.phase === 'failed'; now = null; listen(null); serve(null); tell(); holdLoads(false); if (failed) home(from);
  // It may turn up at any time in the next seconds, and more than once: Jellyfin does not take the first no while it is still opening the file.
  const me = ++tries, t0 = performance.now(); let seen = 0, asked = 0, popped = 0; unwanted = true;
  const look = () => {
    if (me !== tries || now) return; const t = performance.now(), v = video(), here = onVideo(); if (here || (v?.currentSrc && v.currentSrc !== old)) { seen ||= t; if (t - asked > 300) { asked = t; stop(); }
      // One step at a time, and none at all when Jellyfin has just taken it: a second would leave the site.
      if (here && t - seen > 400 && t - popped > 2000 && t - code > 600) { popped = t; history.back(); } }
    // Jellyfin steps back as well, sometimes one page too many. Unless you have moved on yourself, you stay where you pressed Play.
    else if (location.hash !== from && t - code < 1000 && person <= t0) home(from);
    if (t - t0 > 25_000 || (seen && t - Math.max(seen, asked) > 3000)) { unwanted = false; return; } setTimeout(look, 100);
  }; look();
}
const AGAIN = 'dorf.play';
/** From the failed screen: a clean start, with a fresh page when the player in this one is dead. */
export async function again(lower = false) {
  if (!now || !client) return; const { item, fromStart, why } = now, c = client; if (lower) for (const k of ['true', 'false']) { localStorage.setItem(`enableautobitratebitrate-Video-${k}`, 'false'); localStorage.setItem(`maxbitrate-Video-${k}`, '4000000'); }
  if (/this tab/.test(why)) { sessionStorage.setItem(AGAIN, JSON.stringify({ id: item.Id, fromStart, at: Date.now() })); location.reload(); return; }
  stop(); put({ phase: 'asking', why: '' }); await nap(500); if (onVideo()) { history.back(); await nap(500); } launch(c, item, fromStart);
}
/** After such a reload: carry on with the same film. */
export function carryOn(c: JellyfinClient) { try { const s = JSON.parse(sessionStorage.getItem(AGAIN) || 'null') as { id: string; fromStart: boolean; at: number } | null; sessionStorage.removeItem(AGAIN); if (s && Date.now() - s.at < 60_000) c.item(s.id).then(it => { if (!now) launch(c, it, s.fromStart); }).catch(() => {}); } catch { /* nothing to carry on with */ } }
/** A film never plays on behind our pages: whatever got it there, it is stopped. */
export function watchStrays() { let seen = 0; setInterval(() => { const v = video(); if (now || onVideo() || !v || !v.currentSrc || document.pictureInPictureElement || !document.documentElement.classList.contains('dorf-on')) { seen = 0; return; } if (++seen >= 3) { seen = 0; stop(); } }, 500); }
