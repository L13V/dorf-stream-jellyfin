import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, AudioLines, Check, Gauge, Layers, Maximize, Minimize, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react';
import { clock, episodeCode, images, trickplayAt, type Item, type MediaStream } from '@dorf/core';
import { useClient } from '../lib/session';
import { paintOf, vars, type Paint } from '../lib/mood';
import { closeOpening, nativeClick, nowPlaying, pluginButtons, seekTo, setTrack, start, startedAt, useOpening, videoEl, type Now } from '../lib/player';
import { isTv, land, setFilmKeys, type Press } from '../lib/remote';
import { focused } from '../lib/shadow';
import { note } from '../lib/timing';
import { Img, Spinner, cx } from './ui';
import { TitleArt } from './media';

type Panel = 'episodes' | 'tracks' | 'tune' | null;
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
  const ask = useCallback(() => { nowPlaying(c).then(n => n && setNow(o => (o && o.item.Id === n.item.Id && o.audio === n.audio && o.subtitle === n.subtitle && o.sourceId === n.sourceId ? o : n))).catch(() => {}); }, [c]);
  // What you clicked is known at once; the server's own report can lag behind.
  useEffect(() => { if (!opening) return; let live = true; c.item(opening.Id).then(item => { const s = item.MediaSources?.[0]; if (live) setNow({ item, sourceId: s?.Id, audio: s?.DefaultAudioStreamIndex, subtitle: s?.DefaultSubtitleStreamIndex ?? -1 }); }).catch(() => {}); return () => { live = false; }; }, [c, opening]);
  useEffect(() => { if (!v) return; const t = setInterval(ask, 6000); return () => clearInterval(t); }, [v, ask]);
  useEffect(() => { if (!v) return; const f = () => { [300, 1500, 4000].forEach(ms => setTimeout(ask, ms)); }; f(); v.addEventListener('loadstart', f); return () => v.removeEventListener('loadstart', f); }, [v, ask]);
  // The curtain lifts on the first real picture at the right moment, not a tick later.
  useEffect(() => { if (!v) { setRolling(false); return; } let live = true, base = -1; const lift = () => { if (!live) return; live = false; note('film start', performance.now() - (startedAt.t || performance.now()), v.currentSrc.startsWith('blob') ? 'converted' : 'direct'); setRolling(true); setTimeout(closeOpening, 500); }, look = () => { if (!live || v.seeking || v.readyState < 3 || v.paused) return; if (base < 0) base = v.currentTime; else if (v.currentTime > base) lift(); }, each = () => { look(); if (live) (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(each) : setTimeout(each, 40)); }; each(); const ev = ['playing', 'seeked', 'timeupdate']; ev.forEach(e => v.addEventListener(e, look)); return () => { live = false; ev.forEach(e => v.removeEventListener(e, look)); }; }, [v]);
  useEffect(() => { if (it) paintOf(c, it).then(setPaint); }, [c, it?.Id]); // eslint-disable-line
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
  const [awake, setAwake] = useState(true), [panel, setPanel] = useState<Panel>(null), [flash, setFlash] = useState<{ k: number; icon: ReactNode; side: string } | null>(null), [resting, setResting] = useState(false), [full, setFull] = useState(!!document.fullscreenElement), idle = useRef(0), over = useRef(false), last = useRef({ t: 0, x: 0 });
  const wake = useCallback(() => { setAwake(true); clearTimeout(idle.current); idle.current = window.setTimeout(() => { if (!over.current) setAwake(false); }, isTv() ? 5000 : 2800); }, []);
  useEffect(() => { wake(); const k = () => wake(), f = () => setFull(!!document.fullscreenElement); addEventListener('keydown', k, true); v.addEventListener('seeking', k); v.addEventListener('pause', k); v.addEventListener('play', k); document.addEventListener('fullscreenchange', f); return () => { clearTimeout(idle.current); removeEventListener('keydown', k, true); v.removeEventListener('seeking', k); v.removeEventListener('pause', k); v.removeEventListener('play', k); document.removeEventListener('fullscreenchange', f); }; }, [v, wake]);
  const shown = awake || !!panel; useEffect(() => { html.classList.toggle('dorf-controls', shown); return () => html.classList.remove('dorf-controls'); }, [shown]);
  useEffect(() => { if (!v.paused || panel) return setResting(false); const x = setTimeout(() => setResting(!document.querySelector('#pause-screen-overlay[aria-hidden="false"]')), 4500); return () => clearTimeout(x); }, [v.paused, panel, shown]);
  const show = (icon: ReactNode, side = '') => setFlash({ k: Date.now(), icon, side }), toggle = () => { if (v.paused) { v.play().catch(() => {}); show(<Play fill="currentColor" />); } else { v.pause(); show(<Pause fill="currentColor" />); } }, jump = (d: number) => { seekTo(c, v.currentTime + d, total); show(d < 0 ? <RotateCcw /> : <RotateCw />, d < 0 ? 'left' : 'right'); wake(); };
  const fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else html.requestFullscreen?.().catch(() => {}); };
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
  useEffect(() => { if (isTv() && panel) setTimeout(() => land(box.current?.querySelector<HTMLElement>('.sheet [aria-pressed=true], .shelf [aria-current=true], .sheet button, .shelf-list button')), 250); }, [panel]);
  useEffect(() => { if (isTv() && nextUp) setTimeout(() => land(box.current?.querySelector<HTMLElement>('.next-card .btn.accent')), 80); }, [!!nextUp]); // eslint-disable-line
  const tap = (e: React.PointerEvent) => { if (e.target !== e.currentTarget) return; if (panel) return setPanel(null); if (e.pointerType === 'mouse') { if (e.button === 0) { const n = Date.now(); if (n - last.current.t < 280) { fullscreen(); toggle(); } else toggle(); last.current = { t: n, x: e.clientX }; } return; } const n = Date.now(), side = e.clientX < innerWidth / 3 ? -10 : e.clientX > innerWidth * 2 / 3 ? 10 : 0; if (n - last.current.t < 300 && side) { jump(side); last.current = { t: 0, x: 0 }; return; } last.current = { t: n, x: e.clientX }; if (shown) setAwake(false); else wake(); };
  const hold = { onMouseEnter: () => { over.current = true; }, onMouseLeave: () => { over.current = false; wake(); } }, vol = v.muted ? 0 : v.volume, streams = source?.MediaStreams ?? [];
  return <div ref={box} className={cx('ctl', shown && 'shown', resting && !shown && 'resting')} onPointerMove={e => e.pointerType === 'mouse' && wake()} onPointerUp={tap}>
    <div className="ctl-shade" />
    {(v.readyState < 3 || v.seeking) && !v.paused && <div className="ctl-wait"><Spinner big /></div>}{flash && <div key={flash.k} className={cx('ctl-flash', flash.side)}>{flash.icon}</div>}
    <div className="ctl-rest"><TitleArt it={it} />{it.Type === 'Episode' && <b>{episodeCode(it)} · {it.Name}</b>}<p>{it.Overview}</p></div>
    <div className="ctl-top" {...hold}><button className="round" aria-label="Back" title="Back" onClick={() => history.back()}><ArrowLeft size={24} /></button></div>
    <div className="ctl-touch"><button aria-label="Back 10 seconds" onClick={() => jump(-10)}><RotateCcw size={30} /></button><button className="main" aria-label={v.paused ? 'Play' : 'Pause'} onClick={toggle}>{v.paused ? <Play size={40} fill="currentColor" /> : <Pause size={40} fill="currentColor" />}</button><button aria-label="Forward 10 seconds" onClick={() => jump(10)}><RotateCw size={30} /></button></div>
    {nextUp && after && <NextCard it={after} part={(t - credits) / (total - credits)} left={total - t} onPlay={playNext} onHide={() => setHush(it.Id)} />}
    <div className="ctl-bottom" {...hold}>
      {panel === 'episodes' && series && <EpisodeShelf series={series} at={it} onPick={e => { setPanel(null); start(c, e, true).catch(() => {}); }} />}
      {panel === 'tracks' && <Tracks streams={streams} now={now} onPick={(k, i) => { setTrack(c, k, i).then(() => setTimeout(refresh, 900)); }} />}
      {panel === 'tune' && <Tune v={v} close={() => setPanel(null)} />}
      <div className="ctl-name"><div><TitleArt it={it} />{it.Type === 'Episode' && <span>{episodeCode(it)} · {it.Name}</span>}</div><span className="ctl-ends">Ends at {new Date(Date.now() + (total - t) / (v.playbackRate || 1) * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></div>
      <Timeline v={v} it={it} sourceId={source?.Id ?? it.Id} total={total} marks={segs.map(s => ({ a: s.StartTicks / 1e7, b: s.EndTicks / 1e7, type: s.Type }))} onSeek={x => { seekTo(c, x, total); wake(); }} />
      <div className="ctl-row"><button className="ctl-play" aria-label={v.paused ? 'Play' : 'Pause'} title={v.paused ? 'Play' : 'Pause'} onClick={toggle}>{v.paused ? <Play size={26} fill="currentColor" /> : <Pause size={26} fill="currentColor" />}</button>
        <button className="ctl-b" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => jump(-10)}><RotateCcw size={23} /></button><button className="ctl-b" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => jump(10)}><RotateCw size={23} /></button>
        <div className="ctl-vol"><button className="ctl-b" aria-label={v.muted ? 'Unmute' : 'Mute'} title={v.muted ? 'Unmute' : 'Mute'} onClick={() => { v.muted = !v.muted; }}>{vol === 0 ? <VolumeX size={23} /> : vol < 0.5 ? <Volume1 size={23} /> : <Volume2 size={23} />}</button><input type="range" min={0} max={1} step={0.02} value={vol} aria-label="Volume" style={{ '--v': `${vol * 100}%` } as React.CSSProperties} onChange={e => { v.muted = false; v.volume = +e.target.value; }} /></div>
        <span className="ctl-time">{clock(t)}<small> / {clock(total)}</small></span><span className="grow" />
        {after && <button className="ctl-b" aria-label="Next episode" title={`Next: ${after.Name}`} onClick={playNext}><SkipForward size={23} /></button>}
        {series && <button className="ctl-b word" data-panel="episodes" aria-expanded={panel === 'episodes'} onClick={() => setPanel(p => (p === 'episodes' ? null : 'episodes'))}><Layers size={21} /><span>Episodes</span></button>}
        {streams.some(s => s.Type === 'Audio' || s.Type === 'Subtitle') && <button className="ctl-b word" data-panel="tracks" aria-expanded={panel === 'tracks'} onClick={() => { refresh(); setPanel(p => (p === 'tracks' ? null : 'tracks')); }}><AudioLines size={21} /><span>Audio and subtitles</span></button>}
        <button className="ctl-b" data-panel="tune" aria-expanded={panel === 'tune'} aria-label="Speed and quality" title="Speed and quality" onClick={() => setPanel(p => (p === 'tune' ? null : 'tune'))}><Gauge size={23} /></button>
        {document.pictureInPictureEnabled && <button className="ctl-b pip" aria-label="Picture in picture" title="Picture in picture" onClick={() => { if (document.pictureInPictureElement) document.exitPictureInPicture(); else v.requestPictureInPicture().catch(() => {}); }}><PictureInPicture2 size={23} /></button>}
        {document.fullscreenEnabled && <button className="ctl-b" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} onClick={fullscreen}>{full ? <Minimize size={23} /> : <Maximize size={23} />}</button>}</div>
    </div></div>;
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
function EpisodeShelf({ series, at, onPick }: { series: string; at: Item; onPick(e: Item): void }) {
  const c = useClient(), [season, setSeason] = useState(at.SeasonId), seasons = useQuery({ queryKey: ['seasons', series], queryFn: () => c.seasons(series) }).data ?? [], eps = useQuery({ queryKey: ['episodes', series, season], enabled: !!season, queryFn: () => c.episodes(series, { seasonId: season }) }).data, ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [eps]);
  return <div className="shelf">{seasons.length > 1 && <div className="shelf-tabs">{seasons.map(s => <button key={s.Id} role="tab" aria-selected={s.Id === season} onClick={() => setSeason(s.Id)}>{s.Name}</button>)}</div>}<div className="shelf-list" ref={ref}>{eps?.map(e => <button key={e.Id} aria-current={e.Id === at.Id} onClick={() => e.Id !== at.Id && onPick(e)}><span><Img src={images.primary(c, e, 400) ?? images.backdrop(c, e, 400)} />{e.UserData?.Played && <Check size={16} strokeWidth={3} />}</span><b>{e.IndexNumber}. {e.Name}</b><small>{e.Id === at.Id ? 'Playing now' : e.Overview}</small></button>)}</div></div>;
}
const label = (s: MediaStream) => (s.DisplayTitle || s.Title || s.Language || 'Track').replace(/ - Default/i, '').replace(/ - (AAC|AC3|EAC3|DTS|SUBRIP|ASS|PGSSUB|MOV_TEXT)\b/gi, '');
function Tracks({ streams, now, onPick }: { streams: MediaStream[]; now: Now; onPick(k: 'Audio' | 'Subtitle', i: number): void }) {
  const [a, setA] = useState(now.audio), [s, setS] = useState(now.subtitle); useEffect(() => { setA(now.audio); setS(now.subtitle); }, [now]);
  const col = (title: string, list: { i: number; name: string }[], cur: number | undefined, pick: (i: number) => void) => <div><h3>{title}</h3>{list.map(x => <button key={x.i} aria-pressed={x.i === cur} onClick={() => pick(x.i)}>{x.name}{x.i === cur && <Check size={18} />}</button>)}</div>;
  return <div className="sheet two">{col('Audio', streams.filter(x => x.Type === 'Audio').map(x => ({ i: x.Index, name: label(x) })), a, i => { setA(i); onPick('Audio', i); })}{col('Subtitles', [{ i: -1, name: 'Off' }, ...streams.filter(x => x.Type === 'Subtitle').map(x => ({ i: x.Index, name: label(x) }))], s, i => { setS(i); onPick('Subtitle', i); })}</div>;
}
function Tune({ v, close }: { v: HTMLVideoElement; close(): void }) { const extra = useMemo(pluginButtons, []); return <div className="sheet"><h3>Speed</h3><div className="speeds">{[0.5, 0.75, 1, 1.25, 1.5, 2].map(r => <button key={r} aria-pressed={v.playbackRate === r} onClick={() => { v.playbackRate = r; }}>{r}×</button>)}</div><button onClick={() => { close(); nativeClick('.btnVideoOsdSettings'); }}>Quality and playback details</button>{extra.map(b => <button key={b.label} onClick={() => { close(); b.press(); }}>{b.label}</button>)}</div>; }
function NextCard({ it, part, left, onPlay, onHide }: { it: Item; part: number; left: number; onPlay(): void; onHide(): void }) { const c = useClient(); return <div className="next-card"><button className="next-art" onClick={onPlay} aria-label={`Play next episode, ${it.Name}`}><span><Img src={images.primary(c, it, 480) ?? images.backdrop(c, it, 480)} eager /></span><Play size={26} fill="currentColor" /><svg aria-hidden="true"><rect pathLength={100} /><rect pathLength={100} className="run" style={{ strokeDashoffset: 100 - Math.min(1, part) * 100 }} /></svg></button><div><small>Next in {Math.max(1, Math.ceil(left))}s</small><b>{episodeCode(it)} · {it.Name}</b><div className="actions"><button className="btn accent small" onClick={onPlay}>Play now</button><button className="btn soft small" onClick={onHide}>Watch credits</button></div></div></div>; }
