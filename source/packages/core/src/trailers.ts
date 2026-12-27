// Which trailer to show for a title. Playing it is up to the website and the TV app.
import type { JellyfinClient } from './client';
import type { KeyValueStore } from './platform';
import type { Item } from './types';
export const TUBE_HOST = 'https://www.youtube-nocookie.com', /** Most trailers open with a rating card. */ TUBE_SKIP = 7, /** Seconds. Anything shorter is an ad rather than a trailer. */ SHORT_CLIP = 45;
/** Proper trailers before teasers, TV spots and clips. */
const rank = (n = '') => (/official.*trailer|trailer.*official|main trailer/i.test(n) ? 0 : /trailer/i.test(n) ? 1 : 3) + (/teaser|spot|clip|review|now playing|tickets|featurette|behind|\bimax\b|anniversary|re-?release|recap/i.test(n) ? 4 : 0);
export const tubeId = (u: string) => /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(u)?.[1];
export const tubesOf = (it: Item) => [...new Set([...(it.RemoteTrailers ?? [])].sort((a, b) => rank(a.Name) - rank(b.Name)).map(t => tubeId(t.Url)).filter((x): x is string => !!x))].slice(0, 5);
/** A file on the server (`f`) or a video on YouTube (`y`). */
export interface Clip { f: string; y: string }
export const clipKey = (x: Clip) => x.f || x.y;
/** Everything that could play for a title: a trailer in the library first, then a clip the plugin cut, then the ones its details list. */
export function clipsOf(c: JellyfinClient, it: Item, local: Item[], o: { /** made by the plugin */ cuts: boolean; tubes: boolean }): Clip[] {
  const key = c.session?.token; return [...local.map(t => ({ f: c.url(`/Videos/${t.Id}/stream`, { static: true, ApiKey: key }), y: '' })), ...(o.cuts ? [{ f: c.url(`/DorfStream/Preview/${it.Id}`, { ApiKey: key }), y: '' }] : []), ...(o.tubes ? tubesOf(it).map(y => ({ f: '', y })) : [])];
}
/** Remembers how long each YouTube video is. Some shows list many short ads, none of them with a name; a real trailer goes before those. */
export class ClipLengths {
  private known: Map<string, number>;
  constructor(private store: KeyValueStore, private key = 'dorf.lengths') { let l: [string, number][] = []; try { l = JSON.parse(store.get(key) ?? '[]') as [string, number][]; } catch { /* start afresh */ } this.known = new Map(Array.isArray(l) ? l : []); }
  learn(id: string, seconds: number) { const s = Math.round(seconds); if (this.known.get(id) === s) return; this.known.set(id, s); this.store.set(this.key, JSON.stringify([...this.known].slice(-500))); }
  /** The one to play: not one that failed, and a short one only when there is nothing longer. */
  best(list: Clip[] | undefined, failed: string[]): Clip | undefined { const worth = (x: Clip) => { const s = x.y ? this.known.get(x.y) : undefined; return s === undefined || s >= SHORT_CLIP ? 1000 : s; }; return list?.filter(x => !failed.includes(clipKey(x))).map((x, n) => ({ x, n })).sort((a, b) => worth(b.x) - worth(a.x) || a.n - b.n)[0]?.x; }
}
