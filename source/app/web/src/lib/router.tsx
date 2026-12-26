import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavigationType, Router, type Location, type Navigator, type To } from 'react-router';
import { isClassic, pageScroll, toHash, toPath } from './host';
import { useArrival } from './remote';

const text = (to: To) => typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}`;
/** The page to show for Jellyfin's current address, or null when Jellyfin should show its own. */
export function useOurPath() { const read = () => (isClassic() ? null : toPath(location.hash)), [p, set] = useState(read); useEffect(() => { const f = () => set(read()); addEventListener('dorf:address', f); f(); return () => removeEventListener('dorf:address', f); }, []); return p; }

const places = new Map<string, number>();
export function HashRouter({ path, children }: { path: string; children: ReactNode }) {
  const forward = useRef(false);
  const nav = useMemo<Navigator>(() => {
    const full = (to: To) => { const t = text(to), here = toPath(location.hash) ?? '/'; return t.startsWith('?') || t === '' ? here.split('?')[0] + t : t; };
    const move = (h: () => void, keep?: boolean) => { forward.current = !keep; h(); };
    return { createHref: to => toHash(full(to)), go: n => history.go(n), push: to => move(() => { history.pushState(null, '', toHash(full(to))); }), replace: to => { const t = full(to), same = t.split('?')[0] === (toPath(location.hash) ?? '').split('?')[0]; // A changed filter or season is not a new page, so Jellyfin does not need to hear about it.
      if (same) history.replaceState(history.state, '', toHash(t)); else move(() => { location.replace(toHash(t)); }, true); } };
  }, []);
  const loc = useMemo<Location>(() => { const [pathname, search] = path.split('?'); return { pathname, search: search ? '?' + search : '', hash: '', state: null, key: path } as Location; }, [path]), page = loc.pathname; useArrival(path);
  // New pages open at the top; going back returns to where you were.
  useEffect(() => { const f = () => { if (document.documentElement.classList.contains('dorf-on')) places.set(page, scrollY); }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, [page]);
  useLayoutEffect(() => { const y = forward.current ? 0 : places.get(page) ?? 0; forward.current = false; let n = 0, stop = false; const go = () => { if (stop) return; pageScroll(y); if (y && Math.abs(scrollY - y) > 4 && n++ < 40) requestAnimationFrame(go); }; go(); const quit = () => { stop = true; }; addEventListener('wheel', quit, { once: true, passive: true }); return () => { stop = true; removeEventListener('wheel', quit); }; }, [page]);
  return <Router location={loc} navigator={nav} navigationType={NavigationType.Push}>{children}</Router>;
}
