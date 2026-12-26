import type { JellyfinClient } from './client';
import type { Item, MediaSource, MediaStream, TrickplayInfo } from './types';
import { TICKS } from './types';

export interface StreamPlan { source: MediaSource; playSessionId: string; url: string; kind: 'file' | 'hls'; method: 'DirectPlay' | 'DirectStream' | 'Transcode'; audioIndex?: number; subtitleIndex: number; startSeconds: number }
export interface PlanOptions { startSeconds?: number; mediaSourceId?: string; audioIndex?: number; subtitleIndex?: number; maxBitrate?: number; forceConvert?: boolean }
export interface Cue { start: number; end: number; text: string }

export async function planStream(c: JellyfinClient, itemId: string, o: PlanOptions = {}): Promise<StreamPlan> {
  const max = o.maxBitrate || 200_000_000;
  const ask = (direct: boolean) => c.post<{ MediaSources: MediaSource[]; PlaySessionId: string; ErrorCode?: string }>(`/Items/${itemId}/PlaybackInfo`, {
    UserId: c.userId, DeviceProfile: c.platform.deviceProfile(max), MaxStreamingBitrate: max, StartTimeTicks: Math.round((o.startSeconds ?? 0) * TICKS),
    MediaSourceId: o.mediaSourceId, AudioStreamIndex: o.audioIndex, SubtitleStreamIndex: o.subtitleIndex, AutoOpenLiveStream: true, IsPlayback: true,
    EnableDirectPlay: direct, EnableDirectStream: true, EnableTranscoding: true, AllowVideoStreamCopy: !o.forceConvert, AllowAudioStreamCopy: !o.forceConvert,
  }, { userId: c.userId });
  let info = await ask(!o.forceConvert);
  let source = info.MediaSources?.find(s => s.Id === o.mediaSourceId) ?? info.MediaSources?.[0];
  if (info.ErrorCode || !source) throw new Error(info.ErrorCode === 'NotAllowed' ? 'You are not allowed to play this.' : 'This title cannot be played right now.');
  const audios = (source.MediaStreams ?? []).filter(s => s.Type === 'Audio');
  // A browser always plays the first audio track of a plain file, so any other track has to be re-wrapped by the server.
  if (source.SupportsDirectPlay && !o.forceConvert) {
    const want = o.audioIndex ?? source.DefaultAudioStreamIndex;
    if (want !== undefined && audios.length > 1 && want !== audios[0].Index) { info = await ask(false); source = info.MediaSources.find(s => s.Id === source!.Id) ?? info.MediaSources[0]; source.SupportsDirectPlay = false; }
  }
  const base = { source, playSessionId: info.PlaySessionId, audioIndex: o.audioIndex ?? source.DefaultAudioStreamIndex, subtitleIndex: o.subtitleIndex ?? source.DefaultSubtitleStreamIndex ?? -1, startSeconds: o.startSeconds ?? 0 };
  if (source.SupportsDirectPlay && !o.forceConvert)
    return { ...base, kind: 'file', method: 'DirectPlay', url: c.url(`/Videos/${itemId}/stream${source.Container ? '.' + source.Container.split(',')[0] : ''}`, { Static: true, mediaSourceId: source.Id, deviceId: c.platform.deviceId, ApiKey: c.session?.token, Tag: source.ETag, playSessionId: info.PlaySessionId }) };
  if (!source.TranscodingUrl) throw new Error('The server cannot convert this title for your browser.');
  const copy = /[?&]VideoCodec=/i.test(source.TranscodingUrl) && !/TranscodeReasons=[^&]*(Video|Bitrate|Subtitle)/i.test(source.TranscodingUrl);
  return { ...base, kind: source.TranscodingSubProtocol === 'http' ? 'file' : 'hls', method: copy ? 'DirectStream' : 'Transcode', url: c.server + source.TranscodingUrl };
}

const report = (p: StreamPlan, itemId: string, pos: number, extra: object = {}) => ({ ItemId: itemId, MediaSourceId: p.source.Id, PlaySessionId: p.playSessionId, PlayMethod: p.method, PositionTicks: Math.round(pos * TICKS), AudioStreamIndex: p.audioIndex, SubtitleStreamIndex: p.subtitleIndex, CanSeek: true, LiveStreamId: p.source.LiveStreamId, ...extra });
export const reportStart = (c: JellyfinClient, p: StreamPlan, id: string, pos: number) => c.post('/Sessions/Playing', report(p, id, pos)).catch(() => {});
export const reportProgress = (c: JellyfinClient, p: StreamPlan, id: string, pos: number, paused: boolean, event = 'timeupdate') => c.post('/Sessions/Playing/Progress', report(p, id, pos, { IsPaused: paused, EventName: event })).catch(() => {});
export async function reportStop(c: JellyfinClient, p: StreamPlan, id: string, pos: number) {
  // keepalive lets the last position get out while the page is closing
  await fetch(c.url('/Sessions/Playing/Stopped'), { method: 'POST', keepalive: true, headers: { Authorization: c.authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify(report(p, id, pos)) }).catch(() => {});
  if (p.method !== 'DirectPlay') await stopConverting(c, p);
}
export const stopConverting = (c: JellyfinClient, p: StreamPlan) => fetch(c.url('/Videos/ActiveEncodings', { deviceId: c.platform.deviceId, playSessionId: p.playSessionId }), { method: 'DELETE', keepalive: true, headers: { Authorization: c.authHeader() } }).catch(() => {});

export async function loadCues(c: JellyfinClient, itemId: string, sourceId: string, index: number): Promise<Cue[]> {
  const r = await c.get<{ TrackEvents: { Text: string; StartPositionTicks: number; EndPositionTicks: number }[] }>(`/Videos/${itemId}/${sourceId}/Subtitles/${index}/0/Stream.js`);
  const data = typeof r === 'string' ? JSON.parse(r) : r;
  return (data.TrackEvents ?? []).map((e: any) => ({ start: e.StartPositionTicks / TICKS, end: e.EndPositionTicks / TICKS, text: String(e.Text).replace(/\{\\[^}]*\}/g, '').replace(/\\N/gi, '\n').replace(/<br\s*\/?>/gi, '\n') }));
}
export const isText = (s?: MediaStream) => !!s && (s.IsTextSubtitleStream ?? !/pgs|dvd|dvb|vobsub|xsub/i.test(s.Codec ?? ''));

/** Where to find the little scrub picture for a moment in the video. */
export function trickplayAt(c: JellyfinClient, it: Item, sourceId: string, t: number, want = 320) {
  const sets = it.Trickplay?.[sourceId] ?? Object.values(it.Trickplay ?? {})[0]; if (!sets) return null;
  const widths = Object.keys(sets).map(Number).sort((a, b) => a - b), w = widths.find(x => x >= want) ?? widths[widths.length - 1], s: TrickplayInfo = sets[String(w)];
  const n = Math.max(0, Math.min(s.ThumbnailCount - 1, Math.floor((t * 1000) / s.Interval))), per = s.TileWidth * s.TileHeight, tile = Math.floor(n / per), at = n % per;
  return { url: c.url(`/Videos/${it.Id}/Trickplay/${w}/${tile}.jpg`, { mediaSourceId: sourceId, ApiKey: c.session?.token }), x: (at % s.TileWidth) * s.Width, y: Math.floor(at / s.TileWidth) * s.Height, width: s.Width, height: s.Height, cols: s.TileWidth, rows: s.TileHeight, frames: s.ThumbnailCount };
}
/** Short silent clip made by the companion plugin. */
export const previewUrl = (c: JellyfinClient, id: string) => c.companion?.previews ? c.url(`/DorfStream/Preview/${id}`, { ApiKey: c.session?.token }) : null;
