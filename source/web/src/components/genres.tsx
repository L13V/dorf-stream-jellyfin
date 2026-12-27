import { ask, genreHue, moodsOf, notShown, TITLES } from '@dorf/core';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useClient } from '../lib/session';
import { useGenres } from '../lib/data';
import { Section, Strip } from './cards';
import { cx } from './ui';
/** One strip for every genre, instead of a strip per genre. */
export function GenreExplorer({ types, skip }: { types: string; skip?: string[] }) {
  const c = useClient(), all = useGenres(types).data, names = useMemo(() => moodsOf(all), [all]), [pick, setPick] = useState<string | null>(null), g = pick ?? names[0];
  const q = useQuery(ask.mood(c, types, g));
  const items = useMemo(() => notShown(q.data, skip), [q.data, skip]);
  if (!names.length) return null;
  return <Section title={TITLES.mood} more={types === 'Anime' ? `/anime?genre=${encodeURIComponent(g)}&view=all` : `/genre/${encodeURIComponent(g)}`}><div className="moods" role="tablist" aria-label="Genres">{names.map(n => <button key={n} role="tab" aria-selected={n === g} className={cx(n === g && 'on')} style={{ '--h': genreHue(n) } as React.CSSProperties} onClick={() => setPick(n)}>{n}</button>)}</div><div className="swap" key={g}><Strip id={'mood' + g} items={items} /></div></Section>;
}
