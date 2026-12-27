// Restarting and shutting down, and waiting for the server to come back.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spinner, overlay } from '../kit';
import { many, useAsk, useDo, type Session } from './api';
import { useSure } from './parts';
export function usePower() {
  const { c } = useDo(), { ask, box } = useSure(), [wait, set] = useState<'restart' | 'off' | null>(null), watching = useAsk<Session[]>('/Sessions', undefined, { activeWithinSeconds: 960 }).data?.filter(s => s.NowPlayingItem) ?? [], warn = watching.length ? <p>{many(watching.length, 'person is', 'people are')} watching right now, and {watching.length === 1 ? 'their film stops' : 'their films stop'}.</p> : null;
  return { restart: () => ask({ title: 'Restart the server?', text: <>{warn}<p>It is away for about a minute. Everyone stays signed in.</p></>, yes: 'Restart', go: async () => { await c.post('/System/Restart'); set('restart'); } }), off: () => ask({ title: 'Shut the server down?', text: <>{warn}<p>You cannot start it again from here. Someone has to do that on the machine itself.</p></>, yes: 'Shut down', bad: true, go: async () => { await c.post('/System/Shutdown'); set('off'); } }), box: <>{box}{wait && <Waiting off={wait === 'off'} />}</> };
}
function Waiting({ off }: { off: boolean }) {
  const { c } = useDo(), [s, set] = useState(0), [gone, setGone] = useState(false);
  useEffect(() => { const t0 = Date.now(); let away = false, live = true; const look = async () => { if (!live) return; set(Math.round((Date.now() - t0) / 1000)); const ok = await fetch(c.url('/System/Info/Public'), { signal: AbortSignal.timeout(2500), cache: 'no-store' }).then(r => r.ok && r.json()).then(x => !!x?.StartupWizardCompleted, () => false); if (!ok) { away = true; setGone(true); } else if (!off && (away || Date.now() - t0 > 45_000)) { location.reload(); return; } setTimeout(look, 1200); }; const t = setTimeout(look, 800); return () => { live = false; clearTimeout(t); }; }, []); // eslint-disable-line
  return createPortal(<div className="veil ad-away" role="alert"><div>{off && gone ? <><h2>The server is off</h2><p>Start it on the machine itself. This page then works again.</p></> : <><Spinner big /><h2>{off ? 'Shutting down' : gone ? 'Starting again' : 'Stopping'}</h2><p>{off ? 'One moment.' : s > 90 ? 'This takes longer than usual. If it does not come back, look at the machine itself.' : 'This page comes back by itself.'}</p></>}</div></div>, overlay());
}
