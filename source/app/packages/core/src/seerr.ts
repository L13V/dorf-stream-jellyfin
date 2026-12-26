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
export async function seerrReady(c: JellyfinClient) { try { const s = await c.get<any>(`${P}/user-status`); return !!s?.active && s?.userFound !== false; } catch { return false; } }
export const seerrSearch = (c: JellyfinClient, query: string) => c.get(`${P}/search`, { query, page: 1 }).then(r => list(r));
export const seerrTrending = (c: JellyfinClient) => c.get(`${P}/discover/trending`, { page: 1 }).then(r => list(r));
export const seerrMovies = (c: JellyfinClient) => c.get(`${P}/discover/movies`, { page: 1 }).then(r => list(r, 'movie'));
export const seerrShows = (c: JellyfinClient) => c.get(`${P}/discover/tv`, { page: 1 }).then(r => list(r, 'tv'));
export const seerrUpcoming = (c: JellyfinClient) => c.get(`${P}/discover/movies/upcoming`, { page: 1 }).then(r => list(r, 'movie'));
export interface SeerrSeason { number: number; name: string; episodes: number; status: SeerrStatus }
export interface SeerrDetail extends SeerrTitle { genres: string[]; runtime: number; trailer?: string; cast: string[]; seasons: SeerrSeason[] }
export async function seerrDetail(c: JellyfinClient, t: SeerrTitle): Promise<SeerrDetail> {
  const r = await c.get<any>(`${P}/${t.type}/${t.id}`), known = new Map<number, number>();
  for (const s of r.mediaInfo?.seasons ?? []) known.set(s.seasonNumber, s.status);
  for (const q of r.mediaInfo?.requests ?? []) if (q.status !== 3) for (const s of q.seasons ?? []) if (!known.has(s.seasonNumber) || known.get(s.seasonNumber) === 1) known.set(s.seasonNumber, 2);
  const trailer = (r.relatedVideos ?? []).find((v: any) => v.type === 'Trailer' && v.site === 'YouTube');
  return { ...(tidy(r, t.type) ?? t), genres: (r.genres ?? []).map((g: any) => g.name) as string[], runtime: r.runtime ?? r.episodeRunTime?.[0] ?? 0, trailer: trailer?.key as string | undefined, cast: (r.credits?.cast ?? []).slice(0, 6).map((p: any) => p.name) as string[],
    seasons: (r.seasons ?? []).filter((s: any) => s.seasonNumber > 0).map((s: any): SeerrSeason => ({ number: s.seasonNumber, name: s.name, episodes: s.episodeCount, status: STATUS[known.get(s.seasonNumber) ?? 1] ?? 'none' })) };
}
export const seerrRequest = (c: JellyfinClient, t: SeerrTitle, seasons?: number[]) => c.post(`${P}/request`, { mediaType: t.type, mediaId: t.id, ...(t.type === 'tv' ? { seasons: seasons?.length ? seasons : 'all' } : {}) });
