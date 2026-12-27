import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ask, HOME_ROWS, images, TITLES, type HomeRow, type Item, type JellyfinClient, type Shelf } from '@dorf/core';
import { useClient } from '../lib/session';
import { useAnime, useCompanion, useContinue, useFeatured, useHome, useViews } from '../lib/data';
import { Continue, Panels, Row, Section, Strip } from '../components/cards';
import { GenreExplorer } from '../components/genres';
import { Hero } from '../components/hero';
import { fetchAhead } from '../components/media';
import { fetchSoon } from '../lib/queue';
import { Empty, Spinner } from '../components/ui';

/** Has the Movies, Shows or Anime page ready before anyone opens it. */
export function readyBrowse(c: JellyfinClient, qc: QueryClient, type: Shelf) {
  void qc.prefetchQuery(ask.featured(c, type)).then(() => { const it = qc.getQueryData<Item[]>(['featured', type])?.[0]; if (it) { fetchSoon(images.backdrop(c, it, 160)); fetchAhead(c, it); } });
  void qc.prefetchQuery(ask.best(c, type)); void qc.prefetchQuery(ask.newest(c, type)); void qc.prefetchQuery(ask.genres(c, type));
}

export function Home() {
  const plugin = useCompanion(), top = useFeatured(), cont = useContinue(), home = useHome(top.data).data, views = useViews().data, anime = !!useAnime()?.has; const c = useClient(), qc = useQueryClient(), ready = !!home;
  useEffect(() => { if (!ready) return; const t = setTimeout(() => { readyBrowse(c, qc, 'Movie'); setTimeout(() => readyBrowse(c, qc, 'Series'), 700); if (anime) setTimeout(() => readyBrowse(c, qc, 'Anime'), 1400); }, 2600); return () => clearTimeout(t); }, [ready, anime, c, qc]);
  if (top.isPending) return <div className="fill"><Spinner big /></div>;
  if (!top.data?.length && !cont.data?.length && !views?.length) return <Empty title="Nothing here yet" text="Your server has no movies or shows this profile can see." />;
  const rows: Record<HomeRow, () => ReactNode> = {
    continue: () => <Continue items={cont.data ?? (cont.isPending ? undefined : [])} />, added: () => <Row title={TITLES.added} items={home?.added} lead />, like: () => home?.seed && <Section title={<>{TITLES.like} <em>{home.seed.name}</em></>}><Panels items={home.like} /></Section>,
    top: () => <TopTen popular={!!plugin?.popular} />, mood: () => <GenreExplorer types="Movie,Series" skip={home?.shown} />,
  };
  return <div className="page home">{!!top.data?.length && <Hero items={top.data} />}
    <div className={top.data?.length ? 'rows lifted' : 'rows'}>{HOME_ROWS.map(k => <Fragment key={k}>{rows[k]()}</Fragment>)}</div></div>;
}
function TopTen({ popular }: { popular: boolean }) {
  const c = useClient(), [type, setType] = useState<'Series' | 'Movie'>('Series'), q = useQuery(ask.top(c, type, popular));
  if (q.data && q.data.length < 4) return null;
  return <Section title={popular ? TITLES.top : TITLES.topRated} side={<div className="seg" role="tablist" aria-label="Top 10">{(['Series', 'Movie'] as const).map(t => <button key={t} role="tab" aria-selected={t === type} onClick={() => setType(t)}>{t === 'Series' ? 'Shows' : 'Movies'}</button>)}</div>}><div className="swap" key={type}><Strip id={'top' + type} items={q.data} ranked /></div></Section>;
}
