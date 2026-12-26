// Drives Jellyfin's own player from our controls. The video, conversion, subtitles, progress saving and plugins stay Jellyfin's.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Item, JellyfinClient, MediaSource } from '@dorf/core';
import { isClassic, playInHost } from './host';

export const videoEl = () => document.querySelector<HTMLVideoElement>('video.htmlvideoplayer');
const native = (sel: string) => document.querySelector<HTMLElement>(`#videoOsdPage:not(.hide) ${sel}, .videoOsdBottom ${sel}`);
export const nativeClick = (sel: string) => { const b = native(sel); if (!b || b.classList.contains('hide')) return false; b.click(); return true; };

/** What was just asked to play, so the opening can show it before any video exists. */
let opening: Item | null = null; const subs = new Set<() => void>(), tell = () => subs.forEach(f => f());
export const useOpening = () => useSyncExternalStore(f => (subs.add(f), () => { subs.delete(f); }), () => opening);
export const closeOpening = () => { if (opening) { opening = null; tell(); } };
export const startedAt = { t: 0, took: 0 };
export async function start(c: JellyfinClient, it: Item, fromStart = false) { startedAt.t = performance.now(); startedAt.took = 0; opening = it; tell(); goSideways(); try { await playInHost(c, it, fromStart); setTimeout(() => { if (opening === it && !videoEl()) closeOpening(); }, 20_000); } catch (e) { closeOpening(); throw e; } }

export const onVideoPage = () => /^#\/video/.test(location.hash) && !isClassic();
export function useVideoPage() { const [on, set] = useState(onVideoPage); useEffect(() => { const f = () => set(onVideoPage()); addEventListener('dorf:address', f); return () => removeEventListener('dorf:address', f); }, []); return on; }

export interface Now { item: Item; sourceId?: string; audio?: number; subtitle: number; method?: string; live?: { video: boolean; audio: boolean; height?: number; reasons?: string[] } }
interface Sess { Id: string; UserId?: string; NowPlayingItem?: Item; PlayState?: { MediaSourceId?: string; AudioStreamIndex?: number; SubtitleStreamIndex?: number; PlayMethod?: string }; TranscodingInfo?: { IsVideoDirect: boolean; IsAudioDirect: boolean; Height?: number; TranscodeReasons?: string[] | string } }
const mine = async (c: JellyfinClient) => { const l = await c.get<Sess[]>('/Sessions', { deviceId: c.platform.deviceId }); return l.find(s => s.NowPlayingItem && s.UserId?.replace(/-/g, '') === c.userId.replace(/-/g, '')) ?? l.find(s => s.NowPlayingItem); };
/** The title in this window, read from the video's own address when it shows one, so another open tab cannot mislead us. */
const idInSrc = () => /\/videos\/([0-9a-f-]{32,36})\//i.exec(videoEl()?.currentSrc ?? '')?.[1]?.replace(/-/g, '');
export async function nowPlaying(c: JellyfinClient): Promise<Now | null> { const s = await mine(c), here = idInSrc(); if (here && s?.NowPlayingItem?.Id.replace(/-/g, '') !== here) { const item = await c.item(here); return { item, sourceId: item.MediaSources?.[0]?.Id, audio: item.MediaSources?.[0]?.DefaultAudioStreamIndex, subtitle: item.MediaSources?.[0]?.DefaultSubtitleStreamIndex ?? -1 }; } if (!s?.NowPlayingItem) return null; const p = s.PlayState ?? {}; return { item: await c.item(s.NowPlayingItem.Id), sourceId: p.MediaSourceId, audio: p.AudioStreamIndex, subtitle: p.SubtitleStreamIndex ?? -1, method: p.PlayMethod, live: s.TranscodingInfo && p.PlayMethod !== 'DirectPlay' ? { video: s.TranscodingInfo.IsVideoDirect, audio: s.TranscodingInfo.IsAudioDirect, height: s.TranscodingInfo.Height, reasons: typeof s.TranscodingInfo.TranscodeReasons === 'string' ? s.TranscodingInfo.TranscodeReasons.split(/,\s*/) : s.TranscodingInfo.TranscodeReasons } : undefined }; }
export async function setTrack(c: JellyfinClient, kind: 'Audio' | 'Subtitle', index: number) { const s = await mine(c); if (s) await c.post(`/Sessions/${s.Id}/Command`, { Name: `Set${kind}StreamIndex`, Arguments: { Index: String(index) } }); }
/** Moves to a moment. Files and full-length streams jump at once; anything else goes through Jellyfin. */
export async function seekTo(c: JellyfinClient, t: number, total: number) { const v = videoEl(); if (!v) return; t = Math.max(0, Math.min(total - 0.5, t)); if (Number.isFinite(v.duration) && Math.abs(v.duration - total) < Math.max(4, total * 0.03)) { v.currentTime = t; return; } const s = await mine(c); if (s) await c.post(`/Sessions/${s.Id}/Playing/Seek`, undefined, { seekPositionTicks: Math.round(t * 1e7) }); }

const KNOWN = /btn(Record|PreviousTrack|PreviousChapter|Rewind|Pause|FastForward|NextChapter|NextTrack|UserRating|Subtitles|Audio|VideoOsdSettings|AirPlay|Pip|Fullscreen|Cast)|buttonMute/;
/** Buttons other plugins added to Jellyfin's player bar. They are offered in our menu and pressed on their behalf. */
export function pluginButtons() { return [...document.querySelectorAll<HTMLElement>('.videoOsdBottom .buttons button')].filter(b => !KNOWN.test(b.className) && !b.classList.contains('hide')).map(b => ({ label: (b.title || b.getAttribute('aria-label') || '').replace(/\s*\(.*\)$/, '').trim(), press: () => b.click() })).filter(b => b.label); }

// ---------- quality ----------
export interface Choice { id: number; name: string; note: string }
const hourly = (bits: number) => { const gb = bits * 3600 / 8e9; return gb >= 1 ? `about ${gb >= 10 ? Math.round(gb) : gb.toFixed(1)} GB an hour` : `about ${Math.round(gb * 1000 / 50) * 50} MB an hour`; };
/** A few sensible steps below the file itself, instead of a list of fourteen speeds. */
export function qualityChoices(src?: MediaSource): Choice[] {
  const v = src?.MediaStreams?.find(s => s.Type === 'Video'), rate = src?.Bitrate ?? v?.BitRate ?? 0, h = v?.Height ?? 0, w = v?.Width ?? 0, size = w >= 3800 || h > 1500 ? '4K' : w >= 2500 || h > 1200 ? '1440p' : w >= 1800 || h > 800 ? '1080p' : h ? `${h}p` : '';
  const steps: [number, string, number][] = [[20e6, '4K, lighter', 2000], [10e6, '1080p, best', 1000], [6e6, '1080p', 1000], [4e6, '720p', 700], [15e5, '720p, light', 700], [72e4, '480p, saves the most data', 0]], tall = size === '4K' ? 2160 : size === '1440p' ? 1440 : size === '1080p' ? 1080 : h || 1080;
  return [{ id: 0, name: 'Automatic', note: 'The best your connection can carry' }, { id: -1, name: `Original${size ? `, ${size}` : ''}`, note: rate ? hourly(rate) : 'The file as it is' }, ...steps.filter(([b, , t]) => (!rate || b < rate * 0.85) && t <= tall).map(([id, name]) => ({ id, name, note: hourly(id) }))];
}
/** What Jellyfin has remembered for this browser. */
export function currentQuality(list: Choice[]): number { try { const get = (n: string) => { const k = Object.keys(localStorage).find(k => k.toLowerCase().endsWith(`${n}-video-${home}`)); return k ? localStorage.getItem(k) : null; }; if (get('enableautobitratebitrate') !== 'false') return 0; const max = Number(get('maxbitrate')); return list.slice(2).find(q => q.id <= max * 1.05 && q.id >= max * 0.6)?.id ?? -1; } catch { return 0; } }
let home = true; export const learnNetwork = (c: JellyfinClient) => { c.get<{ IsInNetwork: boolean }>('/System/Endpoint').then(r => { home = r.IsInNetwork; }).catch(() => {}); };
const until = async <T,>(f: () => T | null | undefined | false, ms = 2500) => { for (let t = 0; t < ms; t += 30) { const r = f(); if (r) return r; await new Promise(r => setTimeout(r, 30)); } return null; };
const rows = () => [...document.querySelectorAll<HTMLElement>('.actionSheet .actionSheetMenuItem')];
/** Jellyfin only changes quality through its own menu, so that menu is worked out of sight. 0 is automatic, -1 the file itself. */
export async function setQuality(id: number): Promise<boolean> {
  const quiet = document.documentElement.classList; quiet.add('dorf-quiet');
  try {
    if (!nativeClick('.btnVideoOsdSettings')) return false; const q = await until(() => rows().find(e => e.dataset.id === 'quality')); if (!q) return false; q.click();
    const list = await until(() => { const l = rows().filter(e => /^\d+$/.test(e.dataset.id ?? '')); return l.length > 1 && l; }); if (!list) return false;
    const by = list.map(e => ({ e, n: Number(e.dataset.id) })), real = by.filter(x => x.n > 0).sort((a, b) => b.n - a.n), hit = id === 0 ? by.find(x => x.n === 0) : id < 0 ? real[0] : real.find(x => x.n <= id) ?? real[real.length - 1]; if (!hit) return false;
    hit.e.click(); await until(() => !rows().length, 1500); return true;
  } finally { setTimeout(() => quiet.remove('dorf-quiet'), 250); }
}
export const openNative = () => nativeClick('.btnVideoOsdSettings');

// ---------- phones ----------
export const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
let turned = false; type Turn = { lock?(o: string): Promise<void>; unlock?(): void };
/** On a phone a film takes the whole screen and turns sideways, where the browser allows it. */
export function goSideways() { if (!isPhone() || document.fullscreenElement || !document.documentElement.requestFullscreen) return; document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { turned = true; return (screen.orientation as unknown as Turn).lock?.('landscape'); }).catch(() => {}); }
export function goUpright() { if (!turned) return; turned = false; try { (screen.orientation as unknown as Turn).unlock?.(); } catch { /* it turns back by itself */ } if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
