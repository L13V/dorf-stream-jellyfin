// The way into the administrator's dashboard. It is a file of its own (src/admin), fetched the first time an administrator opens it.
import { useEffect, useState, type ComponentType } from 'react';
import { asset, Empty, Spinner } from '../components/ui';
import { lend } from '../kit';
import { setClassic } from '../lib/host';
import { useSession } from '../lib/session';
const from = (document.currentScript as HTMLScriptElement | null)?.src, w = window as unknown as { __dorfAdmin?: ComponentType };
let coming: Promise<ComponentType> | null = null;
export function fetchAdmin() {
  return coming ??= new Promise<ComponentType>((ok, no) => { lend(); const s = document.createElement('script'); s.src = from && /dorf\.js/.test(from) ? from.replace('dorf.js', 'admin.js') : asset('admin.js'); s.onload = () => { s.remove(); if (w.__dorfAdmin) ok(w.__dorfAdmin); else { coming = null; no(new Error('empty')); } }; s.onerror = () => { s.remove(); coming = null; no(new Error('not found')); }; document.head.appendChild(s); });
}
export function AdminDoor() {
  const { user } = useSession(), admin = !!user.Policy?.IsAdministrator, [Page, set] = useState<{ is: ComponentType } | null>(w.__dorfAdmin ? { is: w.__dorfAdmin } : null), [bad, setBad] = useState(false), [n, again] = useState(0);
  useEffect(() => { if (!admin || Page) return; let live = true; setBad(false); fetchAdmin().then(is => live && set({ is }), () => live && setBad(true)); return () => { live = false; }; }, [admin, n]); // eslint-disable-line
  if (!admin) return <div className="fill"><Empty title="Only administrators can open this" text="Ask whoever runs this server." /></div>;
  if (bad) return <div className="fill"><Empty title="The dashboard did not load" text="The server may be restarting."><div className="actions"><button className="btn primary" onClick={() => again(n + 1)}>Try again</button><button className="btn soft" onClick={() => setClassic(true)}>Open Jellyfin’s own</button></div></Empty></div>;
  return Page ? <Page.is /> : <div className="fill"><Spinner big /></div>;
}
