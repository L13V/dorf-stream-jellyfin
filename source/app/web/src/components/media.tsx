import { useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Play, Plus, Star, Volume2, VolumeX } from 'lucide-react';
import { episodeCode, images, minutesLeft, progress, qualityBadges, runtime, years, type Item, type JellyfinClient } from '@dorf/core';
import { useClient } from '../lib/session';
import { wakeFile } from '../lib/host';
import { fetchSoon } from '../lib/queue';
import { keepMark, keepSoft, markNow, softNow } from '../lib/first';
import { getSet, headStart } from '../lib/head';
import { isTv } from '../lib/remote';
import { useItemActions } from '../lib/data';
import { setPrefs, usePrefs } from '../lib/prefs';
import { start } from '../lib/player';
import { clockFor } from '../lib/timing';
import { cx, Img, toast } from './ui';

/** When it would finish if you pressed Play now. */
const endsAt = (it: Item) => { const left = (it.RunTimeTicks ?? 0) - (it.UserData?.PlaybackPositionTicks ?? 0); return left > 0 ? new Date(Date.now() + left / 1e4).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''; };
export function MetaLine({ it, badges = true, ends }: { it: Item; badges?: boolean; ends?: boolean }) {
  const q = badges ? qualityBadges(it.MediaSources?.[0]?.MediaStreams ?? it.MediaStreams) : [], n = it.ChildCount;
  return <div className="meta">
    {!!it.CommunityRating && <span className="score"><Star size={14} fill="currentColor" strokeWidth={0} />{it.CommunityRating.toFixed(1)}</span>}
    {years(it) && <span>{years(it)}</span>}
    {it.OfficialRating && <span className="cert">{it.OfficialRating}</span>}
    {it.Type === 'Series' ? !!n && <span>{n} {n === 1 ? 'season' : 'seasons'}</span> : !!runtime(it.RunTimeTicks) && <span>{runtime(it.RunTimeTicks)}</span>}
    {ends && endsAt(it) && <span className="ends">Ends at {endsAt(it)}</span>}
    {q.map(x => <span key={x} className="tag">{x}</span>)}
  </div>;
}
export const bigUrl = (c: JellyfinClient, it: Item) => images.backdrop(c, it, innerWidth > 1000 ? 1920 : 1080);
/** A soft version that is already here shows at once; the sharp one fades in over it. */
export function BigPicture({ it }: { it: Item }) { const c = useClient(), soft = images.backdrop(c, it, 160), box = useRef<(() => void) | null>(null); if (!box.current) { const a = clockFor('big picture'); box.current = () => a(it.Name); } return <>{soft && <img className="soft" src={softNow(soft) ?? soft} alt="" decoding="sync" onLoad={e => keepSoft(soft, e.currentTarget)} />}<Img src={bigUrl(c, it)} eager onReady={box.current} /></>; }
const asked = new Set<string>();
/** Asks for a title's large picture while someone is still looking at its card. */
export function fetchAhead(c: JellyfinClient, it: Item) { const u = bigUrl(c, it); if (!u || asked.has(u)) return; asked.add(u); fetchSoon(images.backdrop(c, it, 160)); fetchSoon(u); }
interface Mark { src: string; shape: number }
const marks = new Map<string, Promise<Mark | null>>();
/** Logo files often carry a lot of empty space, and vector ones claim to be tiny. This draws them large, cuts the space off and reports the real proportions. */
function trim(url: string, original = false): Promise<Mark | null> {
  return new Promise(done => { const im = new Image(); im.onerror = () => done(null); im.onload = () => { try {
    // The server turns vector logos into thumbnails; the untouched file is sharp at any size.
    if (!original && im.naturalWidth < 200) return done(trim(url.replace(/&?(maxWidth|quality)=[^&]*/g, '') + '&format=Svg', true));
    const up = im.naturalWidth < 500 ? 900 / (im.naturalWidth || 300) : 1, w = Math.round((im.naturalWidth || 300) * up), h = Math.round((im.naturalHeight || 150) * up), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; let l = w, t = h, r = 0, b = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    if (r <= l || b <= t) return done(null); l = Math.max(0, l - 2); t = Math.max(0, t - 2); const cw = Math.min(w - l, r - l + 4), ch = Math.min(h - t, b - t + 4), out = document.createElement('canvas'); out.width = cw; out.height = ch; out.getContext('2d')!.drawImage(cv, l, t, cw, ch, 0, 0, cw, ch);
    out.toBlob(x => done(x ? { src: URL.createObjectURL(x), shape: cw / ch } : { src: url, shape: w / h }));
  } catch { done({ src: url, shape: im.naturalWidth / im.naturalHeight || 3 }); } }; im.src = url; });
}
export const markOf = (url: string) => { if (!marks.has(url)) marks.set(url, trim(url)); return marks.get(url)!; };
/** The title as artwork when there is a logo, otherwise set in type. Tall and wide logos get the same visual weight. */
export function TitleArt({ it, width, className, as: As = 'div' }: { it: Item; width?: number; className?: string; as?: 'div' | 'h1' }) {
  const c = useClient(), src = images.logo(c, it, 900), [m, set] = useState<Mark | null | undefined>(() => markNow(src) ?? undefined), name = it.Type === 'Episode' ? it.SeriesName ?? it.Name : it.Name;
  useEffect(() => { let live = true; set(markNow(src) ?? undefined); if (src) markOf(src).then(x => { if (!live) return; set(x); if (x && width && width >= 900) keepMark(src, x); }); else set(null); return () => { live = false; }; }, [src]);
  return <As className={cx('title-art', className)} aria-label={name}>{m ? <img className="mark" src={m.src} alt={name} style={{ '--sq': Math.sqrt(m.shape), aspectRatio: m.shape } as React.CSSProperties} /> : m === null && <span className="title-type">{name}</span>}</As>;
}
/** Hands over to Jellyfin's own player, so Intro Skipper and the other player extras keep working. */
export function usePlay() { const c = useClient(); return (it: Item, fromStart = false) => { start(c, it, fromStart).catch(() => toast('Playback did not start. Reload the page and try again.')); }; }

/** Play or carry on. The button itself fills to where you stopped. */
export function PlayButton({ it, target, small }: { it: Item; target: Item | null | undefined; small?: boolean }) {
  const c = useClient(), play = usePlay(), wait = useRef(0), wake = () => { wakeFile(c, target); getSet(c, target); }, off = () => clearTimeout(wait.current), soon = (ms: number) => { wake(); off(); wait.current = window.setTimeout(() => headStart(c, target), ms); }, done = target ? progress(target) : 0, left = target ? minutesLeft(target) : 0, going = done > 0.5 && done < 98;
  return <button className={cx('btn accent', small && 'small', going && 'going')} disabled={!target} onPointerEnter={e => e.pointerType === 'mouse' && soon(160)} onPointerDown={() => { off(); wake(); headStart(c, target); }} onPointerLeave={off} onFocus={() => (isTv() ? soon(900) : wake())} onBlur={off} onClick={() => { off(); if (target) play(target); }}>{going && <i style={{ width: `${done}%` }} />}<Play size={small ? 18 : 22} fill="currentColor" /><span>{going ? 'Resume' : 'Play'}{it.Type === 'Series' && target && ` ${episodeCode(target)}`}{going && !small && <small>{left}m left</small>}</span></button>;
}
export function SoundButton() { const p = usePrefs(); return <button className="round" aria-label={p.previewSound ? 'Mute preview' : 'Unmute preview'} onClick={() => setPrefs({ previewSound: !p.previewSound })}>{p.previewSound ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>; }
export function FavoriteButton({ it, label }: { it: Item; label?: boolean }) { const a = useItemActions(), on = !!it.UserData?.IsFavorite; return <button className={label ? 'btn soft' : 'round'} aria-pressed={on} aria-label={on ? 'Remove from My List' : 'Add to My List'} title={on ? 'Remove from My List' : 'Add to My List'} onClick={e => { e.stopPropagation(); a.toggleFavorite(it); }}>{on ? <Check size={20} /> : <Plus size={20} />}{label && 'My List'}</button>; }

export function WatchedButton({ it, small }: { it: Item; small?: boolean }) { const a = useItemActions(), on = !!it.UserData?.Played, name = on ? 'Mark as unwatched' : 'Mark as watched'; return <button className={cx('round', small && 'tiny')} aria-label={name} title={name} onClick={() => a.togglePlayed(it)}>{on ? <EyeOff size={small ? 17 : 20} /> : <Eye size={small ? 17 : 20} />}</button>; }

export function ProgressBar({ it }: { it: Item }) { const p = progress(it); return p > 0.5 && p < 98 ? <span className="bar" role="progressbar" aria-valuenow={Math.round(p)} aria-label="Watched"><i style={{ width: `${p}%` }} /></span> : null; }
