import { useSyncExternalStore } from 'react';
import { deviceStore } from './host';
// Choices that belong to this device rather than to the account.
export interface Prefs { previews: boolean; previewSound: boolean; tv: boolean; /** seconds */ ahead: number; back: number; nextCard: boolean }
const DEFAULTS: Prefs = { previews: true, previewSound: false, ahead: 10, back: 10, nextCard: true, tv: /Web0S|webOS|Tizen|SMART-TV|SmartTV/i.test(navigator.userAgent) };
const KEY = 'dorf.prefs'; let value: Prefs = { ...DEFAULTS, ...JSON.parse(deviceStore.get(KEY) || '{}') }; const subs = new Set<() => void>();
export const getPrefs = () => value;
export function setPrefs(p: Partial<Prefs>) { value = { ...value, ...p }; deviceStore.set(KEY, JSON.stringify(value)); subs.forEach(f => f()); }
export const onPrefs = (f: () => void) => { subs.add(f); };
export const usePrefs = () => useSyncExternalStore(f => (subs.add(f), () => { subs.delete(f); }), getPrefs);
