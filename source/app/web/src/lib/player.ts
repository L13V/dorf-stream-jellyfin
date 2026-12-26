// Drives Jellyfin's own player from our controls. The video, conversion, subtitles, progress saving and plugins stay Jellyfin's.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Item, JellyfinClient } from '@dorf/core';
import { isClassic, playInHost } from './host';

export const videoEl = () => document.querySelector<HTMLVideoElement>('video.htmlvideoplayer');
const native = (sel: string) => document.querySelector<HTMLElement>(`#videoOsdPage:not(.hide) ${sel}, .videoOsdBottom ${sel}`);
export const nativeClick = (sel: string) => { const b = native(sel); if (!b || b.classList.contains('hide')) return false; b.click(); return true; };

/** What was just asked to play, so the opening can show it before any video exists. */
let opening: Item | null = null; const subs = new Set<() => void>(), tell = () => subs.forEach(f => f());
export const useOpening = () => useSyncExternalStore(f => (subs.add(f), () => { subs.delete(f); }), () => opening);
export const closeOpening = () => { if (opening) { opening = null; tell(); } };
export const startedAt = { t: 0 };
export async function start(c: JellyfinClient, it: Item, fromStart = false) { startedAt.t = performance.now(); opening = it; tell(); try { await playInHost(c, it, fromStart); setTimeout(() => { if (opening === it && !videoEl()) closeOpening(); }, 20_000); } catch (e) { closeOpening(); throw e; } }

export const onVideoPage = () => /^#\/video/.test(location.hash) && !isClassic();
export function useVideoPage() { const [on, set] = useState(onVideoPage); useEffect(() => { const f = () => set(onVideoPage()); addEventListener('dorf:address', f); return () => removeEventListener('dorf:address', f); }, []); return on; }

export interface Now { item: Item; sourceId?: string; audio?: number; subtitle: number; method?: string }
interface Sess { Id: string; UserId?: string; NowPlayingItem?: Item; PlayState?: { MediaSourceId?: string; AudioStreamIndex?: number; SubtitleStreamIndex?: number; PlayMethod?: string } }
const mine = async (c: JellyfinClient) => { const l = await c.get<Sess[]>('/Sessions', { deviceId: c.platform.deviceId }); return l.find(s => s.NowPlayingItem && s.UserId?.replace(/-/g, '') === c.userId.replace(/-/g, '')) ?? l.find(s => s.NowPlayingItem); };
/** The title in this window, read from the video's own address when it shows one, so another open tab cannot mislead us. */
const idInSrc = () => /\/videos\/([0-9a-f-]{32,36})\//i.exec(videoEl()?.currentSrc ?? '')?.[1]?.replace(/-/g, '');
export async function nowPlaying(c: JellyfinClient): Promise<Now | null> { const s = await mine(c), here = idInSrc(); if (here && s?.NowPlayingItem?.Id.replace(/-/g, '') !== here) { const item = await c.item(here); return { item, sourceId: item.MediaSources?.[0]?.Id, audio: item.MediaSources?.[0]?.DefaultAudioStreamIndex, subtitle: item.MediaSources?.[0]?.DefaultSubtitleStreamIndex ?? -1 }; } if (!s?.NowPlayingItem) return null; const p = s.PlayState ?? {}; return { item: await c.item(s.NowPlayingItem.Id), sourceId: p.MediaSourceId, audio: p.AudioStreamIndex, subtitle: p.SubtitleStreamIndex ?? -1, method: p.PlayMethod }; }
export async function setTrack(c: JellyfinClient, kind: 'Audio' | 'Subtitle', index: number) { const s = await mine(c); if (s) await c.post(`/Sessions/${s.Id}/Command`, { Name: `Set${kind}StreamIndex`, Arguments: { Index: String(index) } }); }
/** Moves to a moment. Files and full-length streams jump at once; anything else goes through Jellyfin. */
export async function seekTo(c: JellyfinClient, t: number, total: number) { const v = videoEl(); if (!v) return; t = Math.max(0, Math.min(total - 0.5, t)); if (Number.isFinite(v.duration) && Math.abs(v.duration - total) < Math.max(4, total * 0.03)) { v.currentTime = t; return; } const s = await mine(c); if (s) await c.post(`/Sessions/${s.Id}/Playing/Seek`, undefined, { seekPositionTicks: Math.round(t * 1e7) }); }

const KNOWN = /btn(Record|PreviousTrack|PreviousChapter|Rewind|Pause|FastForward|NextChapter|NextTrack|UserRating|Subtitles|Audio|VideoOsdSettings|AirPlay|Pip|Fullscreen|Cast)|buttonMute/;
/** Buttons other plugins added to Jellyfin's player bar. They are offered in our menu and pressed on their behalf. */
export function pluginButtons() { return [...document.querySelectorAll<HTMLElement>('.videoOsdBottom .buttons button')].filter(b => !KNOWN.test(b.className) && !b.classList.contains('hide')).map(b => ({ label: (b.title || b.getAttribute('aria-label') || '').replace(/\s*\(.*\)$/, '').trim(), press: () => b.click() })).filter(b => b.label); }
