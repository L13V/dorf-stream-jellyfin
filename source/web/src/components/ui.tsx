import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, X } from 'lucide-react';
import { eventTarget, focused, overlay } from '../lib/shadow';

export const asset = (n: string) => new URL(import.meta.env.BASE_URL + n, location.origin).href;
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

/** Image that fades in when ready and disappears if it is missing. */
export function Img({ src, className, alt = '', eager, onFail, onReady, style }: { src: string | null; className?: string; alt?: string; eager?: boolean; onFail?: () => void; onReady?: () => void; style?: React.CSSProperties }) {
  const [state, set] = useState<'wait' | 'ok' | 'bad'>('wait'), [tries, setTries] = useState(0), ref = useRef<HTMLImageElement>(null), again = useRef(0);
  useEffect(() => () => clearTimeout(again.current), []);
  useEffect(() => { setTries(0); set(ref.current?.complete && ref.current.naturalWidth ? 'ok' : 'wait'); }, [src]);
  if (!src || state === 'bad') return null;
  return <img ref={ref} src={tries ? `${src}${src.includes('?') ? '&' : '?'}retry=${tries}` : src} alt={alt} style={style} className={cx('img', state === 'ok' && 'on', className)} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} onLoad={() => { set('ok'); onReady?.(); }} onError={() => { if (tries < 2) again.current = window.setTimeout(() => setTries(tries + 1), 700 * (tries + 1)); else { set('bad'); onFail?.(); } }} />;
}
export const Spinner = ({ big }: { big?: boolean }) => <span className={cx('spinner', big && 'big')} role="status" aria-label="Loading" />;

export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(eventTarget(e))) close(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [open, close, ref]);
}
export interface Choice<T extends string | number> { value: T; label: string; note?: string }
export function Select<T extends string | number>({ value, options, onChange, label, align = 'left', wide }: { value: T; options: Choice<T>[]; onChange(v: T): void; label: string; align?: 'left' | 'right'; wide?: boolean }) {
  const [open, set] = useState(false), [find, setFind] = useState(''), ref = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), long = options.length > 30, shown = long && find ? options.filter(o => o.label.toLowerCase().includes(find.toLowerCase())).sort((a, b) => +b.label.toLowerCase().startsWith(find.toLowerCase()) - +a.label.toLowerCase().startsWith(find.toLowerCase())) : options; useDismiss(open, () => set(false), ref);
  useEffect(() => { setFind(''); if (open) (list.current?.querySelector<HTMLElement>('input') ?? list.current?.querySelector<HTMLElement>('[aria-selected=true]') ?? list.current?.querySelector<HTMLElement>('button'))?.focus(); }, [open]);
  const move = (e: React.KeyboardEvent) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const b = [...list.current!.querySelectorAll('button')]; b[(b.indexOf(focused() as HTMLButtonElement) + d + b.length) % b.length]?.focus(); };
  return <div className={cx('select', wide && 'wide')} ref={ref}>
    <button type="button" className="select-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => set(!open)}><span>{options.find(o => o.value === value)?.label ?? label}</span><ChevronDown size={18} /></button>
    {open && <div className={cx('pop', 'select-list', align)} role="listbox" aria-label={label} ref={list} onKeyDown={move}>{long && <input className="pop-find" placeholder="Type to find" aria-label="Type to find" value={find} onChange={e => setFind(e.target.value)} />}{shown.map((o, i) =>
      <button key={i + ' ' + o.value} type="button" role="option" aria-selected={o.value === value} onClick={() => { onChange(o.value); set(false); }}><span>{o.label}{o.note && <small>{o.note}</small>}</span>{o.value === value && <Check size={16} />}</button>)}</div>}
  </div>;
}
export function Dialog({ children, onClose, label, className }: { children: ReactNode; onClose(): void; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = focused(); ref.current?.focus(); document.documentElement.classList.add('dorf-locked');
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab') { const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,iframe')]; if (!f.length) return; const a = focused(); if (e.shiftKey ? a === f[0] || a === ref.current : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); document.documentElement.classList.remove('dorf-locked'); before?.focus?.(); };
  }, []); // eslint-disable-line
  return createPortal(<div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className={cx('dialog', className)}><button className="round dialog-x" aria-label="Close" onClick={onClose}><X size={20} /></button>{children}</div></div>, overlay());
}
let notes: { id: number; text: string }[] = []; const subs = new Set<() => void>(); let n = 0; const tell = () => subs.forEach(f => f());
export function toast(text: string) { const id = ++n; notes = [...notes.slice(-2), { id, text }]; tell(); setTimeout(() => { notes = notes.filter(x => x.id !== id); tell(); }, 3200); }
export function Toasts() { const list = useSyncExternalStore(f => (subs.add(f), () => { subs.delete(f); }), () => notes); return <div className="toasts" role="status" aria-live="polite">{list.map(t => <div key={t.id} className="toast">{t.text}</div>)}</div>; }
export function Empty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) { return <div className="empty"><h2>{title}</h2>{text && <p>{text}</p>}{children}</div>; }
export function Trailer({ url, title, onClose }: { url: string; title: string; onClose(): void }) {
  const id = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(url)?.[1] ?? (/^[\w-]{11}$/.test(url) ? url : null);
  return <Dialog label={`Trailer: ${title}`} onClose={onClose} className="trailer">{id ? <iframe title={`Trailer: ${title}`} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <Empty title="This trailer cannot be shown here" />}</Dialog>;
}
