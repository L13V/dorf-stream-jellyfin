// Inside the Jellyfin phone apps. They show these same pages, but may play a film in a player of their own that lies on top of the page,
// and their Back button asks Jellyfin's router, which does not know our pages.
import { toPath } from './host';

interface Shell { openClientSettings?(): void; openDownloadManager?(): void; selectServer?(): void }
type W = Window & { NativeShell?: Shell; NativeInterface?: unknown; ReactNativeWebView?: unknown; NativePlayer?: { isEnabled?(): boolean }; ExternalPlayer?: { isEnabled?(): boolean }; ExpoAppSettings?: { isNativeVideoPlayerEnabled?: boolean } }; const w = window as W;
export const shell = () => w.NativeShell;
/** Known from the first moment. The shell itself comes later: the app slips it in just before Jellyfin's own code. */
export const inApp = () => !!(w.NativeShell || w.NativeInterface || w.ReactNativeWebView);
/** Whether the app will show films in its own player. */
export const ownPlayer = () => { try { return !!(w.NativePlayer?.isEnabled?.() || w.ExternalPlayer?.isEnabled?.() || w.ExpoAppSettings?.isNativeVideoPlayerEnabled); } catch { return false; } };

let took: (() => boolean | void) | null = null, away = 0;
/** Called when the app's own player is about to take a film. False keeps the film from starting: somebody has changed their mind. */
export const onTaken = (f: typeof took) => { took = f; };
/** Runs `f` on something the app puts into the page, now or whenever it does. */
function meet<T extends object>(name: string, f: (x: T) => void) { const all = window as unknown as Record<string, T | undefined>; let v = all[name]; if (v) f(v); Object.defineProperty(window, name, { configurable: true, enumerable: true, get: () => v, set: (x: T | undefined) => { v = x; if (x) f(x); } }); }
/** The film is over and somebody touches the page again: what was watched has changed. */
const returned = () => { if (!away || performance.now() - away < 2500) return; away = 0; for (const ms of [0, 2500]) setTimeout(() => dispatchEvent(new Event('dorf:watched')), ms); };
/** `leave` ends a film that is still being started; it says whether there was one. */
export function watchApps(leave: () => boolean) {
  for (const n of ['ExoPlayer', 'ExtPlayer', 'ExpoVideoPlayer']) meet<{ play(...a: unknown[]): unknown; loading?: { hide(): void } }>(n, p => { const play = p.play; p.play = function (...a: unknown[]) { if (took?.() === false) { try { p.loading?.hide(); } catch { /* nothing to hide */ } return Promise.resolve(); } away = performance.now(); return play.apply(p, a); }; });
  for (const e of ['pointerdown', 'visibilitychange', 'focus']) addEventListener(e, returned, true);
  meet<{ goBack(): void }>('NavigationHelper', h => { const theirs = h.goBack; h.goBack = () => { if (!back(leave)) theirs.call(h); }; });
}
function back(leave: () => boolean): boolean {
  returned(); const html = document.documentElement.classList, root = document.getElementById('dorf-root')?.shadowRoot; if (!root || !(html.contains('dorf-on') || html.contains('dorf-player'))) return false;
  if (leave()) return true;
  const veil = root.querySelector<HTMLElement>('.ctl-veil'); if (veil) { veil.click(); return true; } if (/^#\/video/.test(location.hash)) { history.back(); return true; }
  if (root.querySelector('.dialog, .pop')) { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; }
  const here = toPath(location.hash); if (here === null || here === '/') return false; if (history.length > 1) history.back(); else location.hash = '#/home'; return true;
}
