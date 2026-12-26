// Settings. Jellyfin's own settings pages do the work out of sight: we read their fields, show them our way, and press their Save button.
// So every option Jellyfin has is here, including ones added later, and each is stored exactly where Jellyfin and its player look for it.
import { syncHost } from './host';
import { onRefused } from './wire';

export type Kind = 'switch' | 'choice' | 'number' | 'color' | 'text' | 'area' | 'order';
export interface Option { value: string; label: string }
export interface Field { key: string; kind: Kind; label: string; help: string; value: string; options?: Option[]; min?: number; max?: number; step?: number; group: string }
export type FormName = 'playback' | 'subtitles' | 'display' | 'home' | 'controls';

// What proves that a page is there, and that it has been filled in.
const MARK: Record<FormName, string> = { playback: '#selectAudioLanguage', subtitles: '#selectSubtitleLanguage', home: '#selectHomeSection1', controls: '.chkEnableGamepad', display: 'input[name=enableBlurHash]' };
const FULL: Record<FormName, (f: HTMLElement) => boolean> = { playback: f => !!f.querySelector<HTMLSelectElement>('#selectAudioLanguage')?.options.length, subtitles: f => !!f.querySelector<HTMLSelectElement>('#selectSubtitleLanguage')?.options.length, home: f => !!f.querySelector('.perLibrarySettings > *, .viewItem'), controls: () => true, display: () => true };
const formOf = (n: FormName) => [...document.querySelectorAll<HTMLElement>(MARK[n])].filter(e => !e.closest('.page.hide')).pop()?.closest('form') ?? null;
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const byIds = (ids: string | null | undefined) => (ids ?? '').split(' ').filter(Boolean).map(i => { const e = document.getElementById(i); return [...(e?.querySelectorAll('span') ?? [])].map(text).join(' ') || text(e); }).filter(Boolean).join(' ');
/** Jellyfin hides what does not apply to this browser. Its whole page is out of sight here, so the look of each step up to the form is asked instead. */
function off(e: Element, form: Element) { for (let x: Element | null = e; x && x !== form; x = x.parentElement) if (x.classList.contains('hide') || getComputedStyle(x).display === 'none') return true; return false; }
const nameOf = (e: HTMLElement) => { const c = [...e.classList].find(c => /^(chk|select[A-Z]|slider|txt|input)/.test(c)), n = e.getAttribute('name') || (/^embyselect/.test(e.id) ? '' : e.id) || c || ''; return n + (e.dataset.folderid ? ':' + e.dataset.folderid : ''); };
const muiOptions = new Map<string, Option[]>();

function read(n: FormName): Field[] | null {
  const form = formOf(n); if (!form || !FULL[n](form)) return null; const out: Field[] = []; let group = '';
  for (const e of form.querySelectorAll<HTMLElement>('h2, h3, select, input, textarea, [role=combobox], .viewItem')) {
    if (/^H[23]$/.test(e.tagName)) { if (!off(e, form)) group = text(e); continue; }
    if (e.getAttribute('aria-hidden') === 'true' || (e as HTMLInputElement).readOnly) continue;
    if (e.matches('.viewItem')) { out.push({ key: 'order:' + e.dataset.viewid, kind: 'order', label: text(e.querySelector('.listItemBody')), help: '', value: '', group }); continue; }
    const box = e.closest('.selectContainer, .checkboxContainer, .inputContainer, .sliderContainer, .sliderContainer-settings, .MuiFormControl-root') ?? e.parentElement!; if (off(e.matches('input[type=checkbox]') ? e.parentElement! : e, form)) continue;
    const help = byIds(box.getAttribute('aria-describedby') || box.querySelector('[aria-describedby]')?.getAttribute('aria-describedby') || e.getAttribute('aria-describedby')) || text(box.querySelector('.fieldDescription, .MuiFormHelperText-root')) || (box.nextElementSibling?.matches('.fieldDescription') ? text(box.nextElementSibling) : '');
    const label = (l => l.replace(/[:*]\s*$/, ''))((e.matches('input[type=checkbox]') ? text(e.parentElement!.querySelector('.checkboxLabel') ?? e.closest('label')) : '') || e.getAttribute('label') || text((e as HTMLInputElement).labels?.[0]) || text(box.querySelector('label')) || e.getAttribute('aria-label') || '');
    const base = { key: nameOf(e), label, help: help === label ? '' : help, group };
    if (e instanceof HTMLSelectElement) out.push({ ...base, kind: 'choice', value: e.value, options: [...e.options].map(o => ({ value: o.value, label: text(o) })) });
    else if (e.getAttribute('role') === 'combobox') { const i = e.parentElement!.querySelector<HTMLInputElement>('input[name]')!; out.push({ ...base, key: i.name, kind: 'choice', value: i.value, options: muiOptions.get(i.name) ?? [{ value: i.value, label: text(e) }] }); }
    else if (e instanceof HTMLTextAreaElement) out.push({ ...base, kind: 'area', value: e.value });
    else if (e instanceof HTMLInputElement) { const num = (v: string) => (v === '' ? undefined : +v); if (e.type === 'checkbox') out.push({ ...base, kind: 'switch', value: e.checked ? 'on' : '' }); else if (e.type === 'range' || e.type === 'number') out.push({ ...base, kind: 'number', value: e.value, min: num(e.min), max: num(e.max), step: num(e.step) }); else if (e.type === 'color') out.push({ ...base, kind: 'color', value: e.value }); else if (e.type === 'text') out.push({ ...base, kind: 'text', value: e.value }); }
  }
  return out;
}

const until = async <T,>(f: () => T | null | undefined | false, ms: number) => { for (let t = 0; t < ms; t += 20) { const r = f(); if (r) return r; await new Promise(r => setTimeout(r, 20)); } return null; };
/** The Display page has lists that only exist while they are open. They are opened out of sight, one at a time. */
let turn: Promise<unknown> = Promise.resolve();
function openList<T>(n: FormName, name: string, f: (list: HTMLElement) => T): Promise<T | null> {
  const run = async () => {
    const box = formOf(n)?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.parentElement?.querySelector<HTMLElement>('[role=combobox]'); if (!box) return null; const root = document.getElementById('dorf-root')?.shadowRoot, had = root?.activeElement as HTMLElement | null;
    box.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); const list = await until(() => document.querySelector<HTMLElement>('.MuiPopover-root [role=listbox], .MuiMenu-root [role=listbox]'), 1200); if (!list) return null;
    const r = f(list); if (list.isConnected) list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until(() => !document.querySelector('.MuiPopover-root [role=listbox], .MuiMenu-root [role=listbox]'), 900); if (had?.isConnected && root?.activeElement !== had) had.focus({ preventScroll: true }); return r;
  };
  const p = turn.then(run, run); turn = p; return p;
}

export interface Mirror { stop(): void; set(key: string, value: string): void; move(key: string, up: boolean): void; flush(): void }
/** Keeps our page in step with Jellyfin's. `show` is called whenever something differs; `saved` with the outcome of every save. */
export function mirror(n: FormName, userId: string, show: (f: Field[] | null, failed?: boolean) => void, saved: (ok: boolean) => void): Mirror {
  let last = '', live = true, since = performance.now(), nudged = 0, asked = false, timer = 0, busy = false, dirty = false;
  // Jellyfin's Display page stays empty unless the address says whose it is.
  if (n === 'display' && !/userId=/.test(location.hash)) history.replaceState(history.state, '', `#/mypreferencesdisplay?userId=${userId}`);
  syncHost();
  const look = () => {
    if (!live) return; const f = read(n), s = JSON.stringify(f);
    if (!f) { const age = performance.now() - since; if (age > 2500 * (nudged + 1) && nudged < 4) { nudged++; syncHost(); } if (age > 16_000) show(null, true); return; }
    if (n === 'display' && !asked) { asked = true; for (const x of f.filter(x => x.kind === 'choice' && !muiOptions.has(x.key))) openList(n, x.key, l => { const o = [...l.querySelectorAll<HTMLElement>('[role=option]')].map(e => ({ value: e.dataset.value ?? '', label: text(e) })); if (o.length) muiOptions.set(x.key, o); }).then(look); }
    if (s !== last) { last = s; show(f); }
  };
  const poll = setInterval(look, 200); look();
  const save = () => {
    clearTimeout(timer); timer = 0; if (busy) { dirty = true; return; } const form = formOf(n), b = form?.querySelector<HTMLElement>('.btnSave, button[type=submit]'); if (!b) return saved(false); busy = true;
    // Jellyfin says "Settings saved" in a note of its own, except after a new theme. A refusal is seen on the way to the server.
    const end = (ok: boolean) => { clearTimeout(t); onRefused(null); o.disconnect(); busy = false; if (dirty) { dirty = false; save(); } else saved(ok); }, o = new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(e => e instanceof HTMLElement && (e.matches('.toast') || e.querySelector('.toast'))))) end(true); }), t = setTimeout(() => end(n === 'display' && formOf(n) === form), n === 'display' ? 1600 : 9000); onRefused(() => end(false)); o.observe(document.body, { childList: true, subtree: true }); b.click();
  };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(save, 420); };
  const put = (e: HTMLInputElement | HTMLTextAreaElement, v: string) => { Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  return {
    stop() { if (timer) save(); live = false; clearInterval(poll); }, flush() { if (timer) save(); },
    set(key, value) {
      const form = formOf(n); if (!form) return saved(false); const e = [...form.querySelectorAll<HTMLElement>('select, input, textarea')].find(x => x.getAttribute('aria-hidden') !== 'true' && nameOf(x) === key);
      if (!e) { openList(n, key, l => { [...l.querySelectorAll<HTMLElement>('[role=option]')].find(o => o.dataset.value === value)?.click(); }).then(() => { look(); later(); }); return; }
      if (e instanceof HTMLSelectElement) { e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })); } else if (e instanceof HTMLInputElement && e.type === 'checkbox') { if (e.checked !== (value === 'on')) e.click(); } else put(e as HTMLInputElement, value);
      look(); later();
    },
    move(key, up) { const row = formOf(n)?.querySelector<HTMLElement>(`.viewItem[data-viewid="${key.slice(6)}"]`); row?.querySelector<HTMLElement>(up ? '.btnViewItemUp' : '.btnViewItemDown')?.click(); look(); later(); },
  };
}

/** How high subtitles sit, as chosen in the settings, in percent from the top. Jellyfin counts lines from the bottom (-1) or the top (0). */
export function subtitleLine(userId: string): number { try { const p = Number((JSON.parse(localStorage.getItem(`${userId}-localplayersubtitleappearance3`) || '{}') as { verticalPosition?: string }).verticalPosition ?? -3); return Number.isFinite(p) ? Math.max(8, Math.min(98, p < 0 ? 100 + p * 8 / 3 : 8 + p * 8 / 3)) : 92; } catch { return 92; } }
