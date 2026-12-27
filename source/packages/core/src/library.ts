// What to show from the library, and in which order. One set of rules for the website and the TV app.
import type { JellyfinClient } from './client';
import { kindOf, type Shelf } from './shelves';
import type { Item, Page, UserData } from './types';
type Kind = 'Movie' | 'Series';
/** Same shuffle all day, a new one tomorrow. */
export function daily<T>(list: T[], salt = 0) { let s = Math.floor(Date.now() / 864e5) * 7919 + salt; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); return list.map(x => [r(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
/** The handful of titles in the big opening feature: well rated, unseen, with artwork and preferably a logo. */
export async function featured(c: JellyfinClient, type?: Shelf): Promise<Item[]> {
  const pick = async (t: string, n: number, salt = 0) => { const good = (await c.items({ ...kindOf(t), sortBy: 'CommunityRating,DateCreated', sortOrder: 'Descending', limit: 60, imageTypes: 'Backdrop' })).Items.filter(i => i.BackdropImageTags?.length && i.Overview); return daily([...good.filter(i => !i.UserData?.Played && i.ImageTags?.Logo), ...good.filter(i => !i.ImageTags?.Logo)].slice(0, 40), t.length + salt).sort((a, b) => Number(!!b.ImageTags?.Logo) - Number(!!a.ImageTags?.Logo)).slice(0, n); };
  if (type) return pick(type, 5, 57); const [m, s] = await Promise.all([pick('Movie', 3), pick('Series', 2)]), out: Item[] = []; for (let i = 0; i < 3; i++) { if (m[i]) out.push(m[i]); if (s[i]) out.push(s[i]); } return out;
}
export const newOf = (c: JellyfinClient, type: string) => c.items({ ...kindOf(type), sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 }).then(r => r.Items);
export const bestOf = (c: JellyfinClient, type: string) => c.items({ ...kindOf(type), isPlayed: false, sortBy: 'CommunityRating', sortOrder: 'Descending', imageTypes: 'Backdrop', limit: 12 }).then(r => r.Items);
export interface HomePicks { seed: { id: string; name: string } | null; like: Item[]; added: Item[]; shown: string[] }
/** Everything the home page shows, picked together so its sections do not repeat each other. */
export async function homePicks(c: JellyfinClient, hero: Item[]): Promise<HomePicks> {
  const shown = new Set(hero.map(i => i.Id)), take = (l: Item[], n: number) => { const free = l.filter(i => !shown.has(i.Id)), art = free.filter(i => i.BackdropImageTags?.length), r = (art.length >= Math.min(4, free.length) ? art : free).slice(0, n); r.forEach(i => shown.add(i.Id)); return r; };
  const [fresh, seen] = await Promise.all([c.items({ includeItemTypes: 'Movie,Series', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 40 }), c.items({ includeItemTypes: 'Movie,Episode', isPlayed: true, sortBy: 'DatePlayed', sortOrder: 'Descending', limit: 12 })]), m = fresh.Items.filter(i => i.Type === 'Movie'), s = fresh.Items.filter(i => i.Type === 'Series'), mix: Item[] = []; while (m.length || s.length) mix.push(...m.splice(0, 2), ...s.splice(0, 1));
  const last = seen.Items[0], seed = last ? { id: last.SeriesId ?? last.Id, name: last.SeriesName ?? last.Name } : null; if (seed) shown.add(seed.id); const like = seed ? take((await c.similar(seed.id, 24)).filter(i => !i.UserData?.Played), 3) : [];
  // Fewer than three do not make the row, so they are free for the other sections again.
  if (seed && like.length < 3) { shown.delete(seed.id); like.forEach(i => shown.delete(i.Id)); } const added = take(mix, 16); return { seed: like.length === 3 ? seed : null, like: like.length === 3 ? like : [], added, shown: [...shown] };
}
/** Things in progress first, then the next episode of shows being followed. */
export async function continueWatching(c: JellyfinClient): Promise<Item[]> { const [a, b] = await Promise.all([c.resume(24), c.nextUp(16)]), seen = new Set<string>(); return [...a, ...b].filter(i => { const k = i.SeriesId ?? i.Id; return !seen.has(k) && !!seen.add(k); }); }
/** The episode a series would play next: the one in progress, the next one, or the first. */
export async function upNext(c: JellyfinClient, series: string): Promise<Item | null> { const live = (await c.resume(50)).find(i => i.SeriesId === series); if (live) return live; return (await c.nextUp(1, series))[0] ?? (await c.episodes(series, { limit: 1 }))[0] ?? null; }
/** The most watched when the plugin counts that, otherwise the best rated. */
export const topTen = (c: JellyfinClient, type: Kind, popular: boolean): Promise<Item[]> => popular ? c.popular(type) : c.items({ includeItemTypes: type, sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 10 }).then(r => r.Items);

// ---------- genres ----------
const HUES: Record<string, number> = { Action: 8, 'Action & Adventure': 14, Adventure: 30, Animation: 188, Comedy: 44, Crime: 222, Documentary: 96, Drama: 268, Family: 152, Fantasy: 288, History: 24, Horror: 354, Music: 318, Mystery: 244, Romance: 338, 'Science Fiction': 202, 'Sci-Fi & Fantasy': 210, Thriller: 348, War: 74, 'War & Politics': 68, Western: 20 };
export const genreHue = (g: string) => HUES[g] ?? [...g].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 360;
/** The genres to choose a mood from, science fiction first. */
export const moodsOf = (genres: Item[] | undefined) => { const n = (genres ?? []).map(g => g.Name).slice(0, 18), first = n.find(x => /Sci/.test(x)); return first ? [first, ...n.filter(x => x !== first)] : n; };
export const moodPicks = (c: JellyfinClient, types: string, genre: string) => c.items({ ...kindOf(types), genres: genre, sortBy: 'Random', limit: 24 }).then(r => r.Items);
/** Leaves out what is on the page already, unless too little would be left. */
export const notShown = (l: Item[] | undefined, shown?: string[]) => { const fresh = l?.filter(i => !shown?.includes(i.Id)); return fresh && fresh.length >= 7 ? fresh : l; };
export const genreArtPool = (c: JellyfinClient) => c.items({ includeItemTypes: 'Movie,Series', imageTypes: 'Backdrop', sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 300 }).then(r => r.Items);
/** Gives every genre its own picture, best rated titles first; genres with few titles choose first. */
export function genreArt(names: string[], pool: Item[] | undefined): Record<string, Item> { const used = new Set<string>(), out: Record<string, Item> = {}, of = (n: string) => (pool ?? []).filter(i => i.Genres?.includes(n)); for (const n of [...names].sort((a, b) => of(a).length - of(b).length)) { const own = of(n), it = own.find(i => !used.has(i.Id)) ?? own[0]; if (it) { used.add(it.Id); out[n] = it; } } return out; }

// ---------- what is already here ----------
/** Looks for a title in anything fetched before: that is enough to draw its page while the details arrive. */
export function knownItem(all: unknown[], id: string | undefined): Item | undefined { if (!id) return; for (const d of all) { const l = Array.isArray(d) ? d : d && typeof d === 'object' ? ('Items' in d ? (d as Page).Items : 'pages' in d ? (d as { pages: Page[] }).pages.flatMap(p => p?.Items ?? []) : 'added' in d ? [...(d as unknown as HomePicks).added, ...(d as unknown as HomePicks).like] : []) : [], hit = (l as Item[]).find(i => i && typeof i === 'object' && i.Id === id && i.BackdropImageTags); if (hit) return hit; } }
/** Changes a title's watched state wherever it is on screen. */
export function patchItem(x: unknown, id: string, f: (u: UserData) => UserData): unknown {
  const one = (i: Item): Item => (i?.Id === id && i.UserData ? { ...i, UserData: f(i.UserData) } : i); if (Array.isArray(x)) return x.map(i => (i && typeof i === 'object' && 'Id' in i ? one(i) : i));
  if (x && typeof x === 'object') { if ('pages' in x) return { ...x, pages: (x as { pages: unknown[] }).pages.map(p => patchItem(p, id, f)) }; if ('Items' in x) return { ...x, Items: (x as Page).Items.map(one) }; if ('Id' in x) return one(x as Item); } return x;
}
