import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useClient } from '../lib/session';
import { useGenres } from '../pages/home';
import { Section, Strip } from './cards';
import { cx } from './ui';
const HUES: Record<string, number> = { Action: 8, 'Action & Adventure': 14, Adventure: 30, Animation: 188, Comedy: 44, Crime: 222, Documentary: 96, Drama: 268, Family: 152, Fantasy: 288, History: 24, Horror: 354, Music: 318, Mystery: 244, Romance: 338, 'Science Fiction': 202, 'Sci-Fi & Fantasy': 210, Thriller: 348, War: 74, 'War & Politics': 68, Western: 20 };
export const genreHue = (g: string) => HUES[g] ?? [...g].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 360;
/** One strip for every genre, instead of a strip per genre. */
export function GenreExplorer({ types, skip }: { types: string; skip?: string[] }) {
  const c = useClient(), all = useGenres(types).data, names = useMemo(() => { const n = (all ?? []).map(g => g.Name).slice(0, 18), first = n.find(x => /Sci/.test(x)); return first ? [first, ...n.filter(x => x !== first)] : n; }, [all]), [pick, setPick] = useState<string | null>(null), g = pick ?? names[0];
  const q = useQuery({ queryKey: ['explore', types, g], enabled: !!g, staleTime: 10 * 60_000, queryFn: () => c.items({ includeItemTypes: types, genres: g, sortBy: 'Random', limit: 24 }).then(r => r.Items) });
  const items = useMemo(() => { const l = q.data, fresh = l?.filter(i => !skip?.includes(i.Id)); return fresh && fresh.length >= 7 ? fresh : l; }, [q.data, skip]);
  if (!names.length) return null;
  return <Section title="What are you in the mood for?" more={`/genre/${encodeURIComponent(g)}`}><div className="moods" role="tablist" aria-label="Genres">{names.map(n => <button key={n} role="tab" aria-selected={n === g} className={cx(n === g && 'on')} style={{ '--h': genreHue(n) } as React.CSSProperties} onClick={() => setPick(n)}>{n}</button>)}</div><div className="swap" key={g}><Strip id={'mood' + g} items={items} /></div></Section>;
}
