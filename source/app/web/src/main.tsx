import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, type JellyfinClient } from '@dorf/core';
import hanken from '@fontsource-variable/hanken-grotesk/wght.css?inline';
import archivo from '@fontsource-variable/archivo/wdth.css?inline';
import styles from './styles.css?inline';
import { forget, keep, restore } from './lib/cache';
import { getReady, holdPictures, holdScroll, hostClient, isClassic, setClassic, stepAside, syncHost, watchAddress, watchLine, mendLoader, keepWheel } from './lib/host';
import { HashRouter, useOurPath } from './lib/router';
import { SessionProvider } from './lib/session';
import { getPrefs, onPrefs } from './lib/prefs';
import { moodHost, skyRef } from './lib/mood';
import { startRemote } from './lib/remote';
import { setShadow } from './lib/shadow';
import { Nav } from './components/nav';
import { Player } from './components/player';
import { useOpening, useVideoPage } from './lib/player';
import { Empty, Spinner, Toasts } from './components/ui';
import { Home } from './pages/home';
import { Browse, Genre, Library, MyList } from './pages/browse';
import { Title } from './pages/title';
import { Search } from './pages/search';
import { Requests } from './pages/requests';

const queries = () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status < 500) } } });
/** If anything of ours breaks, step aside and let Jellyfin show its own page. */
class Safety extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } last = 0; retry = () => { if (this.state.bad && !isClassic()) this.setState({ bad: false }); }; componentDidMount() { addEventListener('dorf:address', this.retry); } componentWillUnmount() { removeEventListener('dorf:address', this.retry); } componentDidCatch(e: unknown) { // First time: throw away anything saved and start fresh. Again soon after: let Jellyfin show its own page.
    if (performance.now() - this.last > 20_000 || !this.last) { this.last = performance.now(); console.error('[Dorf-Stream] starting fresh after an error', e); forget(); queueMicrotask(() => this.setState({ bad: false })); return; } console.error('[Dorf-Stream] falling back to the classic page', e); document.documentElement.classList.remove('dorf-on', 'dorf-locked', 'dorf-player', 'dorf-film'); stepAside(); syncHost(); } render() { return this.state.bad ? null : this.props.children; } }

const fresh = (client: JellyfinClient) => { const qc = queries(); restore(qc, client.userId); return { client, qc }; };
function App() {
  const path = useOurPath(), [who, setWho] = useState<{ client: JellyfinClient; qc: QueryClient } | null>(null), [failed, setFailed] = useState(false);
  // Follow Jellyfin's sign-in: appear once someone is signed in, start clean when the person changes.
  useEffect(() => { const look = () => { const c = hostClient(); setWho(w => !c ? null : w && w.client.session!.token === c.session!.token ? w : fresh(c)); }; look(); const t = setInterval(look, 150); addEventListener('dorf:address', look); return () => { clearInterval(t); removeEventListener('dorf:address', look); }; }, []);
  useEffect(() => { if (!who) return; const stop = keep(who.qc, who.client.userId), t = setTimeout(() => getReady(who.client), 1200); return () => { stop(); clearTimeout(t); }; }, [who]);
  const ready = !!who && !failed, on = path !== null && ready, page = useVideoPage(), opening = useOpening(), film = ready && (page || !!opening);
  useEffect(() => { document.documentElement.classList.toggle('dorf-player', film); document.documentElement.classList.toggle('dorf-film', film && !on); document.getElementById('dorf-root')?.classList.toggle('film', film && !on); }, [film, on]);
  useEffect(() => { document.documentElement.classList.toggle('dorf-on', on); if (on) document.title = 'Dorf-Stream'; else if (who) who.qc.invalidateQueries({ predicate: q => ['continue', 'upnext', 'item', 'episodes', 'seeds'].includes(String(q.queryKey[0])), refetchType: 'none' }); }, [on, who]);
  useEffect(() => () => document.documentElement.classList.remove('dorf-on', 'dorf-player', 'dorf-film'), []);
  if (on && (window as { __dorfBreak?: boolean }).__dorfBreak) throw new Error('broken on purpose by the test');
  if (!on && !film) return null;
  return <QueryClientProvider client={who.qc}><SessionProvider key={who.client.session!.token} client={who.client} onFail={() => { setFailed(true); syncHost(); }} wait={<div className="fill"><Spinner big /></div>}>{on && <HashRouter path={path}><div className="sky" ref={skyRef} /><Nav /><main><Routes>
    <Route path="/" element={<Home />} /><Route path="/movies" element={<Browse key="m" type="Movie" />} /><Route path="/shows" element={<Browse key="s" type="Series" />} /><Route path="/mylist" element={<MyList />} /><Route path="/genre/:name" element={<Genre />} /><Route path="/library/:id" element={<Library />} /><Route path="/title/:id" element={<Title />} /><Route path="/search" element={<Search />} /><Route path="/requests" element={<Requests />} /><Route path="*" element={<div className="fill"><Empty title="That page does not exist" /></div>} />
  </Routes></main></HashRouter>}{film && <Player page={page} />}<Toasts /></SessionProvider></QueryClientProvider>;
}
function start() {
  if (document.getElementById('dorf-root')) return;
  // Stay out of the way where this cannot work well: browsers that are too old, and the apps that play video outside the page.
  const w = window as { NativeShell?: unknown; __dorf?: { apps?: boolean } }, ua = navigator.userAgent;
  if (!('attachShadow' in Element.prototype) || !CSS.supports?.('color', 'color-mix(in srgb, red, blue)') || !CSS.supports('inset', '0')) return console.info('[Dorf-Stream] this browser is too old for the new look; showing Jellyfin as it is');
  if (w.NativeShell && !w.__dorf?.apps && /Android|iPhone|iPad|Mobile|JellyfinMediaPlayer|QtWebEngine/i.test(ua)) return;
  // Other plugins listen for single letters as shortcuts, and cannot see that the letter is being typed into one of our text boxes. Keep typing to ourselves.
  for (const type of ['keydown', 'keypress', 'keyup'] as const) addEventListener(type, e => { const t = e.composedPath()[0]; if (e.key?.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && t instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(t.tagName) && t.getRootNode() === document.getElementById('dorf-root')?.shadowRoot) e.stopImmediatePropagation(); }, true);
  keepWheel(); watchLine(); mendLoader(); watchAddress(); holdScroll(); holdPictures();
  const outer = document.createElement('style'); outer.id = 'dorf-outer';
  outer.textContent = `${hanken}\n${archivo}\nhtml.dorf-on{background:#0f0e18!important;overflow-y:auto!important;scrollbar-color:#3a3a42 transparent}html.dorf-on body{background:#0f0e18!important;overflow:visible!important;height:auto!important}html.dorf-on.dorf-locked{overflow:hidden!important}html.dorf-on body>:not(#dorf-root):not(.dialogContainer):not(.dialogBackdrop):not(.toastContainer):not(.videoPlayerContainer):not(script):not(style){display:none!important}html:not(.dorf-on):not(.dorf-player) #dorf-root{display:none}#dorf-root{display:block;position:relative}html.dorf-player #dorf-root{z-index:1001}html.dorf-film{overflow:hidden!important;background:#000!important}html.dorf-film #dorf-root{position:fixed;inset:0}html.dorf-quiet .dialogContainer,html.dorf-quiet .dialogBackdrop{opacity:0!important;pointer-events:none!important}html.dorf-film video.htmlvideoplayer.dorf-fill{object-fit:cover!important}html.dorf-film #pause-screen-overlay{display:none!important}html.dorf-film .skinHeader,html.dorf-film header.MuiAppBar-root,html.dorf-film .videoOsdBottom,html.dorf-film .upNextContainer,html.dorf-film .syncPlayContainer{visibility:hidden!important;pointer-events:none!important}html.dorf-player .videoPlayerContainer{animation-name:dorf-in!important;animation-duration:1ms!important}@keyframes dorf-in{from{opacity:.99}to{opacity:1}}html.dorf-film .videoSubtitles{transition:bottom .25s;bottom:4vh}html.dorf-film.dorf-controls .videoSubtitles{bottom:190px}html.dorf-film .videoSubtitlesInner,html.dorf-film .videoSecondarySubtitlesInner{background:none;font-family:"Hanken Grotesk Variable",sans-serif;font-weight:550;text-shadow:0 2px 5px rgba(0,0,0,.95),0 0 14px rgba(0,0,0,.6)}html.dorf-film .skip-button-container{z-index:1002;bottom:9vh;transition:bottom .25s}html.dorf-film.dorf-controls .skip-button-container{bottom:200px}html.dorf-film .skip-button{margin-right:4vw;padding:14px 26px;border-radius:999px;background:#fff;color:#0a0a0f;font:650 17px "Hanken Grotesk Variable",sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.45)}html.dorf-film .skip-button:hover{background:#dfe3ee}#dorf-back{position:fixed;right:16px;bottom:16px;z-index:99999;padding:10px 16px;border:0;border-radius:6px;background:#fff;color:#0a0a0c;font:600 14px "Hanken Grotesk Variable",sans-serif;cursor:pointer}`;
  document.head.appendChild(outer);
  const el = document.createElement('div'); el.id = 'dorf-root'; const shadow = el.attachShadow({ mode: 'open' }), css = document.createElement('style'), app = document.createElement('div'), layer = document.createElement('div'); css.textContent = styles; app.className = 'app'; layer.className = 'app layer'; shadow.append(css, app, layer); document.body.appendChild(el); setShadow(shadow, layer); moodHost(el);
  startRemote(el);
  const still = () => el.classList.toggle('still', !getPrefs().previews); onPrefs(still); still();
  createRoot(app).render(<StrictMode><Safety><App /></Safety></StrictMode>);
  // The way back from the classic page.
  const back = document.createElement('button'); back.id = 'dorf-back'; back.textContent = 'Back to the new look'; back.onclick = () => { setClassic(false); }; const sync = () => { const show = isClassic() && /^#\/(home|details|search|movies|tv)/.test(location.hash); if (show && !back.isConnected) document.body.appendChild(back); if (!show) back.remove(); }; addEventListener('dorf:address', sync); sync();
}
if (document.body) start(); else addEventListener('DOMContentLoaded', start);
