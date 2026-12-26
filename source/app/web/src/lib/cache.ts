// Keeps the last home page on this device, so opening the app shows it at once and refreshes it quietly.
import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query';
import type { User } from '@dorf/core';
import { deviceStore } from './host';
declare const __BUILD__: string; // a page saved by another version may not fit this one, so it is not used
const KEEP = new Set(['companion', 'seerr', 'featured', 'continue', 'home', 'views', 'genres', 'top', 'explore', 'upnext', 'row', 'best-unseen']), name = (user: string) => `dorf.cache.${user}`;
export function restore(qc: QueryClient, user: string) { try { const box = JSON.parse(deviceStore.get(name(user)) || 'null'); if (box?.build === __BUILD__ && Date.now() - box.at < 3 * 864e5) { hydrate(qc, box.state); qc.invalidateQueries({ refetchType: 'none' }); } } catch { deviceStore.remove(name(user)); } }
export function keep(qc: QueryClient, user: string) { const save = () => { try { const state = dehydrate(qc, { shouldDehydrateQuery: q => q.state.status === 'success' && KEEP.has(String(q.queryKey[0])) }), text = JSON.stringify({ build: __BUILD__, at: Date.now(), state }); if (text.length < 1_800_000) deviceStore.set(name(user), text); } catch { /* no room: it simply loads normally next time */ } }; const t = setInterval(save, 20_000), first = setTimeout(save, 5000); addEventListener('pagehide', save); return () => { clearInterval(t); clearTimeout(first); removeEventListener('pagehide', save); }; }
export function forget() { try { Object.keys(localStorage).filter(k => k.startsWith('dorf.cache.')).forEach(k => localStorage.removeItem(k)); } catch { /* nothing saved */ } }
export const cachedUser = (id: string): User | null => { try { return JSON.parse(deviceStore.get(`dorf.user.${id}`) || 'null'); } catch { return null; } };
/** Whether Jellyfin itself keeps this account's password. Undefined while that is not known yet. */
export const ownPassword = (u: User | null) => { const p = u?.Policy?.AuthenticationProviderId; return p === undefined ? undefined : !p || /\.DefaultAuthenticationProvider$/.test(p); };
export const keepUser = (u: User) => deviceStore.set(`dorf.user.${u.Id}`, JSON.stringify({ Id: u.Id, Name: u.Name, PrimaryImageTag: u.PrimaryImageTag, Policy: { IsAdministrator: u.Policy?.IsAdministrator, AuthenticationProviderId: u.Policy?.AuthenticationProviderId }, Configuration: u.Configuration }));
