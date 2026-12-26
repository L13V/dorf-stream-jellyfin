import type { Item, MediaStream } from './types';
import { TICKS } from './types';
export const seconds = (ticks?: number) => (ticks ?? 0) / TICKS;
export function runtime(ticks?: number) { const m = Math.round(seconds(ticks) / 60); if (m < 1) return ''; return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`; }
export function clock(s: number) { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; }
export function episodeCode(it: Item) { return it.ParentIndexNumber !== undefined && it.IndexNumber !== undefined ? `S${it.ParentIndexNumber} E${it.IndexNumber}${it.IndexNumberEnd ? '–' + it.IndexNumberEnd : ''}` : ''; }
export function years(it: Item) {
  if (!it.ProductionYear) return '';
  if (it.Type !== 'Series') return String(it.ProductionYear);
  const end = it.EndDate ? new Date(it.EndDate).getFullYear() : null;
  if (it.Status === 'Continuing') return `${it.ProductionYear}–`;
  return end && end !== it.ProductionYear ? `${it.ProductionYear}–${end}` : String(it.ProductionYear);
}
export const progress = (it: Item) => it.UserData?.PlayedPercentage ?? (it.RunTimeTicks && it.UserData?.PlaybackPositionTicks ? (it.UserData.PlaybackPositionTicks / it.RunTimeTicks) * 100 : 0);
export const minutesLeft = (it: Item) => it.RunTimeTicks && it.UserData?.PlaybackPositionTicks ? Math.max(1, Math.round(seconds(it.RunTimeTicks - it.UserData.PlaybackPositionTicks) / 60)) : 0;
/** 4K, Dolby Vision, 5.1 and so on, read from the file itself. */
export function qualityBadges(streams?: MediaStream[]) {
  const out: string[] = [], v = streams?.find(s => s.Type === 'Video'), a = streams?.filter(s => s.Type === 'Audio') ?? [];
  if (v) {
    const w = v.Width ?? 0, h = v.Height ?? 0;
    out.push(w >= 3200 || h >= 1800 ? '4K' : w >= 1800 || h >= 1000 ? 'HD' : w >= 1200 || h >= 700 ? 'HD' : 'SD');
    const r = v.VideoRangeType ?? '';
    if (/DOVI/i.test(r)) out.push('Dolby Vision'); else if (/HDR10Plus/i.test(r)) out.push('HDR10+'); else if (v.VideoRange === 'HDR') out.push('HDR');
  }
  if (a.some(s => /atmos/i.test((s.Profile ?? '') + (s.DisplayTitle ?? '')))) out.push('Dolby Atmos');
  else { const ch = Math.max(0, ...a.map(s => s.Channels ?? 0)); if (ch >= 8) out.push('7.1'); else if (ch >= 6) out.push('5.1'); }
  if (streams?.some(s => s.Type === 'Subtitle')) out.push('CC');
  return out;
}
export const bytes = (n?: number) => !n ? '' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
