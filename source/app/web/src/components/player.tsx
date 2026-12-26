import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Captions, Layers, ListVideo, Lock, LockOpen, Maximize, Minimize, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, SkipBack, SkipForward, SlidersHorizontal, UnfoldHorizontal, Volume1, Volume2, VolumeX } from 'lucide-react';
import { clock, episodeCode, images, trickplayAt, type Item } from '@dorf/core';
import { useClient } from '../lib/session';
import { paintOf, vars, type Paint } from '../lib/mood';
import { closeOpening, goSideways, goUpright, isPhone, learnNetwork, nativeClick, nowPlaying, seekTo, setTrack, start, startedAt, useOpening, videoEl, type Now } from '../lib/player';
import { isTv, land, setFilmKeys, type Press } from '../lib/remote';
import { focused } from '../lib/shadow';
import { note } from '../lib/timing';
import { Img, Spinner, cx } from './ui';
import { TitleArt } from './media';
import { ChapterShelf, chaptersOf, EpisodeShelf, Quality, Tracks } from './playerpanels';

type Panel = 'episodes' | 'chapters' | 'tracks' | 'tune' | null;
/** Fingers, not a mouse: decided by the device, so a big phone held sideways still gets the phone player. */
const byTouch = () => !isTv() && matchMedia('(pointer: coarse)').matches;
const html = document.documentElement;

/** Follows Jellyfin's <video>, which appears, changes source and goes away on its own schedule. */
function useVideo(on: boolean) {
  const [v, setV] = useState<HTMLVideoElement | null>(null), [, tick] = useState(0);
  useEffect(() => { if (!on) return setV(null); const look = () => setV(videoEl()); look(); const t = setInterval(look, 60); return () => clearInterval(t); }, [on]);
  useEffect(() => { if (!v) return; const f = () => tick(n => n + 1), ev = ['timeupdate', 'play', 'pause', 'playing', 'waiting', 'seeking', 'seeked', 'volumechange', 'durationchange', 'progress', 'ratechange', 'canplay']; ev.forEach(e => v.addEventListener(e, f)); return () => ev.forEach(e => v.removeEventListener(e, f)); }, [v]);
  return v;
}
export function Player({ page }: { page: boolean }) {
  const c = useClient(), opening = useOpening(), v = useVideo(page || !!opening), [now, setNow] = useState<Now | null>(null), [paint, setPaint] = useState<Paint | null>(null), [rolling, setRolling] = useState(false), it = now?.item ?? opening;
  // Who is playing? Asked again whenever the video gets a new source, for example when the next episode starts by itself.
  const ask = useCallback(() => { nowPlaying(c).then(n => n && setNow(o => (o && o.item.Id === n.item.Id && o.audio === n.audio && o.subtitle === n.subtitle && o.sourceId === n.sourceId && o.method === n.method && JSON.stringify(o.live) === JSON.stringify(n.live) ? o : n))).catch(() => {}); }, [c]);
  // What you clicked is known at once; the server's own report can lag behind.
  useEffect(() => { if (!opening) return; let live = true; c.item(opening.Id).then(item => { const s = item.MediaSources?.[0]; if (live) setNow({ item, sourceId: s?.Id, audio: s?.DefaultAudioStreamIndex, subtitle: s?.DefaultSubtitleStreamIndex ?? -1 }); }).catch(() => {}); return () => { live = false; }; }, [c, opening]);
  useEffect(() => { if (!v) return; const t = setInterval(ask, 6000); return () => clearInterval(t); }, [v, ask]);
  useEffect(() => { if (!v) return; const f = () => { [300, 1500, 4000].forEach(ms => setTimeout(ask, ms)); }; f(); v.addEventListener('loadstart', f); return () => v.removeEventListener('loadstart', f); }, [v, ask]);
  // The curtain lifts on the first real picture at the right moment, not a tick later.
  useEffect(() => { if (!v) { setRolling(false); return; } let live = true, base = -1; const lift = () => { if (!live) return; live = false; startedAt.took = startedAt.t ? performance.now() - startedAt.t : 0; startedAt.t = 0; note('film start', startedAt.took, v.currentSrc.startsWith('blob') ? 'converted' : 'direct'); setRolling(true); setTimeout(closeOpening, 500); }, look = () => { if (!live || v.seeking || v.readyState < 3 || v.paused) return; if (base < 0) base = v.currentTime; else if (v.currentTime > base) lift(); }, each = () => { look(); if (live) (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(each) : setTimeout(each, 40)); }; each(); const ev = ['playing', 'seeked', 'timeupdate']; ev.forEach(e => v.addEventListener(e, look)); return () => { live = false; ev.forEach(e => v.removeEventListener(e, look)); }; }, [v]);
  useEffect(() => { if (it) paintOf(c, it).then(setPaint); }, [c, it?.Id]); // eslint-disable-line
  useEffect(() => { learnNetwork(c); return goUpright; }, [c]);
  const video = page && !!v;
  return <div className={cx('player', video && rolling && 'rolling')} style={paint ? vars(paint) : undefined}>
    {(opening || !rolling) && it && <Opening it={it} gone={rolling} onCancel={() => { closeOpening(); if (page) history.back(); }} />}
    {(opening || !rolling) && !it && <div className="opening"><Spinner big /></div>}
    {video && rolling && now && <Controls v={v} now={now} refresh={ask} />}
  </div>;
}
/** The house lights go down: the film's scene fills the screen, its title settles in the middle, and it dissolves into the picture. */
function Opening({ it, gone, onCancel }: { it: Item; gone: boolean; onCancel(): void }) {
  const c = useClient(), [slow, setSlow] = useState(false); useEffect(() => { const t = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(t); }, []);
  return <div className={cx('opening', gone && 'gone')} role="status" aria-label={`Starting ${it.SeriesName ?? it.Name}`}><Img src={images.backdrop(c, it, 1920)} eager /><div className="opening-mid"><TitleArt it={it} />{it.Type === 'Episode' && <p>{episodeCode(it)} · {it.Name}</p>}<span className="thread"><i /></span></div>{slow && !gone && <button className="btn soft" onClick={onCancel}>Cancel</button>}</div>;
}
function Controls({ v, now, refresh }: { v: HTMLVideoElement; now: Now; refresh(): void }) {
  const c = useClient(), it = now.item, source = it.MediaSources?.find(s => s.Id === now.sourceId) ?? it.MediaSources?.[0], total = (source?.RunTimeTicks ?? it.RunTimeTicks ?? 0) / 1e7 || v.duration || 1, t = v.currentTime;
  const [awake, setAwake] = useState(true), [panel, setPanel] = useState<Panel>(null), [flash, setFlash] = useState<{ k: number; icon: ReactNode; side: string } | null>(null), [resting, setResting] = useState(false), [full, setFull] = useState(!!document.fullscreenElement), idle = useRef(0), over = useRef(false), last = useRef({ t: 0, x: 0 }), [touch] = useState(byTouch), [locked, setLocked] = useState(false), [fill, setFill] = useState(false);
  const wake = useCallback(() => { setAwake(true); clearTimeout(idle.current); idle.current = window.setTimeout(() => { if (!over.current) setAwake(false); }, isTv() ? 5000 : byTouch() ? 4500 : 2800); }, []);
  useEffect(() => { wake(); const k = () => wake(), f = () => setFull(!!document.fullscreenElement); addEventListener('keydown', k, true); v.addEventListener('seeking', k); v.addEventListener('pause', k); v.addEventListener('play', k); document.addEventListener('fullscreenchange', f); return () => { clearTimeout(idle.current); removeEventListener('keydown', k, true); v.removeEventListener('seeking', k); v.removeEventListener('pause', k); v.removeEventListener('play', k); document.removeEventListener('fullscreenchange', f); }; }, [v, wake]);
  const shown = awake || !!panel; useEffect(() => { html.classList.toggle('dorf-controls', shown); return () => html.classList.remove('dorf-controls'); }, [shown]);
  useEffect(() => { if (!v.paused || panel) return setResting(false); const x = setTimeout(() => setResting(!document.querySelector('#pause-screen-overlay[aria-hidden="false"]')), 4500); return () => clearTimeout(x); }, [v.paused, panel, shown]);
  const show = (icon: ReactNode, side = '') => setFlash({ k: Date.now(), icon, side }), toggle = () => { if (v.paused) { v.play().catch(() => {}); show(<Play fill="currentColor" />); } else { v.pause(); show(<Pause fill="currentColor" />); } }, jump = (d: number) => { seekTo(c, v.currentTime + d, total); show(d < 0 ? <RotateCcw /> : <RotateCw />, d < 0 ? 'left' : 'right'); wake(); };
  const fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (isPhone() && 'requestFullscreen' in html) goSideways(); else if ('requestFullscreen' in html) html.requestFullscreen().catch(() => {}); else (v as unknown as { webkitEnterFullscreen?(): void }).webkitEnterFullscreen?.(); };
  const canFull = document.fullscreenEnabled || 'webkitEnterFullscreen' in v, canPip = document.pictureInPictureEnabled, pip = () => { if (document.pictureInPictureElement) document.exitPictureInPicture(); else v.requestPictureInPicture().catch(() => {}); };
  useEffect(() => { v.classList.toggle('dorf-fill', fill); return () => v.classList.remove('dorf-fill'); }, [fill, v]);
  // Subtitles step up while the controls are showing.
  useEffect(() => { const move = () => { for (const tr of v.textTracks) if (tr.mode === 'showing') for (const q of tr.cues ?? []) { const cue = q as VTTCue; cue.snapToLines = false; cue.lineAlign = 'end'; cue.line = shown ? 74 : 92; } }; move(); const t = setInterval(move, 1200); return () => clearInterval(t); }, [shown, v]);
  const series = it.Type === 'Episode' ? it.SeriesId : undefined, after = useQuery({ queryKey: ['after', it.Id], enabled: !!series, queryFn: () => c.episodes(series!, { startItemId: it.Id, limit: 2 }).then(l => l.find(e => e.Id !== it.Id) ?? null) }).data, segs = useQuery({ queryKey: ['segs', it.Id], queryFn: () => c.segments(it.Id), staleTime: Infinity }).data ?? [], outro = segs.find(s => s.Type === 'Outro'), credits = outro ? outro.StartTicks / 1e7 : total - Math.min(35, total * 0.04), [hush, setHush] = useState(''), nextUp = after && t > credits && t < total - 1 && hush !== it.Id;
  const playNext = () => { if (!nativeClick('.btnNextTrack') && after) start(c, after, true).catch(() => {}); };
  // With a remote: left and right move through the film, OK pauses, up or down brings the controls, Back closes one thing at a time.
  const box = useRef<HTMLDivElement>(null), mainKey = () => box.current?.querySelector<HTMLElement>('.ctl-play'), step = useRef({ n: 0, t: 0 });
  useEffect(() => { if (!isTv()) return; const f = (k: Press) => {
    const on = focused(), bar = !!on?.closest('.tl'); if (k === 'play') { toggle(); wake(); return true; }
    const skip = document.querySelector<HTMLElement>('.skip-button:not(.hide):not(.skip-button-hidden)'); if (k === 'ok' && skip && !panel && (!shown || !on?.closest('.ctl'))) { skip.click(); return true; }
    if (k === 'back') { if (panel) { const b = panel; setPanel(null); setTimeout(() => land(box.current?.querySelector<HTMLElement>(`[data-panel=${b}]`)), 40); return true; } if (nextUp && on?.closest('.next-card')) { setHush(it.Id); return true; } if (shown) { setAwake(false); on?.blur(); return true; } history.back(); return true; }
    if ((k === 'left' || k === 'right') && (!shown || bar)) { const q = Date.now(); step.current = { n: q - step.current.t < 420 ? step.current.n + 1 : 0, t: q }; const size = step.current.n > 12 ? 60 : step.current.n > 5 ? 30 : 10; jump(k === 'left' ? -size : size); setTimeout(() => land(box.current?.querySelector<HTMLElement>('.tl')), 0); return true; }
    if (!shown) { if (k === 'ok') toggle(); wake(); setTimeout(() => land(mainKey()), 0); return true; }
    wake(); if (k === 'ok' && bar) { toggle(); return true; } if (!on?.closest('.ctl')) { land(mainKey()); return k !== 'ok'; } return false; };
    setFilmKeys(f); return () => setFilmKeys(null); });
  useEffect(() => { if (isTv() && panel) setTimeout(() => land(box.current?.querySelector<HTMLElement>('.sheet [aria-current=true], .sheet-body [aria-pressed=true], .sheet-body button')), 250); }, [panel]);
  useEffect(() => { if (isTv() && nextUp) setTimeout(() => land(box.current?.querySelector<HTMLElement>('.next-card .btn.accent')), 80); }, [!!nextUp]); // eslint-disable-line
  const chapters = useMemo(() => chaptersOf(it, total), [it, total]), here = chapters.find(p => t >= p.a && t < p.b), toggle2 = (p: Panel) => { if (p === 'tracks' || p === 'tune') refresh(); setPanel(o => (o === p ? null : p)); };
  const before = useQuery({ queryKey: ['before', it.Id], enabled: !!series && touch, queryFn: () => c.episodes(series!, { adjacentTo: it.Id, limit: 3 }).then(l => { const i = l.findIndex(e => e.Id === it.Id); return i > 0 ? l[i - 1] : null; }) }).data;
  // Fingers: tap shows or hides, twice on a side jumps, holding plays at double speed, two fingers fill the screen.
  const press = useRef<{ timer: number; rate: number; fast: boolean; on: Map<number, { x: number; y: number }>; gap: number }>({ timer: 0, rate: 1, fast: false, on: new Map(), gap: 0 }), gap = () => { const [a, b] = [...press.current.on.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }, [fast, setFast] = useState(false);
  const down = (e: React.PointerEvent) => { if (e.pointerType === 'mouse' || e.target !== e.currentTarget || locked) return; const p = press.current; p.on.set(e.pointerId, { x: e.clientX, y: e.clientY }); clearTimeout(p.timer); if (p.on.size === 2) { p.gap = gap(); return; } if (panel) return; p.timer = window.setTimeout(() => { if (v.paused) return; p.rate = v.playbackRate; p.fast = true; v.playbackRate = 2; setFast(true); setAwake(false); }, 480); };
  const moved = (e: React.PointerEvent) => { if (e.pointerType === 'mouse') return wake(); const p = press.current, at = p.on.get(e.pointerId); if (!at) return; if (p.on.size === 1 && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 14 && !p.fast) clearTimeout(p.timer); if (p.on.size === 2) { p.on.set(e.pointerId, { x: e.clientX, y: e.clientY }); const g = gap(); if (p.gap && g > p.gap * 1.25) { setFill(true); p.gap = 0; } else if (p.gap && g < p.gap * 0.8) { setFill(false); p.gap = 0; } } };
  const letGo = (e: React.PointerEvent) => { const p = press.current, two = p.on.size > 1 || p.gap !== 0; clearTimeout(p.timer); p.on.delete(e.pointerId); if (!p.on.size) p.gap = 0; if (p.fast) { p.fast = false; v.playbackRate = p.rate; setFast(false); return true; } return two; };
  const tap = (e: React.PointerEvent) => { if (letGo(e) || e.target !== e.currentTarget) return; if (locked) { if (shown) setAwake(false); else wake(); return; } if (panel) return setPanel(null); if (e.pointerType === 'mouse') { if (e.button === 0) { const n = Date.now(); if (n - last.current.t < 280) { fullscreen(); toggle(); } else toggle(); last.current = { t: n, x: e.clientX }; } return; } const n = Date.now(), side = e.clientX < innerWidth / 3 ? -10 : e.clientX > innerWidth * 2 / 3 ? 10 : 0; if (n - last.current.t < 300 && side) { jump(side); last.current = { t: n, x: e.clientX }; return; } last.current = { t: n, x: e.clientX }; if (shown) setAwake(false); else wake(); };
  const hold = { onMouseEnter: () => { over.current = true; }, onMouseLeave: () => { over.current = false; wake(); } }, vol = v.muted ? 0 : v.volume, streams = source?.MediaStreams ?? [], hasTracks = streams.some(s => s.Type === 'Subtitle') || streams.filter(s => s.Type === 'Audio').length > 1;
  const seek = (x: number) => { seekTo(c, x, total); wake(); }, line = <Timeline v={v} it={it} sourceId={source?.Id ?? it.Id} total={total} marks={segs.map(s => ({ a: s.StartTicks / 1e7, b: s.EndTicks / 1e7, type: s.Type }))} onSeek={seek} />, close = () => { setPanel(null); wake(); };
  const panels = <>{panel === 'episodes' && series && <EpisodeShelf series={series} at={it} close={close} onPick={e => { setPanel(null); start(c, e, true).catch(() => {}); }} />}
    {panel === 'chapters' && <ChapterShelf it={it} parts={chapters} at={t} sourceId={source?.Id ?? it.Id} go={seek} close={close} />}
    {panel === 'tracks' && <Tracks streams={streams} now={now} close={close} onPick={(k, i) => { setTrack(c, k, i).then(() => setTimeout(refresh, 900)); }} />}
    {panel === 'tune' && <Quality v={v} now={now} source={source} refresh={refresh} close={close} />}</>;
  // The same choices in both layouts, always with their names.
  const menu = [series && { k: 'episodes' as const, icon: <Layers size={21} />, name: 'Episodes' }, chapters.length > 1 && { k: 'chapters' as const, icon: <ListVideo size={21} />, name: 'Chapters' }, hasTracks && { k: 'tracks' as const, icon: <Captions size={21} />, name: touch ? 'Audio & subs' : 'Audio and subtitles' }, { k: 'tune' as const, icon: <SlidersHorizontal size={21} />, name: 'Quality' }].filter(x => !!x);
  const buttons = menu.map(m => <button key={m.k} className="ctl-b word" data-panel={m.k} aria-expanded={panel === m.k} onClick={() => toggle2(m.k)}>{m.icon}<span>{m.name}</span></button>), playIcon = (n: number) => (v.paused ? <Play size={n} fill="currentColor" /> : <Pause size={n} fill="currentColor" />);
  const title = <><b>{it.SeriesName ?? it.Name}</b><span>{it.Type === 'Episode' ? `${episodeCode(it)} · ${it.Name}` : here?.name ?? it.ProductionYear}</span></>;
  return <div ref={box} className={cx('ctl', shown && 'shown', touch && 'touch', locked && 'locked', !!panel && 'open', resting && !shown && 'resting')} onPointerDown={down} onPointerMove={moved} onPointerUp={tap} onPointerCancel={letGo} onContextMenu={e => touch && e.preventDefault()}>
    <div className="ctl-shade" />
    {(v.readyState < 3 || v.seeking) && !v.paused && <div className="ctl-wait"><Spinner big /></div>}{flash && <div key={flash.k} className={cx('ctl-flash', flash.side)}>{flash.icon}</div>}{fast && <div className="ctl-fast">2× speed</div>}
    <div className="ctl-rest"><TitleArt it={it} />{it.Type === 'Episode' && <b>{episodeCode(it)} · {it.Name}</b>}<p>{it.Overview}</p></div>
    {nextUp && after && !locked && <NextCard it={after} part={(t - credits) / (total - credits)} left={total - t} onPlay={playNext} onHide={() => setHush(it.Id)} />}
    {touch ? locked ? <button className="ctl-unlock" onClick={() => { setLocked(false); wake(); }}><LockOpen size={20} />Unlock</button> : <>
      <div className="ctl-top"><button className="ctl-b" aria-label="Back" onClick={() => history.back()}><ArrowLeft size={25} /></button><div className="ctl-who">{title}</div>
        <button className="ctl-b" aria-label={fill ? 'Show the whole picture' : 'Fill the screen'} aria-pressed={fill} onClick={() => setFill(!fill)}><UnfoldHorizontal size={23} /></button>{canPip && <button className="ctl-b" aria-label="Picture in picture" onClick={pip}><PictureInPicture2 size={22} /></button>}<button className="ctl-b" aria-label="Lock the controls" onClick={() => { setLocked(true); setAwake(false); }}><Lock size={21} /></button></div>
      <div className="ctl-touch">{series && <button aria-label="Previous episode" disabled={!before} onClick={() => before && start(c, before, true).catch(() => {})}><SkipBack size={26} fill="currentColor" /></button>}<button className="ten" aria-label="Back 10 seconds" onClick={() => jump(-10)}><RotateCcw size={40} strokeWidth={1.7} /><i>10</i></button><button className="main" aria-label={v.paused ? 'Play' : 'Pause'} onClick={toggle}>{playIcon(36)}</button><button className="ten" aria-label="Forward 10 seconds" onClick={() => jump(10)}><RotateCw size={40} strokeWidth={1.7} /><i>10</i></button>{series && <button aria-label="Next episode" disabled={!after} onClick={playNext}><SkipForward size={26} fill="currentColor" /></button>}</div>
      <div className="ctl-bottom"><div className="ctl-when"><span>{clock(t)}</span>{here && <button onClick={() => toggle2('chapters')}>{here.name}</button>}<span>−{clock(Math.max(0, total - t))}</span></div>{line}<div className="ctl-row">{buttons}{canFull && <button className="ctl-b word" onClick={fullscreen}>{full ? <Minimize size={21} /> : <Maximize size={21} />}<span>{full ? 'Exit full screen' : 'Full screen'}</span></button>}</div></div></>
    : <><div className="ctl-top" {...hold}><button className="round" aria-label="Back" title="Back" onClick={() => history.back()}><ArrowLeft size={24} /></button></div>
    <div className="ctl-bottom" {...hold}>{panels}
      <div className="ctl-name"><div><TitleArt it={it} />{it.Type === 'Episode' && <span>{episodeCode(it)} · {it.Name}</span>}</div><span className="ctl-ends">Ends at {new Date(Date.now() + (total - t) / (v.playbackRate || 1) * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></div>
      {line}
      <div className="ctl-row"><button className="ctl-play" aria-label={v.paused ? 'Play' : 'Pause'} title={v.paused ? 'Play' : 'Pause'} onClick={toggle}>{playIcon(26)}</button>
        <button className="ctl-b" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => jump(-10)}><RotateCcw size={23} /></button><button className="ctl-b" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => jump(10)}><RotateCw size={23} /></button>
        <div className="ctl-vol"><button className="ctl-b" aria-label={v.muted ? 'Unmute' : 'Mute'} title={v.muted ? 'Unmute' : 'Mute'} onClick={() => { v.muted = !v.muted; }}>{vol === 0 ? <VolumeX size={23} /> : vol < 0.5 ? <Volume1 size={23} /> : <Volume2 size={23} />}</button><input type="range" min={0} max={1} step={0.02} value={vol} aria-label="Volume" style={{ '--v': `${vol * 100}%` } as React.CSSProperties} onChange={e => { v.muted = false; v.volume = +e.target.value; }} /></div>
        <span className="ctl-time">{clock(t)}<small> / {clock(total)}</small></span>{here && <span className="ctl-here">{here.name}</span>}<span className="grow" />
        {after && <button className="ctl-b" aria-label="Next episode" title={`Next: ${after.Name}`} onClick={playNext}><SkipForward size={23} /></button>}{buttons}
        {canPip && <button className="ctl-b pip" aria-label="Picture in picture" title="Picture in picture" onClick={pip}><PictureInPicture2 size={23} /></button>}
        {canFull && <button className="ctl-b" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} onClick={fullscreen}>{full ? <Minimize size={23} /> : <Maximize size={23} />}</button>}</div>
    </div></>}
    {touch && panel && <><div className="ctl-veil" onClick={close} />{panels}</>}
  </div>;
}
/** The film laid out in its chapters. Point at it to see the picture at that moment. */
function Timeline({ v, it, sourceId, total, marks, onSeek }: { v: HTMLVideoElement; it: Item; sourceId: string; total: number; marks: { a: number; b: number; type: string }[]; onSeek(t: number): void }) {
  const c = useClient(), ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<number | null>(null), [drag, setDrag] = useState<number | null>(null), t = drag ?? v.currentTime;
  const parts = useMemo(() => { const s = (it.Chapters ?? []).map(x => ({ t: x.StartPositionTicks / 1e7, name: x.Name })).filter(x => x.t < total - 2); if (!s.length || s[0].t > 1) s.unshift({ t: 0, name: '' }); const l = s.length > 40 ? [s[0]] : s; return l.map((x, i) => ({ a: x.t, b: l[i + 1]?.t ?? total, name: l.length > 1 ? x.name : '' })); }, [it.Id, total]); // eslint-disable-line
  const buffered = (() => { for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 1 && v.buffered.end(i) >= v.currentTime) return v.buffered.end(i); return 0; })(), where = (e: { clientX: number }) => { const b = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * total; };
  const peek = drag ?? at, frame = peek !== null ? trickplayAt(c, it, sourceId, peek) : null, name = peek !== null ? parts.find(p => peek >= p.a && peek < p.b)?.name : '', w = 224, fill = (p: { a: number; b: number }, x: number) => `${Math.max(0, Math.min(1, (x - p.a) / (p.b - p.a))) * 100}%`;
  return <div className={cx('tl', drag !== null && 'drag')} ref={ref} role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(t)} aria-valuetext={clock(t)}
    onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setDrag(where(e)); }} onPointerMove={e => { const x = where(e); setAt(x); if (drag !== null) setDrag(x); }} onPointerUp={e => { e.stopPropagation(); if (drag !== null) onSeek(where(e)); setDrag(null); if (e.pointerType !== 'mouse') setAt(null); }} onPointerCancel={() => { setDrag(null); setAt(null); }} onPointerLeave={() => drag === null && setAt(null)}>
    {parts.map((p, i) => <span key={i} className={cx('tl-part', peek !== null && peek >= p.a && peek < p.b && 'hot')} style={{ flexGrow: p.b - p.a }}><u style={{ width: fill(p, buffered) }} />{peek !== null && <s style={{ width: fill(p, peek) }} />}<i style={{ width: fill(p, t) }} /></span>)}
    {marks.map((m, i) => <em key={i} title={m.type} style={{ left: `${m.a / total * 100}%`, width: `${(m.b - m.a) / total * 100}%` }} />)}<b className="tl-knob" style={{ left: `${t / total * 100}%` }} />
    {peek !== null && <div className="tl-peek" style={{ left: `clamp(${w / 2}px, ${peek / total * 100}%, calc(100% - ${w / 2}px))` }}>{frame && <div style={{ width: w, height: w * frame.height / frame.width, backgroundImage: `url("${frame.url}")`, backgroundSize: `${frame.cols * w}px auto`, backgroundPosition: `-${frame.x / frame.width * w}px -${frame.y / frame.width * w}px` }} />}<span>{clock(peek)}{name && <small>{name}</small>}</span></div>}</div>;
}
function NextCard({ it, part, left, onPlay, onHide }: { it: Item; part: number; left: number; onPlay(): void; onHide(): void }) { const c = useClient(); return <div className="next-card"><button className="next-art" onClick={onPlay} aria-label={`Play next episode, ${it.Name}`}><span><Img src={images.primary(c, it, 480) ?? images.backdrop(c, it, 480)} eager /></span><Play size={26} fill="currentColor" /><svg aria-hidden="true"><rect pathLength={100} /><rect pathLength={100} className="run" style={{ strokeDashoffset: 100 - Math.min(1, part) * 100 }} /></svg></button><div><small>Next in {Math.max(1, Math.ceil(left))}s</small><b>{episodeCode(it)} · {it.Name}</b><div className="actions"><button className="btn accent small" onClick={onPlay}>Play now</button><button className="btn soft small" onClick={onHide}>Watch credits</button></div></div></div>; }
