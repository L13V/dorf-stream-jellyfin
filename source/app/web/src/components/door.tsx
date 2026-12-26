import { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, LogIn, Smartphone, X } from 'lucide-react';
import { doorInfo, endQuick, faceOf, quickConnect, signIn, jellyfinDoor, type DoorInfo } from '../lib/door';
import { deviceStore } from '../lib/host';
import { isTv, land } from '../lib/remote';
import { Spinner, asset, cx } from './ui';

const SAYS = { wrong: 'That name and password do not match.', blocked: 'This account is switched off, or not allowed to sign in from here.', server: 'The server did not answer. Try again in a moment.', jellyfin: 'This page could not reach the sign-in. Use Jellyfin\'s own page below.' };
/** The way in. Artwork from the library behind it, one panel with every way this server lets people sign in. */
export function Door({ gone }: { gone: boolean }) {
  const [info, setInfo] = useState<DoorInfo | null>(null), [n, setN] = useState(0), [name, setName] = useState(() => deviceStore.get('dorf.name') ?? ''), [pw, setPw] = useState(''), [stay, setStay] = useState(true), [busy, setBusy] = useState(''), [error, setError] = useState(''), [code, setCode] = useState<string | null>(null), pwBox = useRef<HTMLInputElement>(null), nameBox = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { let live = true; doorInfo().then(i => live && setInfo(i)); return () => { live = false; }; }, []);
  useEffect(() => { if (!info || info.art.length < 2) return; const next = new Image(); next.src = info.art[(n + 1) % info.art.length]; const t = setTimeout(() => setN(x => x + 1), 9000); return () => clearTimeout(t); }, [info, n]);
  useEffect(() => { if (!info) return; setTimeout(() => { if (isTv()) land(box.current?.querySelector<HTMLElement>('.btn, input')); else if (!info.sso.length && matchMedia('(pointer: fine)').matches) (name ? pwBox : nameBox).current?.focus({ preventScroll: true }); }, 60); }, [info]); // eslint-disable-line
  const enter = async (who = name.trim(), secret = pw) => { if (!who || busy) return; setBusy('password'); setError(''); const r = await signIn(who, secret, stay); if (r === 'in') { deviceStore.set('dorf.name', who); return; } setBusy(''); setError(SAYS[r]); if (r === 'wrong') { setPw(''); pwBox.current?.focus(); } };
  const quick = async () => { setBusy('quick'); setError(''); const c = await quickConnect(); setBusy(''); if (c) setCode(c); else setError('Quick Connect did not start. Try another way to sign in.'); };
  const art = info?.art ?? [], at = art.length ? n % art.length : 0;
  return <div className={cx('door', gone && 'gone')} ref={box}><div className="door-art" aria-hidden="true">{art.map((u, i) => (i === at || i === (at + art.length - 1) % art.length) && <img key={u} src={u} alt="" className={cx(i === at && 'on')} onError={e => { e.currentTarget.style.display = 'none'; }} />)}</div><div className="door-shade" />
    <main className="door-panel"><img className="door-name" src={asset('wordmark.png')} alt="Dorf-Stream" />
      {code ? <div className="door-code"><h1>Enter this code</h1><b aria-label={code.split('').join(' ')}>{code}</b><p>On a phone or computer where you are already signed in, open your profile, choose Quick Connect and type it in. This page continues by itself.</p><button className="btn soft" onClick={() => { endQuick(); setCode(null); }}><X size={20} />Cancel</button></div>
        : <><h1>Sign in</h1>
          {info?.sso.map(s => <a key={s.url} className={cx('btn primary door-sso', busy === s.url && 'busy')} href={s.url} onClick={() => setBusy(s.url)}>{busy === s.url ? <Spinner /> : <LogIn size={21} />}{s.label}</a>)}
          {!!info?.sso.length && <div className="door-or"><span>or with a password</span></div>}
          {!!info?.people.length && <div className="door-people">{info.people.slice(0, 12).map(u => { const f = faceOf(u); return <button key={u.Id} aria-pressed={name === u.Name} onClick={() => { setName(u.Name); setError(''); if (u.HasPassword === false) enter(u.Name, ''); else setTimeout(() => pwBox.current?.focus(), 0); }}><span>{f ? <img src={f} alt="" /> : u.Name[0]}</span>{u.Name}</button>; })}</div>}
          <form onSubmit={e => { e.preventDefault(); enter(); }}><label>Name<input ref={nameBox} name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={name} onChange={e => setName(e.target.value)} /></label><label>Password<input ref={pwBox} name="password" type="password" autoComplete="current-password" enterKeyHint="go" value={pw} onChange={e => setPw(e.target.value)} /></label>
            {error && <p className="door-error" role="alert">{error}</p>}
            <label className="door-stay"><input type="checkbox" checked={stay} onChange={e => setStay(e.target.checked)} />Stay signed in on this device</label>
            <button className={cx('btn door-go', info?.sso.length ? 'soft' : 'primary')} type="submit" disabled={!name.trim() || !!busy}>{busy === 'password' ? <Spinner /> : <ArrowRight size={21} />}Sign in</button></form>
          <div className="door-more">{info?.quick && <button disabled={!!busy} onClick={quick}><Smartphone size={18} />Use Quick Connect</button>}<button onClick={() => { location.hash = '#/forgotpassword'; }}><KeyRound size={18} />Forgot password</button></div>
          {(info?.note || !!info?.links.length) && <p className="door-note">{info.note} {info.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}</p>}</>}
      <button className="door-own" onClick={jellyfinDoor}>Use Jellyfin's own sign-in page</button></main></div>;
}
