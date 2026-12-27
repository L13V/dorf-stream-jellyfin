// Requests for titles the library does not have, through the Jellyfin Enhanced plugin's Seerr connection.
import type { JellyfinClient } from './client';
const P = '/JellyfinEnhanced/jellyseerr';
export type SeerrStatus = 'none' | 'requested' | 'processing' | 'partial' | 'available';
export interface SeerrTitle { id: number; type: 'movie' | 'tv'; title: string; year: string; overview: string; poster: string | null; backdrop: string | null; rating: number; status: SeerrStatus; jellyfinId?: string }
const STATUS: Record<number, SeerrStatus> = { 1: 'none', 2: 'requested', 3: 'processing', 4: 'partial', 5: 'available', 6: 'none', 7: 'none' };
const tmdb = (p: string | null | undefined, size: string) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);
function tidy(r: any, fallback?: 'movie' | 'tv'): SeerrTitle | null {
  const type = (r.mediaType ?? fallback) as string; if (type !== 'movie' && type !== 'tv') return null;
  return { id: r.id, type, title: r.title ?? r.name ?? '', year: String(r.releaseDate ?? r.firstAirDate ?? '').slice(0, 4), overview: r.overview ?? '', poster: tmdb(r.posterPath, 'w342'), backdrop: tmdb(r.backdropPath, 'w1280'), rating: r.voteAverage ?? 0, status: STATUS[r.mediaInfo?.status ?? 1] ?? 'none', jellyfinId: r.mediaInfo?.jellyfinMediaId ?? undefined };
}
const list = (r: any, t?: 'movie' | 'tv') => ((r?.results ?? []) as any[]).map(x => tidy(x, t)).filter((x): x is SeerrTitle => !!x);
/** Why requests are or are not available. 'off' means there is nothing to show: no Jellyfin Enhanced, or Seerr is switched off or not allowed for this person. */
export type SeerrState = 'on' | 'off' | 'unlinked' | 'unreachable';
export async function seerrState(c: JellyfinClient): Promise<SeerrState> {
  let s: any; try { s = await c.get<any>(`${P}/user-status`); } catch (e) { const n = (e as { status?: number }).status; return n === 404 || n === 401 || n === 403 ? 'off' : 'unreachable'; }
  if (s?.active && s.userFound !== false) return 'on'; const r = s?.reason;
  return r === 'unlinked' || r === 'no_user' ? 'unlinked' : r === 'disabled' || r === 'blocked' || typeof s !== 'object' ? 'off' : s?.active ? 'unlinked' : 'unreachable';
}
export interface SeerrAsk { id: number; tmdb: number; type: 'movie' | 'tv'; title: string; year: string; poster: string | null; by: string; step: 'waiting' | 'approved' | 'partial' | 'ready' | 'declined'; label: string; pending: boolean; jellyfinId?: string; canCancel: boolean }
export async function seerrAsks(c: JellyfinClient): Promise<{ list: SeerrAsk[]; canApprove: boolean; total: number }> {
  const r = await c.get<any>('/JellyfinEnhanced/arr/requests', { take: 40, skip: 0 });
  return { canApprove: r?.canApproveRequests === true, total: r?.totalResults ?? 0, list: ((r?.requests ?? []) as any[]).filter(x => x.title).map((x): SeerrAsk => {
    const m = String(x.mediaStatus ?? ''), step = x.requestStatus === 3 || m === 'Declined' ? 'declined' : x.requestStatus === 1 ? 'waiting' : m === 'Available' ? 'ready' : m === 'Partially Available' ? 'partial' : 'approved';
    return { id: x.id, tmdb: x.tmdbId, type: x.type === 'tv' ? 'tv' : 'movie', title: x.title, year: String(x.year ?? ''), poster: x.posterUrl ?? null, by: x.requestedBy ?? '', step, pending: x.requestStatus === 1, jellyfinId: x.jellyfinMediaId || undefined, canCancel: x.canRemove === true,
      label: { waiting: 'Waiting for approval', approved: x.isComingSoon ? 'Approved, not out yet' : 'Approved, on its way', partial: 'Partly ready', ready: 'Ready to watch', declined: 'Declined' }[step] }; }) };
}
export const seerrDecide = (c: JellyfinClient, id: number, yes: boolean) => c.post(`/JellyfinEnhanced/arr/requests/${id}/${yes ? 'approve' : 'decline'}`, {});
export const seerrCancel = (c: JellyfinClient, id: number) => c.request('DELETE', `/JellyfinEnhanced/arr/requests/${id}`);
export const seerrQuota = (c: JellyfinClient) => c.get<any>(`${P}/quota`).then(q => (['movie', 'tv'] as const).filter(k => q?.[k]?.limit > 0).map(k => ({ type: k, left: Math.max(0, q[k].remaining ?? q[k].limit - (q[k].used ?? 0)), limit: q[k].limit as number, days: (q[k].days ?? 7) as number }))).catch(() => []);
export const seerrCollection = (c: JellyfinClient, id: number) => c.get<any>(`${P}/collection/${id}`).then(r => list({ results: r?.parts }, 'movie'));
export const seerrSimilar = (c: JellyfinClient, type: 'movie' | 'tv', id: number) => c.get<any>(`${P}/${type}/${id}/recommendations`, { page: 1 }).then(r => list(r, type));
export const seerrSearch = (c: JellyfinClient, query: string) => c.get(`${P}/search`, { query, page: 1 }).then(r => list(r));
export const seerrTrending = (c: JellyfinClient) => c.get(`${P}/discover/trending`, { page: 1 }).then(r => list(r));
export const seerrMovies = (c: JellyfinClient) => c.get(`${P}/discover/movies`, { page: 1 }).then(r => list(r, 'movie'));
export const seerrShows = (c: JellyfinClient) => c.get(`${P}/discover/tv`, { page: 1 }).then(r => list(r, 'tv'));
export const seerrUpcoming = (c: JellyfinClient) => c.get(`${P}/discover/movies/upcoming`, { page: 1 }).then(r => list(r, 'movie'));
export interface SeerrSeason { number: number; name: string; episodes: number; status: SeerrStatus }
export interface SeerrDetail extends SeerrTitle { genres: string[]; runtime: number; trailer?: string; cast: string[]; seasons: SeerrSeason[]; collection?: { id: number; name: string } }
export async function seerrDetail(c: JellyfinClient, t: Pick<SeerrTitle, 'id' | 'type'>): Promise<SeerrDetail> {
  const r = await c.get<any>(`${P}/${t.type}/${t.id}`), known = new Map<number, number>();
  for (const s of r.mediaInfo?.seasons ?? []) known.set(s.seasonNumber, s.status);
  for (const q of r.mediaInfo?.requests ?? []) if (q.status !== 3) for (const s of q.seasons ?? []) if (!known.has(s.seasonNumber) || known.get(s.seasonNumber) === 1) known.set(s.seasonNumber, 2);
  const trailer = (r.relatedVideos ?? []).find((v: any) => v.type === 'Trailer' && v.site === 'YouTube');
  return { ...(tidy(r, t.type) as SeerrTitle), genres: (r.genres ?? []).map((g: any) => g.name) as string[], runtime: r.runtime ?? r.episodeRunTime?.[0] ?? 0, trailer: trailer?.key as string | undefined, cast: (r.credits?.cast ?? []).slice(0, 6).map((p: any) => p.name) as string[], collection: r.collection?.id ? { id: r.collection.id, name: r.collection.name } : undefined,
    seasons: (r.seasons ?? []).filter((s: any) => s.seasonNumber > 0).map((s: any): SeerrSeason => ({ number: s.seasonNumber, name: s.name, episodes: s.episodeCount, status: STATUS[known.get(s.seasonNumber) ?? 1] ?? 'none' })) };
}
export const seerrRequest = (c: JellyfinClient, t: SeerrTitle, seasons?: number[]) => c.post(`${P}/request`, { mediaType: t.type, mediaId: t.id, ...(t.type === 'tv' ? { seasons: seasons?.length ? seasons : 'all' } : {}) });
export const SEERR_LABEL: Record<SeerrStatus, string> = { none: '', requested: 'Requested', processing: 'On its way', partial: 'Partly available', available: 'Available' };
export const tmdbOf = (it: { ProviderIds?: Record<string, string> }) => { const id = Number(it.ProviderIds?.Tmdb); return id > 0 ? id : 0; };
/** Why asking for a title did not work, in plain words. */
export const requestTrouble = (e: unknown) => { const m = String((e as Error)?.message ?? e); return /quota/i.test(m) ? 'You have used all your requests for now.' : /permission|403/i.test(m) ? 'Your account is not allowed to request this.' : 'The request did not go through. Try again.'; };
