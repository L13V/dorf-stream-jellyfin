// The Anime page: every movie or show library with "anime" in its name. Without one, titles marked as anime (a tag or a genre) make it up.
// The owner wants those titles to stay in Movies and Shows too, so only this page looks in chosen libraries; everything else looks everywhere.
import { CARD_FIELDS, type JellyfinClient, type Params } from './client';
import type { Item, Page } from './types';
export type Shelf = 'Movie' | 'Series' | 'Anime';
/** `ids`: the anime libraries. `mark`: what marks a title as anime when there is no such library. `has`: whether there is an Anime page. */
export interface Shelves { has: boolean; ids: string[]; mark?: Params }
const VIDEO = new Set([undefined, 'unknown', 'movies', 'tvshows']);
/** "Anime", "Anime Movies", "4K anime", "Animé", but not "Animated". */
export const isAnime = (v: Item) => VIDEO.has(v.CollectionType) && /(^|[^a-z])anim[eé]s?(?![a-zé])|アニメ/i.test(v.Name);
/** Someone who hides the anime library from their home screen does not get the page. */
export async function findShelves(c: JellyfinClient): Promise<Shelves> {
  const ids = (await c.views()).filter(isAnime).map(v => v.Id); if (ids.length) return { has: true, ids };
  const mark = (await c.views(true)).some(isAnime) ? undefined : await findMark(c); return { has: !!mark, ids, mark };
}
/** The tag or the genre, whichever has more titles. One or two marked titles do not make a page. */
async function findMark(c: JellyfinClient): Promise<Params | undefined> {
  const both = { includeItemTypes: 'Movie,Series' }, genre = (await c.genres(both)).find(g => /^(anim[eé]|アニメ)$/i.test(g.Name)), marks: Params[] = [{ tags: 'anime' }, ...(genre ? [{ genreIds: genre.Id }] : [])], n = await Promise.all(marks.map(m => c.page({ ...both, ...m, limit: 0 }).then(r => r.TotalRecordCount))), top = Math.max(...n);
  return top >= 3 ? marks[n.indexOf(top)] : undefined;
}
/** Says nothing on a page that is all anime. */
const DULL = /^(anim[eé]|アニメ|animation)$/i;
/** The question behind a page: which types, and for Anime also where. */
export const kindOf = (t: string) => (t === 'Anime' ? { includeItemTypes: 'Movie,Series', shelf: t } : { includeItemTypes: t });
export const NOUNS: Record<string, string> = { Movie: 'movies', Series: 'shows', Anime: 'anime' };
export const nounOf = (t: string) => NOUNS[t] ?? 'movies and shows';

// ---------- several libraries as one list ----------
// Jellyfin looks in one library or in all of them. Two or three are asked separately, each in the wanted order, and then woven together.
const KEYS: Record<string, (i: Item) => string | number | undefined> = { SortName: i => (i.SortName ?? i.Name).toLowerCase(), DateCreated: i => i.DateCreated, PremiereDate: i => i.PremiereDate, CommunityRating: i => i.CommunityRating, CriticRating: i => i.CriticRating, Runtime: i => i.RunTimeTicks };
const shuffled = (l: Item[]) => l.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
function weave(lists: Item[][], by: string, down: boolean) {
  if (by === 'Random') return shuffled(lists.flat()); const key = KEYS[by] ?? KEYS.SortName, at = lists.map(() => 0), out: Item[] = [], n = lists.reduce((a, l) => a + l.length, 0);
  const first = (a: Item, b: Item) => { const x = key(a), y = key(b); if (x === y) return false; if (x === undefined) return !down; if (y === undefined) return down; return down ? x > y : x < y; }; // what has no value counts as the lowest, as in Jellyfin
  while (out.length < n) { let k = -1; lists.forEach((l, i) => { if (at[i] < l.length && (k < 0 || first(l[at[i]], lists[k][at[k]]))) k = i; }); out.push(lists[k][at[k]++]); } return out;
}
const page = (Items: Item[], TotalRecordCount: number): Page => ({ Items, TotalRecordCount, StartIndex: 0 }), NEAR = 120, KEEP = 5 * 60_000, orders = new WeakMap<JellyfinClient, Map<string, { at: number; ids: Promise<string[]> }>>();
export async function itemsOn(c: JellyfinClient, params: Params, signal?: AbortSignal): Promise<Page> {
  const { ids: within, mark } = await c.shelves(); if (mark) return c.page({ ...params, ...mark }, signal);
  const one = (more: Params) => c.page({ ...params, ...more, collapseBoxSetItems: false }, signal); if (!within.length) return page([], 0); if (within.length === 1) return one({ parentId: within[0] });
  const start = +(params.startIndex ?? 0), end = params.limit === undefined ? Infinity : start + +params.limit!, by = String(params.sortBy ?? 'SortName').split(',')[0], down = params.sortOrder === 'Descending', count = (l: Page[]) => l.reduce((a, p) => a + p.TotalRecordCount, 0), each = (more: Params) => Promise.all(within.map(parentId => one({ ...more, parentId })));
  if (params.limit === 0) return page([], count(await each({})));
  const fields = 'fields' in params ? params.fields : CARD_FIELDS;
  // Near the beginning the first few of each are enough. A random order has to stay the same from page to page, so it is always made whole.
  if (end <= NEAR && (by !== 'Random' || params.startIndex === undefined)) { const l = await each({ startIndex: 0, limit: end, fields: [fields, 'SortName'].filter(Boolean).join() }); return page(weave(l.map(p => p.Items), by, down).slice(start, end), count(l)); }
  const known = orders.get(c) ?? new Map<string, { at: number; ids: Promise<string[]> }>(), name = JSON.stringify([within, { ...params, startIndex: 0, limit: 0, fields: 0 }]); orders.set(c, known); let o = known.get(name);
  if (!o || Date.now() - o.at > KEEP) { const ids = Promise.all(within.map(parentId => c.page({ ...params, parentId, collapseBoxSetItems: false, startIndex: undefined, limit: undefined, fields: 'SortName,DateCreated', enableImages: false, enableUserData: false }))).then(l => weave(l.map(p => p.Items), by, down).map(i => i.Id)); ids.catch(() => known.delete(name)); known.set(name, o = { at: Date.now(), ids }); }
  const ids = await o.ids, want = ids.slice(start, end); if (!want.length) return page([], ids.length);
  const got = (await c.page({ ids: want.join(), fields, limit: want.length }, signal)).Items; return page(want.map(id => got.find(i => i.Id === id)).filter(i => !!i), ids.length);
}
/** What occurs on a page: the server says it for each library. For marked titles it cannot, so there it is read off the best rated 500. */
async function occurs(c: JellyfinClient, ask: (parentId?: string) => Promise<Item[]>, read: (i: Item) => Item[]): Promise<Item[]> {
  const { ids, mark } = await c.shelves(), l = mark ? (await c.page({ includeItemTypes: 'Movie,Series', sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 500, fields: 'Genres', ...mark })).Items.map(read) : await Promise.all(ids.map(ask));
  const all = l.length === 1 ? l[0] : l.flat().filter((g, i, a) => a.findIndex(x => x.Name === g.Name) === i).sort((a, b) => a.Name.localeCompare(b.Name)); return all.filter(g => !DULL.test(g.Name));
}
const named = (Name: string) => ({ Id: Name, Name, Type: 'Genre' }) as Item;
export const genresOn = (c: JellyfinClient, ask: (parentId?: string) => Promise<Item[]>) => occurs(c, ask, i => (i.Genres ?? []).map(named));
export const ratingsOn = (c: JellyfinClient, ask: (parentId?: string) => Promise<string[]>) => occurs(c, p => ask(p).then(l => l.map(named)), i => (i.OfficialRating ? [named(i.OfficialRating)] : [])).then(l => l.map(x => x.Name));
