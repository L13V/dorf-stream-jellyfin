// The full lists: how they can be asked for in a sentence, and the letters beside them.
import type { JellyfinClient } from './client';
import { kindOf } from './shelves';
export type ListParams = Record<string, string | number | boolean | undefined>;
export const SORTS: Record<string, { label: string; by: string; desc?: boolean }> = { az: { label: 'A to Z', by: 'SortName' }, new: { label: 'newest first', by: 'DateCreated', desc: true }, released: { label: 'by release date', by: 'PremiereDate', desc: true }, rating: { label: 'best rated first', by: 'CommunityRating', desc: true }, critics: { label: 'by critics', by: 'CriticRating', desc: true }, runtime: { label: 'shortest first', by: 'Runtime' }, random: { label: 'at random', by: 'Random' } };
export interface Filter { watch: string; genre: string; decade: string; cert: string; quality: string; sort: string }
export const NO_FILTER: Filter = { watch: '', genre: '', decade: '', cert: '', quality: '', sort: 'az' };
type Choice = { value: string; label: string };
/** The words in "Show me all kinds of movies from any year ..." and what each can become. */
export const WORDS = {
  watch: [{ value: '', label: 'all' }, { value: 'unseen', label: 'unwatched' }, { value: 'started', label: 'half-finished' }, { value: 'seen', label: 'watched' }] as Choice[],
  genre: (names: string[]): Choice[] => [{ value: '', label: 'kinds of' }, ...names.map(n => ({ value: n, label: n.toLowerCase() }))],
  decade: [{ value: '', label: 'any year' }, ...[2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950].map(d => ({ value: String(d), label: `the ${d}s` }))] as Choice[],
  cert: (l: string[]): Choice[] => [{ value: '', label: 'for any age' }, ...l.map(r => ({ value: r, label: r }))],
  quality: [{ value: '', label: 'any quality' }, { value: '4k', label: '4K' }, { value: 'hd', label: 'HD' }] as Choice[],
  sort: (leave: string[] = []): Choice[] => Object.keys(SORTS).filter(k => !leave.includes(k)).map(value => ({ value, label: SORTS[value].label })),
};
/** The sentence as a question to the server. */
export function listParams(types: string, f: Partial<Filter>): ListParams {
  const s = SORTS[f.sort || 'az'] ?? SORTS.az; return { ...kindOf(types), sortBy: s.by + (s.by === 'SortName' ? '' : ',SortName'), sortOrder: s.desc ? 'Descending' : 'Ascending', genres: f.genre || undefined, years: f.decade ? Array.from({ length: 10 }, (_, i) => +f.decade! + i).join(',') : undefined, officialRatings: f.cert || undefined, isPlayed: f.watch === 'seen' ? true : f.watch === 'unseen' ? false : undefined, filters: f.watch === 'started' ? 'IsResumable' : undefined, is4K: f.quality === '4k' ? true : undefined, isHd: f.quality === 'hd' ? true : undefined };
}

// ---------- letters ----------
export const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], LAST_LETTER = LETTERS.length - 1, ALL_LETTERS = -1;
export const spokenLetter = (i: number) => (i === 0 ? 'a number or symbol' : LETTERS[i]);
/** Where each letter begins in the list, as positions, with the total at the end. The server counts, so its own order decides ("The Matrix" is under M). */
export async function findLetters(c: JellyfinClient, params: ListParams, total: number, signal?: AbortSignal): Promise<number[]> {
  const starts: number[] = Array(LETTERS.length + 1).fill(0); starts[LETTERS.length] = total; let next = 1;
  const work = async () => { while (next <= LAST_LETTER) { const i = next++; starts[i] = (await c.items({ ...params, sortBy: undefined, sortOrder: undefined, nameLessThan: LETTERS[i], limit: 0, fields: undefined, enableImageTypes: undefined }, signal)).TotalRecordCount; } };
  await Promise.all([work(), work(), work(), work()]); return starts;
}
export const letterFilled = (starts: number[], i: number) => starts[i + 1] > starts[i];
export const letterAt = (starts: number[], n: number) => { let i = LAST_LETTER; while (i > 0 && (starts[i] > n || starts[i] === starts[i + 1])) i--; return i; };
/** One letter as a question to the server, for lists in another order than A to Z. */
export const onlyLetter = (i: number): ListParams => (i === 0 ? { nameLessThan: 'A' } : i === LAST_LETTER ? { nameStartsWithOrGreater: 'Z' } : { nameStartsWith: LETTERS[i] });
