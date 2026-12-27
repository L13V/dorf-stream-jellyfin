import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { NavigationType, Router, type Location, type Navigator, type To } from 'react-router';
import { isClassic, pageScroll, toHash, toPath } from './host';
import { useArrival } from './remote';
import { getPrefs } from './prefs';

const text = (to: To) => typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}`;
/** The page to show for Jellyfin's current address, or null when Jellyfin should show its own. */
export function useOurPath() {
  const read = () => (isClassic() ? null : toPath(location.hash)), [p, set] = useState(read), now = useRef(p); now.current = p;
  useEffect(() => {
    let shown = false; const pop = (e: PopStateEvent) => { shown = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition; }; // a swipe back on a phone has its own motion already
    const f = () => { const to = read(), from = now.current; if (to === from) return; now.current = to; const page = (x: string | null) => x?.split('?')[0], html = document.documentElement; if (to && page(to) !== page(from) && !shown && getPrefs().previews && (from || html.classList.contains('dorf-film')) && !html.classList.contains('dorf-launch')) dissolve(() => set(to)); else set(to); shown = false; };
    addEventListener('popstate', pop, true); addEventListener('dorf:address', f); f(); return () => { removeEventListener('popstate', pop, true); removeEventListener('dorf:address', f); };
  }, []); return p;
}
/** One page melts into the next. Without it every change would pass through black. */
function dissolve(change: () => void) {
  const d = document as Document & { startViewTransition?(f: () => void): { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> } }, root = document.getElementById('dorf-root'); if (!d.startViewTransition || !root || document.hidden) return change();
  root.classList.add('swap'); const t = d.startViewTransition(() => flushSync(change)), end = () => setTimeout(() => root.classList.remove('swap'), 60); t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {}); t.finished.then(end, end);
}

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
