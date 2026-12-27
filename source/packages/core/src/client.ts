import type { Platform } from './platform';
import { findShelves, genresOn, itemsOn, ratingsOn, type Shelves } from './shelves';
import type { Companion, Item, Page, Segment, ServerInfo, User, UserConfig } from './types';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export interface Session { server: string; serverId: string; userId: string; userName: string; token: string }
export type Params = Record<string, string | number | boolean | undefined | null | string[]>;

export const CARD_FIELDS = 'Overview,Genres,PrimaryImageAspectRatio,ChildCount,RecursiveItemCount,DateCreated,ProviderIds,RemoteTrailers,LocalTrailerCount';
export const DETAIL_FIELDS = CARD_FIELDS + ',People,Studios,Taglines,Chapters,Trickplay,MediaSources,MediaStreams,Tags,ExternalUrls,CanDownload,Status,EndDate';

/** Talks to one Jellyfin server as one user. No page code, so any app can use it. */
export class JellyfinClient {
  companion: Companion | null = null;
  constructor(public platform: Platform, public server: string, public session: Session | null = null) { this.server = server.replace(/\/+$/, ''); }

  // ---------- plumbing ----------
  get userId() { return this.session?.userId ?? ''; }
  authHeader() {
    const p = this.platform, v = (s: string) => encodeURIComponent(s);
    return `MediaBrowser Client="${v(p.clientName)}", Device="${v(p.deviceName)}", DeviceId="${v(p.deviceId)}", Version="${v(p.clientVersion)}"` + (this.session ? `, Token="${v(this.session.token)}"` : '');
  }
  url(path: string, params: Params = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, Array.isArray(v) ? v.join(',') : String(v));
    const s = q.toString();
    return this.server + path + (s ? (path.includes('?') ? '&' : '?') + s : '');
  }
  async request<T>(method: string, path: string, params: Params = {}, body?: unknown, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Authorization: this.authHeader(), Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (path.startsWith('/JellyfinEnhanced')) headers['X-Jellyfin-User-Id'] = this.userId;
    const res = await fetch(this.url(path, params), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
    if (!res.ok) throw new ApiError(res.status, (await res.text().catch(() => '')).slice(0, 300) || res.statusText);
    const text = await res.text();
    return (text && (res.headers.get('content-type') || '').includes('json') ? JSON.parse(text) : text || undefined) as T;
  }
  get<T>(path: string, params?: Params, signal?: AbortSignal) { return this.request<T>('GET', path, params, undefined, signal); }
  post<T>(path: string, body?: unknown, params?: Params) { return this.request<T>('POST', path, params, body); }
  del<T>(path: string, params?: Params) { return this.request<T>('DELETE', path, params); }

  // ---------- server and sign-in ----------
  info() { return this.get<ServerInfo>('/System/Info/Public'); }
  publicUsers() { return this.get<User[]>('/Users/Public'); }
  me() { return this.get<User>('/Users/Me'); }
  private accept(r: { User: User; AccessToken: string; ServerId: string }) {
    this.session = { server: this.server, serverId: r.ServerId, userId: r.User.Id, userName: r.User.Name, token: r.AccessToken };
    return r.User;
  }
  async signIn(name: string, password: string) { this.session = null; return this.accept(await this.post('/Users/AuthenticateByName', { Username: name, Pw: password })); }
  quickConnectEnabled() { return this.get<boolean>('/QuickConnect/Enabled').catch(() => false); }
  quickConnectStart() { return this.post<{ Code: string; Secret: string }>('/QuickConnect/Initiate'); }
  quickConnectState(secret: string) { return this.get<{ Authenticated: boolean }>('/QuickConnect/Connect', { secret }); }
  async quickConnectFinish(secret: string) { return this.accept(await this.post('/Users/AuthenticateWithQuickConnect', { Secret: secret })); }
  /** An administrator can let a device in as anyone; Jellyfin refuses it for everybody else. */
  approveQuickConnect(code: string, userId = this.userId) { return this.post<boolean>('/QuickConnect/Authorize', undefined, { code, userId }); }
  /** Every account of the server. Administrators only. */
  accounts() { return this.get<User[]>('/Users'); }
  async signOut() { try { await this.post('/Sessions/Logout'); } finally { this.session = null; } }
  saveConfig(config: UserConfig) { return this.post('/Users/Configuration', config, { userId: this.userId }); }
  changePassword(current: string, next: string) { return this.post('/Users/Password', { CurrentPw: current, NewPw: next }, { userId: this.userId }); }
  /** `png` is a picture in base64. */
  async setAvatar(png: string) { const r = await fetch(this.url('/UserImage', { userId: this.userId }), { method: 'POST', headers: { Authorization: this.authHeader(), 'Content-Type': 'image/png' }, body: png }); if (!r.ok) throw new ApiError(r.status, r.statusText); }
  removeAvatar() { return this.del('/UserImage', { userId: this.userId }); }
  resetPassword() { return this.post('/Users/Password', { ResetPassword: true }, { userId: this.userId }); }
  async loadCompanion() { try { const c = await this.get<Companion>('/DorfStream/Info'); this.companion = c && typeof c === 'object' ? c : null; } catch { this.companion = null; } return this.companion; }

  // ---------- library ----------
  views(hidden?: boolean) { return this.get<Page>('/UserViews', { userId: this.userId, includeHidden: hidden }).then(r => r.Items); }
  private found: { at: number; who: string; shelves: Promise<Shelves> } | null = null;
  /** Where the anime is. Asked once in a while; the menu and the Anime page need it. */
  shelves() { const f = this.found; if (f && f.who === this.userId && Date.now() - f.at < 10 * 60_000) return f.shelves; const shelves = findShelves(this); this.found = { at: Date.now(), who: this.userId, shelves }; shelves.catch(() => { if (this.found?.shelves === shelves) this.found = null; }); return shelves; }
  /** `shelf` keeps to the anime (shelves.ts). */
  items({ shelf, ...params }: Params, signal?: AbortSignal) { return shelf ? itemsOn(this, params, signal) : this.page(params, signal); }
  page(params: Params, signal?: AbortSignal) { return this.get<Page>('/Items', { userId: this.userId, recursive: true, fields: CARD_FIELDS, imageTypeLimit: 1, enableImageTypes: 'Primary,Backdrop,Logo,Thumb', ...params }, signal); }
  /** Told about every title loaded in full. */
  onItem?: (it: Item) => void;
  item(id: string) { return this.get<Item>(`/Items/${id}`, { userId: this.userId, fields: DETAIL_FIELDS }).then(it => { this.onItem?.(it); return it; }); }
  /** Jellyfin 12 can answer with only one or two, so a short list is filled with well rated titles that share a genre. */
  async similar(id: string, limit = 18): Promise<Item[]> {
    const near = (await this.get<Page>(`/Items/${id}/Similar`, { userId: this.userId, limit, fields: CARD_FIELDS })).Items; if (near.length >= Math.min(limit, 8)) return near;
    try {
      const it = await this.item(id), genres = (it.Genres ?? []).slice(0, 3); if (!genres.length || (it.Type !== 'Movie' && it.Type !== 'Series')) return near;
      const more = (await this.items({ includeItemTypes: it.Type, genres: genres.join('|'), sortBy: 'CommunityRating', sortOrder: 'Descending', limit: limit * 2 })).Items, shared = (x: Item) => genres.filter(g => x.Genres?.includes(g)).length;
      return [...near, ...more.filter(x => x.Id !== id && !near.some(y => y.Id === x.Id)).sort((a, b) => shared(b) - shared(a))].slice(0, limit);
    } catch { return near; }
  }
  resume(limit = 20) { return this.get<Page>('/UserItems/Resume', { userId: this.userId, limit, mediaTypes: 'Video', fields: CARD_FIELDS, enableImageTypes: 'Primary,Backdrop,Logo,Thumb' }).then(r => r.Items); }
  nextUp(limit = 20, seriesId?: string) { return this.get<Page>('/Shows/NextUp', { userId: this.userId, limit, seriesId, enableResumable: false, fields: CARD_FIELDS + ',MediaSources', enableImageTypes: 'Primary,Backdrop,Logo,Thumb' }).then(r => r.Items); }
  latest(parentId: string, limit = 20) { return this.get<Item[]>('/Items/Latest', { userId: this.userId, parentId, limit, fields: CARD_FIELDS, enableImageTypes: 'Primary,Backdrop,Logo,Thumb' }); }
  seasons(seriesId: string) { return this.get<Page>(`/Shows/${seriesId}/Seasons`, { userId: this.userId, fields: CARD_FIELDS }).then(r => r.Items); }
  episodes(seriesId: string, params: Params = {}) { return this.get<Page>(`/Shows/${seriesId}/Episodes`, { userId: this.userId, fields: CARD_FIELDS + ',Trickplay,MediaSources', ...params }).then(r => r.Items); }
  genres({ shelf, ...params }: Params = {}) { const ask = (parentId?: string) => this.get<Page>('/Genres', { userId: this.userId, sortBy: 'SortName', ...params, parentId }).then(r => r.Items); return shelf ? genresOn(this, ask) : ask(); }
  /** The age ratings that occur. */
  ratings({ shelf, ...params }: Params) { const ask = (parentId?: string) => this.get<{ OfficialRatings?: string[] }>('/Items/Filters', { userId: this.userId, ...params, parentId }).then(r => r.OfficialRatings ?? []); return shelf ? ratingsOn(this, ask) : ask(); }
  extras(id: string) { return this.get<Item[]>(`/Items/${id}/SpecialFeatures`, { userId: this.userId }); }
  localTrailers(id: string) { return this.get<Item[]>(`/Items/${id}/LocalTrailers`, { userId: this.userId }); }
  people(searchTerm: string, limit = 12) { return this.get<Page>('/Persons', { userId: this.userId, searchTerm, limit }).then(r => r.Items); }
  setFavorite(id: string, on: boolean) { return this.request('' + (on ? 'POST' : 'DELETE'), `/UserFavoriteItems/${id}`, { userId: this.userId }); }
  setPlayed(id: string, on: boolean) { return this.request('' + (on ? 'POST' : 'DELETE'), `/UserPlayedItems/${id}`, { userId: this.userId }); }
  clearProgress(id: string) { return this.post(`/UserItems/${id}/UserData`, { PlaybackPositionTicks: 0 }, { userId: this.userId }); }
  segments(id: string) { return this.get<{ Items: Segment[] }>(`/MediaSegments/${id}`).then(r => r.Items ?? []).catch(() => [] as Segment[]); }
  /** Most watched on this server. Needs the companion plugin. */
  popular(type: 'Movie' | 'Series', limit = 10) { return this.get<Item[]>('/DorfStream/Popular', { type, limit, userId: this.userId }); }
  downloadUrl(id: string) { return this.url(`/Items/${id}/Download`, { ApiKey: this.session?.token }); }
}
