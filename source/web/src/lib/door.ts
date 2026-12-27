// Signing in. Jellyfin's own sign-in page does the work out of sight, so passwords, LDAP and Quick Connect behave exactly as they always did.
import { onAuth } from './wire';
import { deviceStore, isClassic } from './host';

export interface SsoButton { label: string; url: string }
export interface DoorInfo { sso: SsoButton[]; note: string; links: SsoButton[]; quick: boolean; people: { Id: string; Name: string; PrimaryImageTag?: string; HasPassword?: boolean }[]; art: string[] }
const base = () => location.origin + location.pathname.replace(/\/web\/.*$/, '');
const json = async <T,>(p: string, none: T): Promise<T> => { try { const r = await fetch(base() + p); return r.ok ? await r.json() as T : none; } catch { return none; } };
/** The admin's sign-in text often holds the buttons of a sign-in service. Those become real buttons; the rest is shown as plain text. */
export function readNote(html: string): Pick<DoorInfo, 'sso' | 'note' | 'links'> {
  const d = new DOMParser().parseFromString(html.replace(/!?\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>'), 'text/html'), sso: SsoButton[] = [], links: SsoButton[] = []; d.querySelectorAll('script,style,iframe,object').forEach(x => x.remove());
  for (const e of d.querySelectorAll<HTMLElement>('form, a[href]')) { const raw = e.getAttribute(e.tagName === 'FORM' ? 'action' : 'href') ?? ''; let u: URL; try { u = new URL(raw, location.href); } catch { continue; } if (!/^https?:$/.test(u.protocol)) continue; const label = (e.querySelector('button, input[type=submit]')?.textContent || e.textContent || (e.querySelector('input[type=submit]') as HTMLInputElement | null)?.value || '').replace(/\s+/g, ' ').trim(); (/\/sso\//i.test(u.pathname) ? sso : links).push({ label: label || (/\/sso\//i.test(u.pathname) ? 'Sign in with your account' : u.hostname), url: u.href }); e.remove(); }
  return { sso, links, note: (d.body.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 400) };
}
export async function doorInfo(): Promise<DoorInfo> {
  const [brand, people, quick, art] = await Promise.all([json<{ LoginDisclaimer?: string }>('/Branding/Configuration', {}), json<DoorInfo['people']>('/Users/Public', []), json('/QuickConnect/Enabled', false), json<{ id: string; tag: string }[]>('/DorfStream/Door', [])]);
  return { ...readNote(brand.LoginDisclaimer ?? ''), quick: quick === true, people, art: art.map(a => `${base()}/Items/${a.id}/Images/Backdrop/0?tag=${a.tag}&maxWidth=${innerWidth > 1000 ? 1920 : 1080}&quality=88&format=Webp`) };
}
export const faceOf = (u: DoorInfo['people'][number]) => (u.PrimaryImageTag ? `${base()}/UserImage?userId=${u.Id}&tag=${u.PrimaryImageTag}&quality=88` : null);

/** The page somebody opened before signing in. Jellyfin notes it too, but a moment too late for quick fingers. */
let wish = '', used = false;
export const signedIn = () => { used = true; };
export function goWished() { const to = wish; wish = ''; if (!to) return; let n = 0; const t = setInterval(() => { if (/^#\/home\/?$/.test(location.hash)) location.hash = to; if (location.hash === to || ++n > 15) clearInterval(t); }, 100); }
const OWN = 'dorf.door';
/** Whether our sign-in page should stand here: nobody is signed in, and this is where Jellyfin would ask. */
export function atDoor(): boolean {
  try { if (isClassic() || sessionStorage.getItem(OWN) === 'jellyfin') return false; } catch { /* carry on */ } const h = location.hash; if (!used && /^#\/(details|search|movies|tv)\b|^#\/home\?ds=/.test(h)) wish = h; if (/^#\/login/.test(h)) return true;
  if (!/^(#\/?|)$|^#\/(home|details|search|movies|tv)/.test(h)) return false; try { const s = JSON.parse(deviceStore.get('jellyfin_credentials') || '{}').Servers as { AccessToken?: string }[] | undefined; return !s?.some(x => x.AccessToken) && (s?.length ?? 0) < 2; } catch { return false; }
}
export const jellyfinDoor = () => { try { sessionStorage.setItem(OWN, 'jellyfin'); } catch { /* only for this moment then */ } dispatchEvent(new Event('dorf:address')); };

const until = async <T,>(f: () => T | null | undefined | false, ms: number) => { for (let t = 0; t < ms; t += 40) { const r = f(); if (r) return r; await new Promise(r => setTimeout(r, 40)); } return null; };
const page = () => document.querySelector<HTMLElement>('#loginPage');
const type = (i: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
export type Outcome = 'in' | 'wrong' | 'blocked' | 'server' | 'jellyfin';
export async function signIn(name: string, password: string, stay: boolean): Promise<Outcome> {
  const form = await until(() => page()?.querySelector<HTMLFormElement>('.manualLoginForm'), 15_000), user = form?.querySelector<HTMLInputElement>('#txtManualName'), pw = form?.querySelector<HTMLInputElement>('#txtManualPassword'); if (!form || !user || !pw) return 'jellyfin';
  type(user, name); type(pw, password); const box = form.querySelector<HTMLInputElement>('.chkRememberLogin'); if (box && box.checked !== stay) box.click();
  return new Promise(done => { let sent = false; const end = (o: Outcome) => { clearTimeout(t); onAuth(null); done(o); }, t = setTimeout(() => end(sent ? 'server' : 'jellyfin'), 30_000), quiet = setTimeout(() => { if (!sent) end('jellyfin'); }, 6000);
    onAuth(a => { if (a.what !== 'password') return; if (a.stage === 'sent') { sent = true; clearTimeout(quiet); } else end(a.stage === 'ok' ? 'in' : a.status === 401 ? 'wrong' : a.status === 403 ? 'blocked' : 'server'); });
    const b = form.querySelector<HTMLButtonElement>('button[type=submit]'); if (form.requestSubmit) form.requestSubmit(b ?? undefined); else b?.click(); });
}
/** Starts Quick Connect and reports the code, or null when it could not start. */
export async function quickConnect(): Promise<string | null> {
  const b = await until(() => page()?.querySelector<HTMLElement>('.btnQuick:not(.hide)'), 15_000); if (!b) return null;
  return new Promise(done => { const t = setTimeout(() => { onAuth(null); done(null); }, 9000); onAuth(a => { if (a.what === 'quick' && a.stage !== 'sent') { clearTimeout(t); onAuth(null); done(a.body?.Code ?? null); } }); b.click(); });
}
export const endQuick = () => document.querySelectorAll<HTMLElement>('.dialogContainer .dialog button').forEach(b => b.click());
