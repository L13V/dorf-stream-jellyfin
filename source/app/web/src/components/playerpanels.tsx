// The panels that open over a film: chapters, episodes, audio and subtitles, quality and speed.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { clock, images, trickplayAt, type Item, type MediaSource, type MediaStream } from '@dorf/core';
import { useClient } from '../lib/session';
import { currentQuality, openNative, pluginButtons, qualityChoices, setQuality, startedAt, type Now } from '../lib/player';
import { Img, Spinner, cx, toast } from './ui';

/** A popover on a big screen, a sheet from below on a phone, a drawer from the side when the phone is held sideways. */
function Sheet({ title, close, className, children }: { title: string; close(): void; className?: string; children: ReactNode }) { return <div className={cx('sheet', className)} role="dialog" aria-label={title}><header className="sheet-head"><h2>{title}</h2><button className="sheet-x" aria-label="Close" onClick={close}><X size={22} /></button></header><div className="sheet-body">{children}</div></div>; }

export interface Part { a: number; b: number; name: string; tag?: string; i: number }
/** The film's chapters, or none when the file only has a beginning. */
export function chaptersOf(it: Item, total: number): Part[] {
  const l = (it.Chapters ?? []).map((x, i) => ({ t: x.StartPositionTicks / 1e7, name: x.Name, tag: x.ImageTag, i })).filter(x => x.t < total - 2); if (l.length < 2) return [];
  return l.map((x, n) => ({ a: x.t, b: l[n + 1]?.t ?? total, name: x.name || `Chapter ${n + 1}`, tag: x.tag, i: x.i }));
}
/** The picture at a moment: Jellyfin's own chapter picture, then a timeline preview, then the film's artwork. */
function Moment({ it, part, sourceId }: { it: Item; part: Part; sourceId: string }) {
  const c = useClient(), [none, setNone] = useState(false), f = part.tag ? null : trickplayAt(c, it, sourceId, part.a + Math.min(12, (part.b - part.a) / 3));
  if (part.tag) return <Img src={c.url(`/Items/${it.Id}/Images/Chapter/${part.i}`, { tag: part.tag, maxWidth: 480, quality: 88 })} />;
  if (f) return <i className="moment" style={{ aspectRatio: `${f.width}/${f.height}`, backgroundImage: `url("${f.url}")`, backgroundSize: `${f.cols * 100}% ${f.rows * 100}%`, backgroundPosition: `${f.cols > 1 ? f.x / f.width / (f.cols - 1) * 100 : 0}% ${f.rows > 1 ? f.y / f.height / (f.rows - 1) * 100 : 0}%` }} />;
  if (!none) return <img className="img on" loading="lazy" alt="" src={c.url(`/DorfStream/Chapter/${it.Id}/${Math.round(part.a + Math.min(8, (part.b - part.a) / 4))}`, { ApiKey: c.session?.token })} onError={() => setNone(true)} />;
  return <><Img src={images.backdrop(c, it, 480)} /><em className="moment-n">{part.i + 1}</em></>;
}
export function ChapterShelf({ it, parts, at, sourceId, go, close }: { it: Item; parts: Part[]; at: number; sourceId: string; go(t: number): void; close(): void }) {
  const ref = useRef<HTMLDivElement>(null), now = parts.findIndex(p => at >= p.a && at < p.b); useEffect(() => { ref.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [now]);
  // Going back lands on the start of this chapter first, like a disc player.
  const back = () => go(at - (parts[now]?.a ?? 0) > 4 || now < 1 ? parts[Math.max(0, now)].a : parts[now - 1].a);
  return <Sheet title="Chapters" close={close} className="wide chapters"><div className="step"><button onClick={back} disabled={now < 0}><ChevronLeft size={20} />Previous</button><span>{now + 1} of {parts.length}</span><button onClick={() => go(parts[now + 1].a)} disabled={now >= parts.length - 1}>Next<ChevronRight size={20} /></button></div>
    <div className="shelf-list" ref={ref}>{parts.map((p, i) => <button key={i} aria-current={i === now} onClick={() => go(p.a)}><span><Moment it={it} part={p} sourceId={sourceId} />{i === now && <u style={{ width: `${(at - p.a) / (p.b - p.a) * 100}%` }} />}</span><b>{p.name}</b><small>{clock(p.a)}{i === now ? ' · Playing now' : ` · ${Math.max(1, Math.round((p.b - p.a) / 60))} min`}</small></button>)}</div></Sheet>;
}
export function EpisodeShelf({ series, at, onPick, close }: { series: string; at: Item; onPick(e: Item): void; close(): void }) {
  const c = useClient(), [season, setSeason] = useState(at.SeasonId), seasons = useQuery({ queryKey: ['seasons', series], queryFn: () => c.seasons(series) }).data ?? [], eps = useQuery({ queryKey: ['episodes', series, season], enabled: !!season, queryFn: () => c.episodes(series, { seasonId: season }) }).data, ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [eps]);
  return <Sheet title="Episodes" close={close} className="wide">{seasons.length > 1 && <div className="shelf-tabs">{seasons.map(s => <button key={s.Id} role="tab" aria-selected={s.Id === season} onClick={() => setSeason(s.Id)}>{s.Name}</button>)}</div>}<div className="shelf-list" ref={ref}>{eps?.map(e => <button key={e.Id} aria-current={e.Id === at.Id} onClick={() => e.Id !== at.Id && onPick(e)}><span><Img src={images.primary(c, e, 400) ?? images.backdrop(c, e, 400)} />{e.UserData?.Played && <Check size={16} strokeWidth={3} />}</span><b>{e.IndexNumber}. {e.Name}</b><small>{e.Id === at.Id ? 'Playing now' : e.Overview}</small></button>)}</div></Sheet>;
}
const lang = (s: MediaStream) => { try { return s.Language && s.Language !== 'und' ? new Intl.DisplayNames(undefined, { type: 'language', fallback: 'none' }).of(s.Language) : undefined; } catch { return undefined; } };
const SOUND: Record<number, string> = { 1: 'Mono', 2: 'Stereo', 6: '5.1 surround', 8: '7.1 surround' };
/** "English" over "5.1 surround, Commentary", instead of one long technical line. */
function describe(s: MediaStream): { name: string; note: string } {
  const l = lang(s), extra = s.Title && s.Title !== l ? s.Title : '', bits = s.Type === 'Audio' ? [SOUND[s.Channels ?? 0] && !/\b[57]\.1\b/.test(extra) ? SOUND[s.Channels ?? 0] : '', extra] : [extra, s.IsForced && !/forced/i.test(extra) ? 'Foreign parts only' : '', s.IsHearingImpaired && !/sdh|cc/i.test(extra) ? 'For hard of hearing' : ''];
  return { name: l ?? (s.Title || s.DisplayTitle || 'Unknown language'), note: bits.filter(b => b && b !== (l ?? s.Title)).join(' · ') };
}
export function Tracks({ streams, now, onPick, close }: { streams: MediaStream[]; now: Now; onPick(k: 'Audio' | 'Subtitle', i: number): void; close(): void }) {
  const [a, setA] = useState(now.audio), [s, setS] = useState(now.subtitle); useEffect(() => { setA(now.audio); setS(now.subtitle); }, [now]);
  const col = (title: string, list: { i: number; name: string; note: string }[], cur: number | undefined, pick: (i: number) => void) => <div><h3>{title}</h3>{list.map(x => <button key={x.i} aria-pressed={x.i === cur} onClick={() => pick(x.i)}><span>{x.name}{x.note && <small>{x.note}</small>}</span>{x.i === cur && <Check size={20} />}</button>)}</div>;
  return <Sheet title="Audio and subtitles" close={close} className="two">{col('Audio', streams.filter(x => x.Type === 'Audio').map(x => ({ i: x.Index, ...describe(x) })), a, i => { setA(i); onPick('Audio', i); })}{col('Subtitles', [{ i: -1, name: 'Off', note: '' }, ...streams.filter(x => x.Type === 'Subtitle').map(x => ({ i: x.Index, ...describe(x) }))], s, i => { setS(i); onPick('Subtitle', i); })}</Sheet>;
}
const WHY: Record<string, string> = { ContainerNotSupported: 'this browser cannot open the file type', VideoCodecNotSupported: 'this browser cannot play the video format', AudioCodecNotSupported: 'this browser cannot play the sound format', ContainerBitrateExceedsLimit: 'the chosen quality is lower than the file', VideoBitrateNotSupported: 'the chosen quality is lower than the file', SubtitleCodecNotSupported: 'these subtitles have to be drawn into the picture', VideoRangeTypeNotSupported: 'this screen cannot show the HDR type', AudioChannelsNotSupported: 'this device cannot play that many sound channels' };
function happening(n: Now): { head: string; why: string } {
  const l = n.live; if (!l) return { head: n.method === 'DirectPlay' ? 'Playing the original file' : 'Playing', why: 'Nothing is converted, so this is the best it can look.' };
  const why = (l.reasons ?? []).map(r => WHY[r]).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 2).join(', and '), because = why ? `Because ${why}.` : '';
  if (l.video) return { head: l.audio ? 'Original picture and sound, repacked' : 'Original picture, sound converted', why: because };
  return { head: `Converted to ${l.height ? `${l.height}p` : 'a smaller picture'}`, why: because };
}
export function Quality({ v, now, source, refresh, close }: { v: HTMLVideoElement; now: Now; source?: MediaSource; refresh(): void; close(): void }) {
  const list = useMemo(() => qualityChoices(source), [source]), [cur, setCur] = useState(() => currentQuality(list)), [busy, setBusy] = useState<number | null>(null), extra = useMemo(pluginButtons, []), state = happening(now);
  const pick = async (id: number) => { setBusy(id); const ok = await setQuality(id); setBusy(null); if (ok) { setCur(id); [900, 2500, 5000].forEach(ms => setTimeout(refresh, ms)); } else toast('Jellyfin did not accept that quality.'); };
  return <Sheet title="Quality and speed" close={close} className="quality"><div className="q-now"><b>{state.head}</b>{state.why && <small>{state.why}</small>}</div>
    <div className="q-list" role="radiogroup" aria-label="Quality">{list.map(q => <button key={q.id} role="radio" aria-checked={q.id === cur} aria-pressed={q.id === cur} disabled={busy !== null} onClick={() => q.id !== cur && pick(q.id)}><span>{q.name}<small>{q.note}</small></span>{busy === q.id ? <Spinner /> : q.id === cur && <Check size={20} />}</button>)}</div>
    <h3>Speed</h3><div className="speeds">{[0.5, 0.75, 1, 1.25, 1.5, 2].map(r => <button key={r} aria-pressed={v.playbackRate === r} onClick={() => { v.playbackRate = r; }}>{r === 1 ? 'Normal' : `${r}×`}</button>)}</div>
    <div className="q-more">{extra.map(b => <button key={b.label} onClick={() => { close(); b.press(); }}>{b.label}</button>)}<button onClick={() => { close(); openNative(); }}>More options</button>{startedAt.took > 0 && <small>Started in {(startedAt.took / 1000).toFixed(1)} s</small>}</div></Sheet>;
}
