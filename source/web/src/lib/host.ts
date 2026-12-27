// The bridge to the Jellyfin page this app lives in. Everything that touches Jellyfin's own page is in this file.
import { JellyfinClient, type Item, type Platform } from '@dorf/core';

interface HostApi { accessToken(): string | null; getCurrentUserId(): string | null; serverAddress(): string; deviceId(): string; deviceName(): string; appVersion(): string; appName(): string; serverId?(): string; sendMessage?(name: string, data?: unknown): void; isWebSocketOpen?(): boolean; detectBitrate?(): Promise<number> }
interface Host { ApiClient?: HostApi; Dashboard?: { logout?(): void } }
const host = window as unknown as Host;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  remove: (k: string) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
export const deviceStore = store;

const WHO = 'dorf.host';
const make = (server: string, serverId: string, userId: string, token: string, d: { name: string; version: string; device: string; id: string }) => { const platform: Platform = { formFactor: 'web', clientName: d.name, clientVersion: d.version, deviceName: d.device, deviceId: d.id, store, deviceProfile: () => ({}) }; return new JellyfinClient(platform, server, { server, serverId, userId, userName: '', token }); };
/** A client that borrows Jellyfin's own sign-in, or null while nobody is signed in. */
export function hostClient(): JellyfinClient | null {
  const a = host.ApiClient; const token = a?.accessToken?.(), userId = a?.getCurrentUserId?.();
  if (a && token && userId) { const d = { name: a.appName?.() || 'Jellyfin Web', version: a.appVersion?.() || '0', device: a.deviceName?.() || 'Browser', id: a.deviceId() }; store.set(WHO, JSON.stringify(d)); return make(a.serverAddress(), a.serverId?.() ?? '', userId, token, d); }
  // Jellyfin itself is still starting. Its saved sign-in is enough to show our pages meanwhile. When someone signs out, Jellyfin clears it.
  try {
    const all = JSON.parse(store.get('jellyfin_credentials') || '{}').Servers as { Id: string; UserId?: string; AccessToken?: string }[] | undefined, s = all?.length === 1 ? all[0] : undefined; if (!s?.AccessToken || !s.UserId || store.get('enableAutoLogin') === 'false' || !/^(#\/?|)$|^#\/(home|details|search|movies|tv|video|mypreferences\w+|userprofile|quickconnect|dashboard|configurationpage\?name=Dorf-Stream)/.test(location.hash)) return null;
    const id = store.get('_deviceId2'), d = JSON.parse(store.get(WHO) || 'null') ?? (id && { name: 'Jellyfin Web', version: '12', device: 'Browser', id }); if (d) return make(location.origin + location.pathname.replace(/\/web\/.*$/, ''), s.Id, s.UserId, s.AccessToken, d);
  } catch { /* wait for Jellyfin */ }
  return null;
}
/** Jellyfin's live connection to the server, over which "play now" arrives. Seen as it is made, because Jellyfin 12 no longer says whether it is open. */
let line: WebSocket | null = null;
export function watchLine() { const Real = window.WebSocket; window.WebSocket = new Proxy(Real, { construct(t, a, n) { const s = Reflect.construct(t, a, n) as WebSocket; if (/\/socket\?/i.test(String(a[0]))) { line = s; } return s; } }); }
/**
 * Jellyfin 12.4 packs its video loader (hls.js) so that the helper it runs in the background refers to a name that only exists on the page ("e is not defined").
 * The helper dies, and the first piece of every converted film is downloaded a second time. This gives the helper that name. If a later version is packed properly, nothing matches and nothing changes.
 */
export function mendLoader() {
  const Real = window.Blob, start = 'var exports={};var module={exports:exports};function define(f){f()};define.amd=true;';
  window.Blob = new Proxy(Real, { construct(t, a, n) { const first = Array.isArray(a[0]) ? a[0][0] : null; if (typeof first === 'string' && first.startsWith(start)) { const name = /^\(function \w*\(\w*\)\{(\w+)\.exports=/.exec(first.slice(start.length, start.length + 60))?.[1]; if (name && name !== 'module') a = [[`${start}var ${name}=module;${first.slice(start.length)}`, ...(a[0] as BlobPart[]).slice(1)], a[1]]; } return Reflect.construct(t, a, n); } });
}
/** Resolves once Jellyfin can take orders, for someone who presses Play in the first second. */
export async function jellyfinReady(ms: number, wanted: () => boolean) { const end = performance.now() + ms; while (wanted()) { if (host.ApiClient?.accessToken?.() && (line || (performance.now() > end - ms + 4000 && !!host.ApiClient))) return true; if (performance.now() > end) return false; await new Promise(r => setTimeout(r, 40)); } return false; }
/** Hands Jellyfin a message as if it had just come from the server. No round trip, and it works even when the connection has died without anyone noticing. */
export function deliver(MessageType: 'Play' | 'Playstate' | 'GeneralCommand', Data: object): boolean { if (!line) return false; try { line.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ MessageType, Data, MessageId: crypto.randomUUID?.() ?? String(Date.now()) }) })); return true; } catch { return false; } }
/** Has the server open the film before anyone presses Play: a little of its start and of its end, where the index often is. Wakes sleeping disks. */
const woken = new Set<string>();
export function wakeFile(c: JellyfinClient, it: Item | null | undefined) {
  if (!it || woken.has(it.Id) || (it.Type !== 'Movie' && it.Type !== 'Episode') || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return; woken.add(it.Id);
  const url = c.url(`/Videos/${it.Id}/stream`, { static: true, mediaSourceId: it.MediaSources?.[0]?.Id, ApiKey: c.session?.token });
  for (const Range of ['bytes=0-262143', 'bytes=-524288']) fetch(url, { headers: { Range }, priority: 'low' } as RequestInit).then(async r => { if (r.status === 206) await r.arrayBuffer(); else await r.body?.cancel(); }).catch(() => {});
}
export const signOut = () => { if (host.Dashboard?.logout) host.Dashboard.logout(); else location.hash = '#/mypreferencesmenu'; };

let session: { key: string; id: string } | null = null;
async function sessionId(c: JellyfinClient, again = false) {
  const key = c.userId + c.platform.deviceId; if (!again && session?.key === key) return session.id;
  const all = await c.get<{ Id: string; UserId?: string }[]>('/Sessions', { deviceId: c.platform.deviceId }), mine = all.find(s => s.UserId?.replace(/-/g, '') === c.userId.replace(/-/g, '')) ?? all[0];
  if (!mine) throw new Error('no session'); session = { key, id: mine.Id }; return mine.Id;
}
/** The long way: the server is asked to send this browser a "play now" message, the way remote controls do. */
export async function askServerToPlay(c: JellyfinClient, itemId: string, ticks: number) {
  try { if (line?.readyState === WebSocket.OPEN) line.send('{"MessageType":"KeepAlive"}'); await new Promise(r => setTimeout(r, 25)); } catch { /* the message still goes out */ }
  const go = (s: string) => c.post(`/Sessions/${s}/Playing`, undefined, { playCommand: 'PlayNow', itemIds: itemId, startPositionTicks: ticks || undefined });
  try { await go(await sessionId(c)); } catch { await go(await sessionId(c, true)); }
}

// ---------- addresses ----------
// Every page of ours is a real Jellyfin address, so the back button, bookmarks and shared links keep working.
const SETTINGS: Record<string, string> = { '/mypreferencesmenu': '/settings', '/userprofile': '/settings/profile', '/mypreferencesplayback': '/settings/playback', '/mypreferencessubtitles': '/settings/subtitles', '/quickconnect': '/settings/quick', '/mypreferencesdisplay': '/settings/display', '/mypreferenceshome': '/settings/home', '/mypreferencescontrols': '/settings/controls' };
// The dashboard. Every page of Jellyfin's own leads to ours, except adding a tuner or a TV guide, and the settings pages that other plugins bring.
const ADMIN: Record<string, string> = { '/dashboard': '/admin', '/dashboard/activity': '/admin/activity', '/dashboard/users': '/admin/people', '/dashboard/users/add': '/admin/people/new', '/dashboard/devices': '/admin/devices', '/dashboard/libraries': '/admin/libraries', '/dashboard/libraries/display': '/admin/libraries/all', '/dashboard/libraries/metadata': '/admin/libraries/all', '/dashboard/libraries/nfo': '/admin/libraries/all', '/dashboard/playback/transcoding': '/admin/playback', '/dashboard/playback/streaming': '/admin/playback', '/dashboard/playback/resume': '/admin/playback', '/dashboard/playback/trickplay': '/admin/playback', '/dashboard/livetv': '/admin/livetv', '/dashboard/livetv/recordings': '/admin/livetv', '/dashboard/recordings': '/admin/livetv', '/dashboard/tasks': '/admin/tasks', '/dashboard/plugins': '/admin/plugins', '/dashboard/plugins/repositories': '/admin/plugins/sources', '/dashboard/settings': '/admin/server', '/dashboard/branding': '/admin/branding', '/dashboard/networking': '/admin/network', '/dashboard/keys': '/admin/keys', '/dashboard/logs': '/admin/logs', '/dashboard/backups': '/admin/backups' };
function adminPath(page: string, s: URLSearchParams): string | null {
  if (page === '/configurationpage') return s.get('name') === 'Dorf-Stream' ? '/admin/dorf' : null; const id = s.get('userId') ?? /^\/dashboard\/users\/([\da-f-]{32,36})(\/|$)/i.exec(page)?.[1], find = s.get('find'), q = find ? '?find=' + encodeURIComponent(find) : '';
  if (id && page.startsWith('/dashboard/users')) return `/admin/people/${id.replace(/-/g, '')}`; if (ADMIN[page]) return ADMIN[page] + q; if (/^\/dashboard\/tasks\//.test(page)) return '/admin/tasks'; if (/^\/dashboard\/plugins\//.test(page)) return '/admin/plugins'; if (/^\/dashboard\/logs\//.test(page)) return `/admin/logs?file=${encodeURIComponent(page.slice(16))}`; return null;
}
function adminHash(p: string, q: string): string | null { if (p === '/admin/dorf' && !q) return '#/configurationpage?name=Dorf-Stream'; const person = /^\/admin\/people\/([\da-f]{32})$/.exec(p); if (person && !q) return `#/dashboard/users/${person[1]}/profile`; const own = Object.keys(ADMIN).find(k => ADMIN[k] === p); return own && (!q || /^find=[^&]*$/.test(q)) ? '#' + own + (q ? '?' + q : '') : null; }
/** An administrator can open these pages for someone else. Those stay Jellyfin's. */
const mine = (id: string | null) => { if (!id) return true; const me = host.ApiClient?.getCurrentUserId?.(); if (me) return me === id; try { return JSON.parse(store.get('jellyfin_credentials') || '{}').Servers?.some((s: { UserId?: string }) => s.UserId === id) ?? false; } catch { return false; } };
export function toHash(path: string): string {
  const [p, q = ''] = path.split('?'), title = /^\/title\/([\w-]+)$/.exec(p) ?? /^\/person\/([\w-]+)$/.exec(p) ?? /^\/collection\/([\w-]+)$/.exec(p);
  if (p === '/') return '#/home'; const own = Object.keys(SETTINGS).find(k => SETTINGS[k] === p); if (own) return '#' + own + (q ? '?' + q : '');
  const admin = p.startsWith('/admin') && adminHash(p, q); if (admin) return admin; if (title) return `#/details?id=${title[1]}${q ? '&' + q : ''}`;
  return `#/home?ds=${encodeURIComponent(path)}`;
}
/** Jellyfin opens an anime library as movies or shows; its address then has to lead to our Anime page. */
export const keepAnime = (ids: string[]) => { if (ids.length) deviceStore.set('dorf.anime', ids.join()); else deviceStore.remove('dorf.anime'); };
const isAnimeLibrary = (id: string | null) => { try { return !!id && !!deviceStore.get('dorf.anime')?.split(',').includes(id); } catch { return false; } };
export function toPath(hash: string): string | null {
  const [p, q = ''] = hash.replace(/^#/, '').split('?'), s = new URLSearchParams(q), page = p.replace(/^!?\/?/, '/').replace(/\.html$/, '').replace(/^\/index$/, '/home');
  if (page === '/') return '/';
  if (page === '/home') { const ds = s.get('ds'); return ds?.startsWith('/') ? ds : s.get('tab') === '1' ? '/mylist' : '/'; }
  if (page === '/details') { const id = s.get('id'), season = s.get('season'); return id ? `/title/${id}${season ? '?season=' + season : ''}` : null; }
  if (page === '/search') return `/search${s.get('query') ? '?q=' + encodeURIComponent(s.get('query')!) : ''}`;
  if (SETTINGS[page]) return mine(s.get('userId')) ? SETTINGS[page] + (['code', 'for'].filter(k => s.get(k)).map((k, i) => `${i ? '&' : '?'}${k}=${encodeURIComponent(s.get(k)!)}`).join('')) : null;
  if (page.startsWith('/dashboard') || page === '/configurationpage') return adminPath(page, s);
  if (page === '/movies' || page === '/tv') return isAnimeLibrary(s.get('topParentId')) ? '/anime' : page === '/tv' ? '/shows' : '/movies';
  return null;
}
const OFF = 'dorf.classic';
let stepped = false; // stepping aside after a crash lasts until the next reload; only choosing the classic look is remembered
export const stepAside = () => { stepped = true; dispatchEvent(new Event('dorf:address')); };
export const isClassic = () => { try { return stepped || sessionStorage.getItem(OFF) === 'chosen'; } catch { return stepped; } };
/** Our page changes are kept from Jellyfin, which would otherwise load every page a second time out of sight. This lets it catch up when it is about to be shown. */
export const syncHost = () => dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
/** While ours is showing, pictures for Jellyfin's hidden page are not fetched. Ours are recognised by their quality setting. */
export function holdPictures() { const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!; Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(this: HTMLImageElement, v: string) { if (/dorf-(on|player)/.test(document.documentElement.className) && /\/Items\/[^/]+\/Images\//.test(v) && !/quality=8[68]\b|format=Svg/.test(v)) return; d.set!.call(this, v); } });
  // Nor a full-size still behind the film while it is trying to start; our opening screen covers that moment.
  const p = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'poster')!; Object.defineProperty(HTMLVideoElement.prototype, 'poster', { ...p, set(this: HTMLVideoElement, v: string) { if (!document.documentElement.classList.contains('dorf-player')) p.set!.call(this, v); } }); const attr = Element.prototype.setAttribute; HTMLVideoElement.prototype.setAttribute = function (k: string, v: string) { if (k !== 'poster' || !document.documentElement.classList.contains('dorf-player')) attr.call(this, k, v); }; }
export function setClassic(on: boolean) { stepped = false; try { if (on) sessionStorage.setItem(OFF, 'chosen'); else sessionStorage.removeItem(OFF); } catch { /* ignore */ } dispatchEvent(new Event('dorf:address')); }

const scroller = window.scrollTo.bind(window) as (x: number, y: number) => void;
/** The only way our pages move the window. */
export const pageScroll = (y: number) => scroller(0, y);
/** Jellyfin's own page keeps running out of sight and likes to scroll the window to the top. Not while ours is showing. */
export function holdScroll() { const real = window.scrollTo; window.scrollTo = function (this: Window, ...a: unknown[]) { if (!document.documentElement.classList.contains('dorf-on')) (real as (...x: unknown[]) => void).apply(window, a); } as typeof window.scrollTo; }

/** Jellyfin moves between pages without telling anyone; this makes every move visible. */
export function watchAddress() {
  for (const k of ['pushState', 'replaceState'] as const) { const real = history[k]; history[k] = function (this: History, ...a: Parameters<typeof real>) { const r = real.apply(this, a); queueMicrotask(() => dispatchEvent(new Event('dorf:address'))); return r; }; }
  for (const e of ['hashchange', 'popstate']) addEventListener(e, () => dispatchEvent(new Event('dorf:address')));
}

/** Jellyfin turns the wheel into volume wherever it is used. Not while someone scrolls one of our menus. */
export function keepWheel() { addEventListener('wheel', e => { if (e.composedPath().some(x => x instanceof Element && x.matches('.sheet, .ctl-veil, .dialog, .pop'))) e.stopImmediatePropagation(); }, { capture: true, passive: true }); }
