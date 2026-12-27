import { Component, StrictMode, useEffect, useState, type ReactNode, useRef, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, type JellyfinClient } from '@dorf/core';
import hanken from '@fontsource-variable/hanken-grotesk/wght.css?inline';
import archivo from '@fontsource-variable/archivo/wdth.css?inline';
import styles from './styles.css?inline';
import { inApp, watchApps } from './lib/apps';
import { cachedUser, forget, keep, ownPassword, restore } from './lib/cache';
import { holdPictures, holdScroll, hostClient, isClassic, setClassic, stepAside, syncHost, watchAddress, watchLine, mendLoader, keepWheel, toPath } from './lib/host';
import { HashRouter, useOurPath } from './lib/router';
import { SessionProvider } from './lib/session';
import { getPrefs, onPrefs } from './lib/prefs';
import { moodHost, skyRef } from './lib/mood';
import { startRemote } from './lib/remote';
import { setShadow } from './lib/shadow';
import { Nav } from './components/nav';
import { Player } from './components/player';
import { Door } from './components/door';
import { atDoor, goWished, signedIn } from './lib/door';
import { useOpening, useVideoPage } from './lib/player';
import { cancel, carryOn, launching, watchBack, watchStrays } from './lib/launch';
import { remember } from './lib/head';
import { watchWire } from './lib/wire';
import { Empty, Spinner, Toasts } from './components/ui';
import { Home } from './pages/home';
import { Browse, Genre, Library, MyList } from './pages/browse';
import { Title } from './pages/title';
import { Search } from './pages/search';
import { Requests } from './pages/requests';
import { Settings } from './pages/settings';
import { AdminDoor } from './pages/admin';

const queries = () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status < 500) } } });
/** If anything of ours breaks, step aside and let Jellyfin show its own page. */
class Safety extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } last = 0; retry = () => { if (this.state.bad && !isClassic()) this.setState({ bad: false }); }; componentDidMount() { addEventListener('dorf:address', this.retry); } componentWillUnmount() { removeEventListener('dorf:address', this.retry); } componentDidCatch(e: unknown) { // First time: throw away anything saved and start fresh. Again soon after: let Jellyfin show its own page.
    if (performance.now() - this.last > 20_000 || !this.last) { this.last = performance.now(); console.error('[Dorf-Stream] starting fresh after an error', e); forget(); queueMicrotask(() => this.setState({ bad: false })); return; } console.error('[Dorf-Stream] falling back to the classic page', e); document.documentElement.classList.remove('dorf-on', 'dorf-locked', 'dorf-player', 'dorf-film'); stepAside(); syncHost(); } render() { return this.state.bad ? null : this.props.children; } }

const fresh = (client: JellyfinClient) => { client.onItem = remember; const qc = queries(); restore(qc, client.userId); return { client, qc }; };
function Signed({ who, path, film, page, on, onFail }: { who: { client: JellyfinClient; qc: QueryClient }; path: string; film: boolean; page: boolean; on: boolean; onFail(): void }) {
  return <QueryClientProvider client={who.qc}><SessionProvider key={who.client.session!.token} client={who.client} onFail={onFail} wait={<div className="fill"><Spinner big /></div>}>{on && <HashRouter path={path}><div className="sky" ref={skyRef} /><Nav /><main><Routes>
    <Route path="/" element={<Home />} /><Route path="/movies" element={<Browse key="m" type="Movie" />} /><Route path="/shows" element={<Browse key="s" type="Series" />} /><Route path="/anime" element={<Browse key="a" type="Anime" />} /><Route path="/mylist" element={<MyList />} /><Route path="/genre/:name" element={<Genre />} /><Route path="/library/:id" element={<Library />} /><Route path="/title/:id" element={<Title />} /><Route path="/search" element={<Search />} /><Route path="/requests" element={<Requests />} /><Route path="/settings/:page?" element={<Settings />} /><Route path="/admin/*" element={<AdminDoor />} /><Route path="*" element={<div className="fill"><Empty title="That page does not exist" /></div>} />
  </Routes></main></HashRouter>}{film && <Player page={page} />}<Toasts /></SessionProvider></QueryClientProvider>;
}
function App() {
  const path = useOurPath(), [who, setWho] = useState<{ client: JellyfinClient; qc: QueryClient } | null>(() => { const c = hostClient(); return c ? fresh(c) : null; }), [failed, setFailed] = useState(false);
  // Follow Jellyfin's sign-in: appear once someone is signed in, start clean when the person changes.
  useEffect(() => { const look = () => { const c = hostClient(); setWho(w => !c ? null : w && w.client.session!.token === c.session!.token ? w : fresh(c)); }; look(); const t = setInterval(look, 150); addEventListener('dorf:address', look); return () => { clearInterval(t); removeEventListener('dorf:address', look); }; }, []);
  if (who) signedIn();
  useEffect(() => { if (!who) return; const stop = keep(who.qc, who.client.userId), t = setTimeout(() => carryOn(who.client), 0); return () => { stop(); clearTimeout(t); }; }, [who]);
  const ready = !!who && !failed, on = path !== null && ready, page = useVideoPage(), opening = useOpening(), film = ready && (page || !!opening);
  // Nobody signed in, and this is where Jellyfin would ask: our sign-in page, which dissolves into the home page afterwards.
  const [, look] = useState(0), door = !who && atDoor(), [leaving, setLeaving] = useState(false), stood = useRef(false); useEffect(() => { if (who) return; const f = () => look(n => n + 1), t = setInterval(f, 400); addEventListener('dorf:address', f); return () => { clearInterval(t); removeEventListener('dorf:address', f); }; }, [who]);
  useLayoutEffect(() => { document.documentElement.classList.toggle('dorf-door', door); if (door) { stood.current = true; return; } if (!stood.current) return; stood.current = false; if (!who) return; goWished(); setLeaving(true); const t = setTimeout(() => setLeaving(false), 900); return () => clearTimeout(t); }, [door, who]);
  useEffect(() => { document.documentElement.classList.toggle('dorf-player', film); document.documentElement.classList.toggle('dorf-film', film && !on); document.getElementById('dorf-root')?.classList.toggle('film', film && !on); }, [film, on]);
  useEffect(() => { document.documentElement.classList.toggle('dorf-on', on || door); if (on) document.title = 'Dorf-Stream'; else if (who) who.qc.invalidateQueries({ predicate: q => ['continue', 'upnext', 'item', 'episodes', 'seeds'].includes(String(q.queryKey[0])), refetchType: 'none' }); }, [on, who, door]);
  // The classic profile page does not offer a password change either when another service keeps the password.
  useEffect(() => { const f = () => document.documentElement.classList.toggle('dorf-nopw', /^#\/userprofile/.test(location.hash) && toPath(location.hash) !== null && ownPassword(who && cachedUser(who.client.userId)) === false); f(); addEventListener('dorf:address', f); return () => removeEventListener('dorf:address', f); }, [who]);
  useEffect(() => { if (!who) return; const f = () => who.qc.invalidateQueries({ predicate: q => ['continue', 'upnext', 'item', 'episodes', 'seeds'].includes(String(q.queryKey[0])) }); addEventListener('dorf:watched', f); return () => removeEventListener('dorf:watched', f); }, [who]);
  useEffect(() => () => document.documentElement.classList.remove('dorf-on', 'dorf-player', 'dorf-film'), []);
  if (on && (window as { __dorfBreak?: boolean }).__dorfBreak) throw new Error('broken on purpose by the test');
  if (door || leaving) return <>{on && <Signed who={who!} path={path!} film={film} page={page} onFail={() => { setFailed(true); syncHost(); }} on />}<Door gone={!door} /></>;
  if (!on && !film) return null;
  return <Signed who={who!} path={path!} film={film} page={page} on={on} onFail={() => { setFailed(true); syncHost(); }} />;
}
/** An address that Jellyfin shows by itself: the dashboard, the settings of a plugin, music, live TV. Signing in and films have screens of ours. */
const jellyfins = () => /^#\/?\w/.test(location.hash) && toPath(location.hash) === null && !/^#\/?(login|startup|video)\b/i.test(location.hash);
/** Takes away the first screen the plugin put into the page, once ours or Jellyfin's stands in its place. */
function endBoot(now = false) { const html = document.documentElement; if (!html.classList.contains('dorf-boot')) return; const t0 = Date.now(), look = () => { if (now || html.classList.contains('dorf-on') || html.classList.contains('dorf-player') || isClassic() || jellyfins() || Date.now() - t0 > 12_000) { html.classList.remove('dorf-boot'); document.getElementById('dorf-boot')?.remove(); } else setTimeout(look, 30); }; look(); }
function start() {
  if (document.getElementById('dorf-root')) return;
  // A sign-in service opens Jellyfin in a hidden frame for a moment. Nothing of ours is needed there.
  try { if (parent !== window && /\/sso\//i.test(parent.location.pathname)) return endBoot(true); } catch { /* another site's frame */ }
  // Stay out of the way where this cannot work well: browsers that are too old, and the apps that play video outside the page.
  const w = window as { __dorf?: { apps?: boolean } }, ua = navigator.userAgent;
  if (!('attachShadow' in Element.prototype) || !CSS.supports?.('color', 'color-mix(in srgb, red, blue)') || !CSS.supports('inset', '0')) return console.info('[Dorf-Stream] this browser is too old for the new look; showing Jellyfin as it is'), endBoot(true);
  if (/JellyfinMediaPlayer|QtWebEngine/i.test(ua) || (inApp() && !w.__dorf?.apps && /Android|iPhone|iPad|Mobile/i.test(ua))) return endBoot(true);
  // Other plugins listen for single letters as shortcuts, and cannot see that the letter is being typed into one of our text boxes. Keep typing to ourselves.
  for (const type of ['keydown', 'keypress', 'keyup'] as const) addEventListener(type, e => { const t = e.composedPath()[0]; if (e.key?.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && t instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(t.tagName) && t.getRootNode() === document.getElementById('dorf-root')?.shadowRoot) e.stopImmediatePropagation(); }, true);
  watchApps(() => { if (!launching()) return false; cancel(); return true; }); keepWheel(); watchBack(); watchStrays(); watchWire(); watchLine(); mendLoader(); watchAddress(); holdScroll(); holdPictures();
  const outer = document.createElement('style'); outer.id = 'dorf-outer';
  outer.textContent = `${hanken}\n${archivo}\n#jellyfinEnhancedUserPrefsLink,#jellyfinEnhancedUserMenuLink,#jellyfinEnhancedSettingsLink,#je-header-launcher,#je-header-launcher-panel,#jellyfin-enhanced-panel{display:none!important}html.dorf-nopw form:has(#txtCurrentPassword),html.dorf-nopw #btnResetPassword{display:none!important}html.dorf-settings .toastContainer{opacity:0!important;pointer-events:none!important}html.dorf-on{background:#0f0e18!important;overflow-y:auto!important;scrollbar-color:#3a3a42 transparent}html.dorf-on body{background:#0f0e18!important;overflow:visible!important;height:auto!important}html.dorf-on.dorf-locked{overflow:hidden!important}html.dorf-on body>:not(#dorf-root):not(.dialogContainer):not(.dialogBackdrop):not(.toastContainer):not(.videoPlayerContainer):not(script):not(style){display:none!important}html:not(.dorf-on):not(.dorf-player) #dorf-root{display:none}#dorf-root{display:block;position:relative}html.dorf-player #dorf-root{z-index:1001}html.dorf-film{overflow:hidden!important;background:#000!important}html.dorf-film #dorf-root{position:fixed;inset:0}::view-transition-old(root),::view-transition-new(root){animation-duration:.26s;animation-timing-function:cubic-bezier(.3,0,.3,1)}html.dorf-quiet .dialogContainer,html.dorf-quiet .dialogBackdrop,html.dorf-launch .dialogContainer,html.dorf-launch .dialogBackdrop,html.dorf-door .dialogContainer,html.dorf-door .dialogBackdrop,html.dorf-door .toastContainer{opacity:0!important;pointer-events:none!important}html.dorf-film video.htmlvideoplayer.dorf-fill{object-fit:cover!important}html.dorf-film #pause-screen-overlay{display:none!important}html.dorf-film .skinHeader,html.dorf-film header.MuiAppBar-root,html.dorf-film .videoOsdBottom,html.dorf-film .upNextContainer,html.dorf-film .syncPlayContainer{visibility:hidden!important;pointer-events:none!important}html.dorf-player .videoPlayerContainer{animation-name:dorf-in!important;animation-duration:1ms!important}@keyframes dorf-in{from{opacity:.99}to{opacity:1}}html.dorf-film .videoSubtitles{transition:bottom .25s;bottom:4vh}html.dorf-film.dorf-controls .videoSubtitles{bottom:190px}html.dorf-film .videoSubtitlesInner,html.dorf-film .videoSecondarySubtitlesInner{background:none;font-family:"Hanken Grotesk Variable",sans-serif;font-weight:550;text-shadow:0 2px 5px rgba(0,0,0,.95),0 0 14px rgba(0,0,0,.6)}html.dorf-film .skip-button-container{z-index:1002;bottom:9vh;transition:bottom .25s}html.dorf-film.dorf-controls .skip-button-container{bottom:200px}html.dorf-film .skip-button{margin-right:4vw;padding:14px 26px;border-radius:999px;background:#fff;color:#0a0a0f;font:650 17px "Hanken Grotesk Variable",sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.45)}html.dorf-film .skip-button:hover{background:#dfe3ee}#dorf-back{position:fixed;right:16px;bottom:16px;z-index:99999;padding:10px 16px;border:0;border-radius:6px;background:#fff;color:#0a0a0c;font:600 14px "Hanken Grotesk Variable",sans-serif;cursor:pointer}`;
  document.head.appendChild(outer);
  const el = document.createElement('div'); el.id = 'dorf-root'; const shadow = el.attachShadow({ mode: 'open' }), css = document.createElement('style'), app = document.createElement('div'), layer = document.createElement('div'); css.textContent = styles; app.className = 'app'; layer.className = 'app layer'; shadow.append(css, app, layer); document.body.appendChild(el); setShadow(shadow, layer); moodHost(el);
  startRemote(el);
  el.classList.add('first'); setTimeout(() => el.classList.remove('first'), 1600); // nothing fades in on the first frame
  const still = () => el.classList.toggle('still', !getPrefs().previews); onPrefs(still); still();
  // Drawn at once, before Jellyfin's own code gets its turn.
  flushSync(() => createRoot(app).render(<StrictMode><Safety><App /></Safety></StrictMode>)); endBoot();
  // The way back from the classic page.
  const back = document.createElement('button'); back.id = 'dorf-back'; back.textContent = 'Back to the new look'; back.onclick = () => { if (isClassic()) setClassic(false); else location.hash = /configurationpage/.test(location.hash) ? '#/dashboard/plugins' : /livetv/.test(location.hash) ? '#/dashboard/livetv' : '#/dashboard'; }; const sync = () => { const theirs = !isClassic() && /^#\/(configurationpage|dashboard|metadata)/.test(location.hash) && toPath(location.hash) === null, show = theirs || (isClassic() && /^#\/(home|details|search|movies|tv|dashboard)/.test(location.hash)); back.textContent = theirs ? 'Back to the dashboard' : 'Back to the new look'; if (show && !back.isConnected) document.body.appendChild(back); if (!show) back.remove(); }; addEventListener('dorf:address', sync); sync();
}
if (document.body) start(); else addEventListener('DOMContentLoaded', start);
