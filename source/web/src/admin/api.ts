// What the dashboard asks Jellyfin. Everything here needs an administrator.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Item, User } from '@dorf/core';
import { useClient, toast } from '../kit';

export interface Info { ServerName: string; Version: string; HasPendingRestart: boolean; IsShuttingDown: boolean; OperatingSystem?: string; SystemArchitecture?: string; ProgramDataPath: string; WebPath: string; CachePath: string; LogPath: string; InternalMetadataPath: string; TranscodingTempPath: string; LocalAddress?: string }
export interface Folder { Path: string; FreeSpace: number; UsedSpace: number; StorageType?: string; DeviceId?: string }
export interface Storage { ProgramDataFolder: Folder; ImageCacheFolder: Folder; CacheFolder: Folder; LogFolder: Folder; InternalMetadataFolder: Folder; TranscodingTempFolder: Folder; Libraries: { Id: string; Name: string; Folders: Folder[] }[] }
export interface Transcode { AudioCodec?: string; VideoCodec?: string; Container?: string; IsVideoDirect?: boolean; IsAudioDirect?: boolean; Bitrate?: number; Framerate?: number; CompletionPercentage?: number; Width?: number; Height?: number; HardwareAccelerationType?: string; TranscodeReasons?: string[] }
export interface Session { Id: string; UserId: string; UserName?: string; UserPrimaryImageTag?: string; Client: string; DeviceName: string; DeviceId: string; ApplicationVersion?: string; RemoteEndPoint?: string; LastActivityDate: string; NowPlayingItem?: Item; NowViewingItem?: Item; TranscodingInfo?: Transcode; SupportsRemoteControl?: boolean; SupportedCommands?: string[]; PlayState?: { PositionTicks?: number; IsPaused?: boolean; PlayMethod?: string } }
export interface Entry { Id: number; Name: string; Overview?: string; ShortOverview?: string; Type: string; ItemId?: string; Date: string; UserId?: string; Severity: string }
export interface Trigger { Type: 'DailyTrigger' | 'WeeklyTrigger' | 'IntervalTrigger' | 'StartupTrigger'; TimeOfDayTicks?: number; IntervalTicks?: number; DayOfWeek?: string; MaxRuntimeTicks?: number }
export interface Task { Id: string; Key: string; Name: string; Description: string; Category: string; State: 'Idle' | 'Cancelling' | 'Running'; CurrentProgressPercentage?: number; IsHidden: boolean; Triggers: Trigger[]; LastExecutionResult?: { StartTimeUtc: string; EndTimeUtc: string; Status: 'Completed' | 'Failed' | 'Cancelled' | 'Aborted'; ErrorMessage?: string; LongErrorMessage?: string } }
export interface PluginInfo { Id: string; Name: string; Version: string; Description: string; CanUninstall: boolean; HasImage: boolean; Status: string }
export interface Pack { guid: string; name: string; overview?: string; description?: string; owner?: string; category?: string; imageUrl?: string; versions: { version: string; changelog?: string; targetAbi?: string; timestamp?: string; repositoryName?: string; repositoryUrl?: string }[] }
export interface Repo { Name: string; Url: string; Enabled: boolean }
export interface Device { Id: string; Name?: string; CustomName?: string; LastUserName?: string; LastUserId?: string; AppName?: string; AppVersion?: string; DateLastActivity?: string }
export interface Key { AccessToken: string; AppName: string; DateCreated: string }
export interface LogFile { Name: string; Size: number; DateModified: string; DateCreated: string }
export interface Backup { Path: string; DateCreated: string; ServerVersion?: string; Options?: { Metadata?: boolean; Trickplay?: boolean; Subtitles?: boolean; Database?: boolean } }
export interface Lib { Name: string; ItemId: string; Locations: string[]; CollectionType?: string; PrimaryImageItemId?: string; RefreshProgress?: number; RefreshStatus?: string; LibraryOptions: Record<string, any> }
export interface Account extends User { LastLoginDate?: string; LastActivityDate?: string; Policy: NonNullable<User['Policy']> & Record<string, any> }
export interface Machine { started: string; cores: number; memory: number; jellyfin: number; system: string; every: number; points: { at: number; cpu: number; memory: number; down: number; up: number }[] }
export interface Pile { name: string; count: number; size: number; ticks: number } export interface Some { count: number; some: { id: string; name: string; year?: number; size: number; path?: string }[] }
export interface ReportSaid { busy: boolean; done: number; all: number; at?: string; report?: { titles: number; size: number; ticks: number; libraries: Pile[]; sharpness: Pile[]; codecs: Pile[]; wrappings: Pile[]; colour: Pile[]; largest: Some['some']; noPicture: Some; noPlot: Some; unknown: Some; twice: Some } }

/** One question to the server. `every` asks again while the page is open and in view. */
export function useAsk<T>(path: string | null, every?: number | ((d?: T) => number | false), params?: Record<string, string | number | boolean | undefined>) {
  const c = useClient(); return useQuery<T>({ queryKey: ['admin', path, params ?? null], enabled: !!path, queryFn: ({ signal }) => c.get<T>(path!, params, signal), staleTime: every ? 0 : 5000, refetchOnMount: 'always', refetchInterval: typeof every === 'function' ? q => every(q.state.data) : every ?? false, retry: 1 });
}
export const useInfo = () => useAsk<Info>('/System/Info', 20_000).data;
/** Does something on the server, says how it went, and asks again for what changed. */
export function useDo() {
  const c = useClient(), qc = useQueryClient(), again = (...paths: string[]) => Promise.all(paths.map(p => qc.invalidateQueries({ queryKey: ['admin', p] })));
  return { c, again, go: async (what: () => Promise<unknown>, said: string, ...paths: string[]) => { try { await what(); if (said) toast(said); await again(...paths); return true; } catch (e) { toast(why(e)); await again(...paths); return false; } } };
}
export function why(e: unknown) { const x = e as { status?: number; message?: string }, m = x?.message ?? ''; return x?.status === 401 || x?.status === 403 ? 'The server did not allow that.' : x?.status === undefined ? 'The server cannot be reached.' : x.status < 500 && m && m.length < 140 && !/^[<{]/.test(m) ? m.replace(/^"|"$/g, '') : 'That did not work. The log says more.'; }

// ---------- words ----------
export const size = (n?: number) => { if (!n || n < 0) return '0 MB'; const u = ['KB', 'MB', 'GB', 'TB', 'PB']; let i = -1, x = n; do { x /= 1000; i++; } while (x >= 1000 && i < 4); return `${x >= 100 || i < 2 ? Math.round(x) : x.toFixed(1)} ${u[i]}`; };
export const speed = (bits?: number) => !bits ? '0' : bits >= 1e6 ? `${(bits / 1e6).toFixed(bits >= 1e7 ? 0 : 1)} Mbps` : `${Math.round(bits / 1e3)} Kbps`;
export const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : more}`;
export const lasted = (ms: number) => { const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${many(d, 'day')}${h % 24 ? ` ${many(h % 24, 'hour')}` : ''}` : h ? `${many(h, 'hour')}${m % 60 ? ` ${m % 60} min` : ''}` : m ? `${m} min` : s ? `${s} s` : 'under a second'; };
export const real = (d?: string) => !!d && !d.startsWith('0001');
export function ago(d?: string) { if (!real(d)) return 'never'; const s = (Date.now() - +new Date(d!)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${many(Math.floor(s / 3600), 'hour')} ago`; if (s < 86400 * 14) return `${many(Math.floor(s / 86400), 'day')} ago`; return new Date(d!).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
export const when = (d: string | number) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const time = (d: string | number) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
export const same = (a?: string, b?: string) => !!a && !!b && a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase();
