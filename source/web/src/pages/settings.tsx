import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Captions, ChevronDown, Gamepad2, House, ImageUp, KeyRound, LayoutTemplate, Minus, MonitorPlay, MonitorSmartphone, Plus, Trash2, UserRound } from 'lucide-react';
import { ApiError, type User } from '@dorf/core';
import { useClient, useSession } from '../lib/session';
import { ownPassword } from '../lib/cache';
import { usePageMood } from '../lib/mood';
import { setClassic } from '../lib/host';
import { setPrefs, usePrefs, type Prefs } from '../lib/prefs';
import { mirror, type Field, type FormName, type Mirror } from '../lib/forms';
import { Avatar } from '../components/nav';
import { Dialog, Empty, Select, cx, toast } from '../components/ui';

// ---------- one line of settings ----------
function Line({ label, help, children, tall }: { label: ReactNode; help?: ReactNode; children: ReactNode; tall?: boolean }) { return <div className={cx('set-line', tall && 'tall')}><div><b>{label}</b>{help && <p>{help}</p>}</div>{children}</div>; }
function Switch({ label, help, on, set }: { label: string; help?: ReactNode; on: boolean; set(on: boolean): void }) { return <button type="button" role="switch" aria-checked={on} className="set-line set-switch" onClick={() => set(!on)}><div><b>{label}</b>{help && <p>{help}</p>}</div><i aria-hidden="true" /></button>; }
function Stepper({ label, value, min = -Infinity, max = Infinity, step = 1, set }: { label: string; value: number; min?: number; max?: number; step?: number; set(v: number): void }) {
  const [typed, setTyped] = useState<string | null>(null), go = (v: number) => set(Math.min(max, Math.max(min, v))), done = () => { if (typed !== null && typed !== '' && Number.isFinite(+typed)) go(+typed); setTyped(null); };
  return <div className="stepper"><button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => go(value - step)}><Minus size={18} /></button><input inputMode="numeric" tabIndex={-1} aria-label={label} value={typed ?? String(value)} onChange={e => setTyped(e.target.value.replace(/[^\d-]/g, ''))} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} /><button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => go(value + step)}><Plus size={18} /></button></div>;
}
const COLOURS = ['#ffffff', '#d3d3d3', '#ffff00', '#00ffff', '#7cfc7c', '#ffb347', '#ff6b6b'];

// ---------- how Jellyfin's fields are arranged and worded ----------
interface Wording { label?: string; help?: string }
interface Plan { note?: string; groups: { title: string; keys: (string | RegExp)[]; folded?: boolean }[]; rest: string; folded?: boolean; words: Record<string, Wording>; own?: Record<string, keyof Prefs> }
const seg = (s: string) => `segmentTypeAction__${s}`;
const PLANS: Record<FormName, Plan> = {
  playback: {
    groups: [
      { title: 'While you watch', keys: ['chkEpisodeAutoPlay', 'chkEnableNextVideoOverlay', 'selectStillWatchingOption', 'selectSkipForwardLength', 'selectSkipBackLength', 'chkEnableCinemaMode'] },
      { title: 'Intros and credits', keys: [seg('Intro'), seg('Recap'), seg('Outro'), seg('Preview'), seg('Commercial')] },
      { title: 'Sound', keys: ['selectAudioLanguage', 'chkPlayDefaultAudioTrack', 'chkRememberAudioSelections', 'chkRememberSubtitleSelections', 'selectAllowedAudioChannels', 'selectAudioNormalization'] },
      { title: 'Picture quality', keys: ['selectVideoInNetworkQuality', 'selectVideoInternetQuality', 'selectMaxVideoWidth', 'chkLimitSupportedVideoResolution', 'selectChromecastVideoQuality', 'selectMusicInternetQuality'] },
    ], rest: 'Advanced', folded: true, own: { selectSkipForwardLength: 'ahead', selectSkipBackLength: 'back', chkEnableNextVideoOverlay: 'nextCard' },
    words: {
      chkEpisodeAutoPlay: { label: 'Play the next episode by itself' }, chkEnableNextVideoOverlay: { label: 'Show what is next during the credits', help: 'A card in the corner with the next episode.' }, selectStillWatchingOption: { label: 'Ask if you are still watching' }, selectSkipForwardLength: { label: 'Skip forward' }, selectSkipBackLength: { label: 'Skip back' }, chkEnableCinemaMode: { label: 'Cinema mode', help: 'Plays trailers or an intro clip before a movie, if the server has them.' },
      [seg('Intro')]: { label: 'Intros' }, [seg('Recap')]: { label: 'Recaps' }, [seg('Outro')]: { label: 'End credits' }, [seg('Preview')]: { label: 'Previews of the next episode' }, [seg('Commercial')]: { label: 'Commercials' },
      selectAudioLanguage: { label: 'Preferred language' }, chkPlayDefaultAudioTrack: { label: 'Use the default audio track, whatever its language', help: 'Off means your preferred language comes first.' }, chkRememberAudioSelections: { label: 'Keep your audio choice for the next episode', help: 'Picks the closest match to what you chose last.' }, chkRememberSubtitleSelections: { label: 'Keep your subtitle choice for the next episode', help: 'Picks the closest match to what you chose last.' }, selectAllowedAudioChannels: { label: 'Most sound channels' }, selectAudioNormalization: { label: 'Even out the volume of music' },
      selectVideoInNetworkQuality: { label: 'Quality at home' }, selectVideoInternetQuality: { label: 'Quality over the internet' }, selectMaxVideoWidth: { label: 'Largest size when converting' }, chkLimitSupportedVideoResolution: { label: 'Never play anything larger than that', help: 'Larger videos are then converted down to it.' }, selectChromecastVideoQuality: { label: 'Quality when casting' },
    },
  },
  subtitles: {
    groups: [{ title: 'Language', keys: ['selectSubtitleLanguage', 'selectSubtitlePlaybackMode'] }, { title: 'How they look', keys: ['selectTextSize', 'selectTextWeight', 'selectFont', 'inputTextColor', 'selectTextColor', 'selectDropShadow', 'sliderVerticalPosition', 'selectSubtitleStyling'] }], rest: 'Advanced', folded: true,
    words: { selectSubtitleLanguage: { label: 'Preferred language' }, selectSubtitlePlaybackMode: { label: 'When to show them' }, selectTextSize: { label: 'Size' }, selectTextWeight: { label: 'Weight' }, inputTextColor: { label: 'Color' }, selectTextColor: { label: 'Color' }, selectDropShadow: { label: 'Edge' }, sliderVerticalPosition: { label: 'Height on the screen', help: 'Below zero counts from the bottom, zero and up from the top.' }, selectSubtitleStyling: { label: 'Styling' } },
  },
  display: { note: 'These belong to Jellyfin’s classic pages and the server dashboard. The Dorf-Stream look stays as it is.', groups: [], rest: '', words: {} },
  home: { note: 'The Dorf-Stream home page arranges itself. These choices are for the classic look, and for other Jellyfin apps that follow them.', groups: [], rest: '', words: {} },
  controls: { note: 'These belong to Jellyfin’s classic pages.', groups: [], rest: '', words: {} },
};
const SKIPS = [5, 10, 15, 20, 25, 30].map(n => ({ value: String(n * 1000), label: `${n} seconds` }));

function Control({ f, m, plan }: { f: Field; m: Mirror; plan: Plan }) {
  const prefs = usePrefs(), w = plan.words[f.key] ?? {}, label = w.label ?? f.label, help = w.help ?? f.help, own = plan.own?.[f.key];
  // A few choices are followed by our own player, which keeps them itself; Jellyfin is told as well.
  if (own && f.kind === 'switch') return <Switch label={label} help={help} on={!!prefs[own]} set={on => { setPrefs({ [own]: on }); m.set(f.key, on ? 'on' : ''); }} />;
  if (own) return <Line label={label} help={help}><Select label={label} align="right" value={String(Number(prefs[own]) * 1000)} options={SKIPS} onChange={v => { setPrefs({ [own]: Number(v) / 1000 }); m.set(f.key, v); }} /></Line>;
  if (f.kind === 'switch') return <Switch label={label} help={help} on={!!f.value} set={on => m.set(f.key, on ? 'on' : '')} />;
  if (f.kind === 'choice') return <Line label={label} help={help}><Select label={label} align="right" value={f.value} options={f.options ?? []} onChange={v => m.set(f.key, v)} /></Line>;
  if (f.kind === 'number') return <Line label={label} help={help}><Stepper label={label} value={Number(f.value) || 0} min={f.min} max={f.max} step={f.step || 1} set={v => m.set(f.key, String(v))} /></Line>;
  if (f.kind === 'color') return <Line label={label} help={help}><div className="swatches">{COLOURS.map(c => <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={f.value.toLowerCase() === c} style={{ background: c }} onClick={() => m.set(f.key, c)} />)}<label title="Any color" className={cx(!COLOURS.includes(f.value.toLowerCase()) && 'on')} style={{ '--c': f.value } as React.CSSProperties}><input type="color" tabIndex={-1} aria-label={`${label}: any`} value={f.value} onChange={e => m.set(f.key, e.target.value)} /></label></div></Line>;
  if (f.kind === 'order') return <Line label={f.label}><div className="set-order"><button type="button" className="round tiny" aria-label={`Move ${f.label} up`} onClick={() => m.move(f.key, true)}><ArrowUp size={17} /></button><button type="button" className="round tiny" aria-label={`Move ${f.label} down`} onClick={() => m.move(f.key, false)}><ArrowDown size={17} /></button></div></Line>;
  return <Words f={f} label={label} help={help} m={m} />;
}
function Words({ f, label, help, m }: { f: Field; label: string; help: string; m: Mirror }) { const [v, set] = useState<string | null>(null), done = () => { if (v !== null && v !== f.value) m.set(f.key, v); set(null); }, p = { value: v ?? f.value, 'aria-label': label, onChange: (e: { target: { value: string } }) => set(e.target.value), onBlur: done }; return <Line label={label} help={help} tall={f.kind === 'area'}>{f.kind === 'area' ? <textarea rows={4} spellCheck={false} {...p} /> : <input className="set-text" {...p} />}</Line>; }

const SIZES: Record<string, number> = { smaller: .8, small: .9, large: 1.25, larger: 1.5, extralarge: 1.8 }, FACES: Record<string, string> = { typewriter: '"Courier New", monospace', print: 'Georgia, "Times New Roman", serif', console: 'Consolas, "Lucida Console", monospace', cursive: '"Lucida Handwriting", "Brush Script MT", cursive', casual: 'Gabriola, Segoe Print, "Comic Sans MS", cursive' }, EDGES: Record<string, string> = { none: 'none', raised: '-1px -1px #fff4, 0 1px #000, 1px 1px 2px #000', depressed: '1px 1px #fff4, 0 -1px #000, -1px -1px 2px #000', uniform: '0 0 2px #000, 0 0 2px #000, 1px 1px #000, -1px -1px #000, 1px -1px #000, -1px 1px #000' };
function Sample({ fields }: { fields: Field[] }) { const v = (k: string) => fields.find(f => f.key === k)?.value ?? '', face = v('selectFont'); return <div className="set-sample" aria-hidden="true"><span style={{ fontSize: `${SIZES[v('selectTextSize')] ?? 1}em`, fontWeight: v('selectTextWeight') === 'bold' ? 700 : 400, fontFamily: FACES[face], fontVariant: face === 'smallcaps' ? 'small-caps' : undefined, color: v('inputTextColor') || v('selectTextColor') || '#fff', textShadow: EDGES[v('selectDropShadow')] ?? '0 0 3px #000, 1px 2px 4px #000' }}>This is how subtitles will look.</span></div>; }

function Mirrored({ name }: { name: FormName }) {
  const c = useClient(), [fields, set] = useState<Field[] | null>(null), [failed, setFailed] = useState(false), [n, again] = useState(0), m = useRef<Mirror | null>(null), plan = PLANS[name];
  useEffect(() => { setFailed(false); const x = mirror(name, c.userId, (f, bad) => { if (f) set(f); setFailed(!!bad); }, ok => toast(ok ? 'Saved' : 'That was not saved. Try again.')); m.current = x; const bye = () => x.flush(); addEventListener('pagehide', bye); return () => { removeEventListener('pagehide', bye); x.stop(); }; }, [name, n, c]);
  if (failed && !fields) return <Empty title="These settings did not open" text="Jellyfin took too long to answer."><button className="btn soft" onClick={() => again(n + 1)}>Try again</button></Empty>;
  if (!fields) return <div className="set-group" aria-busy="true">{Array.from({ length: 6 }, (_, i) => <div key={i} className="set-line set-wait"><i className="skel" /><i className="skel" /></div>)}</div>;
  const left = new Set(fields), take = (keys: (string | RegExp)[]) => keys.flatMap(k => { const f = fields.find(f => f.key === k); return f && left.delete(f) ? [f] : []; }), groups = plan.groups.map(g => ({ ...g, list: take(g.keys) }));
  if (plan.rest) groups.push({ title: plan.rest, keys: [], folded: plan.folded, list: [...left] }); else for (const f of left) { const g = groups.find(g => g.title === f.group); if (g) g.list.push(f); else groups.push({ title: f.group, keys: [], list: [f] }); }
  return <>{plan.note && <p className="set-note">{plan.note}</p>}{groups.filter(g => g.list.length).map(g => { const body = <>{g.title === 'How they look' && <Sample fields={fields} />}{g.list.map(f => <Control key={f.key} f={f} m={m.current!} plan={plan} />)}</>; return g.folded ? <Fold key={g.title} title={g.title}>{body}</Fold> : <section key={g.title} className="set-group">{g.title && <h2>{g.title}</h2>}{body}</section>; })}</>;
}
function Fold({ title, children }: { title: string; children: ReactNode }) { const [open, set] = useState(false); return <section className="set-group"><button type="button" className="set-fold" aria-expanded={open} data-fold onClick={() => set(!open)}>{title}<ChevronDown size={20} /></button>{open && children}</section>; }

// ---------- pages of our own ----------
function Device() {
  const p = usePrefs();
  return <><section className="set-group"><h2>Look and feel</h2>
    <Switch label="Animations and trailers" help="Moving previews, trailers in the background, and pages that melt into each other." on={p.previews} set={previews => setPrefs({ previews })} />
    <Switch label="Sound in previews" help="Trailers play with sound as soon as they start. Some browsers only allow it after a click." on={p.previewSound} set={previewSound => setPrefs({ previewSound })} />
    <Switch label="TV mode" help="Bigger letters, and everything reachable with the arrows, OK and Back of a remote or keyboard." on={p.tv} set={tv => setPrefs({ tv })} /></section>
    <section className="set-group"><h2>Classic look</h2><Line label="Jellyfin’s own pages" help="Shows Jellyfin the way it came, in this tab only. A button on its home page brings you back."><button className="btn soft" onClick={() => { setClassic(true); location.hash = '#/home'; location.reload(); }}><MonitorPlay size={19} />Switch</button></Line></section></>;
}
const square = async (f: File) => { const b = await createImageBitmap(f), s = Math.min(b.width, b.height), n = Math.min(512, s), k = document.createElement('canvas'); k.width = k.height = n; k.getContext('2d')!.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, n, n); b.close(); return k.toDataURL('image/png').split(',')[1]; };
const refused = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 401);
function Profile() {
  const c = useClient(), { user, refresh } = useSession(), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(''), [now, setNow] = useState(''), [next, setNext] = useState(''), [twice, setTwice] = useState(''), [wrong, setWrong] = useState(''), [sure, setSure] = useState(false), has = user.HasConfiguredPassword ?? user.HasPassword ?? true;
  const picture = async (f?: File) => { if (!f) return; setBusy('picture'); try { await c.setAvatar(await square(f)); await refresh(); toast('Picture changed'); } catch (e) { toast(refused(e) ? 'Your account may not change its picture.' : 'That picture could not be used. Try a JPG or PNG.'); } finally { setBusy(''); if (file.current) file.current.value = ''; } };
  const remove = async () => { setBusy('picture'); try { await c.removeAvatar(); await refresh(); toast('Picture removed'); } catch { toast('That did not work. Try again.'); } finally { setBusy(''); } };
  const password = async (e: React.FormEvent) => { e.preventDefault(); setWrong(''); if (!next) return setWrong('Enter a new password.'); if (next !== twice) return setWrong('The two new passwords are not the same.'); setBusy('password'); try { await c.changePassword(now, next); setNow(''); setNext(''); setTwice(''); await refresh(); toast('Password changed'); } catch (x) { setWrong(refused(x) ? 'The current password is not right.' : 'The password was not changed. If you sign in through another service, change it there.'); } finally { setBusy(''); } };
  const none = async () => { setSure(false); setBusy('password'); try { await c.resetPassword(); await refresh(); toast('Password removed'); } catch (e) { setWrong(refused(e) ? 'Only the administrator of the server can remove it.' : 'The password was not removed.'); } finally { setBusy(''); } };
  return <><section className="set-group"><h2>Picture</h2><div className="set-face"><Avatar user={user} size={104} /><div><b>{user.Name}</b><div className="actions"><button className="btn soft" disabled={!!busy} onClick={() => file.current?.click()}><ImageUp size={19} />{user.PrimaryImageTag ? 'Change picture' : 'Add a picture'}</button>{user.PrimaryImageTag && <button className="btn text" disabled={!!busy} onClick={remove}><Trash2 size={18} />Remove</button>}</div></div><input ref={file} type="file" accept="image/*" hidden onChange={e => picture(e.target.files?.[0])} /></div></section>
    {ownPassword(user) === false && <section className="set-group"><h2>Password</h2><p className="set-note">Your account signs in through another service, so its password cannot be changed here.</p></section>}
    {ownPassword(user) && <section className="set-group"><h2>Password</h2><form className="set-form" onSubmit={password}><input type="text" name="username" autoComplete="username" value={user.Name} readOnly hidden />{has && <label>Current password<input type="password" autoComplete="current-password" value={now} onChange={e => setNow(e.target.value)} /></label>}<label>New password<input type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} /></label><label>New password again<input type="password" autoComplete="new-password" value={twice} onChange={e => setTwice(e.target.value)} /></label>{wrong && <p className="error" role="alert">{wrong}</p>}<div className="actions"><button className="btn primary" disabled={!!busy}>Change password</button>{has && <button type="button" className="btn text" disabled={!!busy} onClick={() => setSure(true)}>Remove password</button>}</div></form></section>}
    {sure && <Dialog label="Remove password" onClose={() => setSure(false)}><div className="set-sure"><h2>Remove your password?</h2><p>Anyone who can open this site could then sign in as {user.Name}.</p><div className="actions"><button className="btn primary" onClick={() => setSure(false)}>Keep it</button><button className="btn soft" onClick={none}>Remove it</button></div></div></Dialog>}</>;
}
/** Whom the other device is signed in as. Only an administrator is asked; everybody else signs in as themselves. */
function WhoFor({ who, pick }: { who: string; pick(u: User): void }) {
  const c = useClient(), { user } = useSession(), [find, setFind] = useState(''), all = useQuery({ queryKey: ['accounts'], queryFn: () => c.accounts(), staleTime: 60_000 }), list = [...(all.data ?? [user])].filter(u => !u.Policy?.IsDisabled).sort((a, b) => +(b.Id === user.Id) - +(a.Id === user.Id) || a.Name.localeCompare(b.Name)), shown = list.filter(u => u.Name.toLowerCase().includes(find.trim().toLowerCase()));
  return <div className="set-who"><b id="set-who">Sign it in as</b>{list.length > 12 && <input className="set-text" placeholder="Find a person" aria-label="Find a person" value={find} onChange={e => setFind(e.target.value)} />}
    <div role="radiogroup" aria-labelledby="set-who">{shown.map(u => <button key={u.Id} type="button" role="radio" aria-checked={u.Id === who} onClick={() => pick(u)}><Avatar user={u} size={36} /><span>{u.Name}{u.Id === user.Id && <small>You</small>}</span></button>)}</div>
    {!shown.length && <p className="set-note">Nobody by that name.</p>}{all.isError && <p className="error" role="alert">The other accounts did not load. <button type="button" className="btn text" onClick={() => void all.refetch()}>Try again</button></p>}</div>;
}
function Quick() {
  const c = useClient(), { user } = useSession(), admin = !!user.Policy?.IsAdministrator, [picked, setWho] = useState<User | null>(null), [sp] = useSearchParams(), wanted = useQuery({ queryKey: ['accounts'], queryFn: () => c.accounts(), staleTime: 60_000, enabled: admin && !!sp.get('for') }).data?.find(u => u.Id === sp.get('for')), who = picked ?? wanted ?? user, [done, setDone] = useState(''), me = who.Id === user.Id, [code, setCode] = useState(sp.get('code')?.replace(/\D/g, '').slice(0, 6) ?? ''), [says, setSays] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => { e.preventDefault(); if (code.length < 6) return setSays('The code has six digits.'); setBusy(true); setSays(''); try { if (!await c.approveQuickConnect(code, who.Id)) throw new Error(); setDone(who.Name); setOk(true); setCode(''); } catch { setOk(false); setSays('That code is not right, or it has run out. Ask the other device for a new one.'); } finally { setBusy(false); } };
  return <section className="set-group"><h2>Sign in on another device</h2><p className="set-note">Choose Quick Connect on your TV, phone or another browser. It shows a code. Enter it here, and that device is signed in as {admin ? 'the person you choose' : 'you'}.</p><form className="set-form" onSubmit={go}>{admin && <WhoFor who={who.Id} pick={u => { setWho(u); setOk(false); }} />}<label>Code<input className="set-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setOk(false); }} /></label>{says && <p className="error" role="alert">{says}</p>}{ok && <p role="status">Done. The other device is signing in {admin ? `as ${done}` : 'now'}.</p>}<div className="actions"><button className="btn primary" disabled={busy}>{admin && !me ? `Sign in as ${who.Name}` : 'Connect'}</button></div></form></section>;
}
export function Settings() {
  const { page = '' } = useParams(), c = useClient(), quick = useQuery({ queryKey: ['quick'], queryFn: () => c.quickConnectEnabled(), staleTime: 60 * 60_000 }).data; usePageMood(null);
  useEffect(() => { document.documentElement.classList.add('dorf-settings'); return () => document.documentElement.classList.remove('dorf-settings'); }, []);
  const tabs = useRef<HTMLElement>(null); useEffect(() => { const n = tabs.current, a = n?.querySelector<HTMLElement>('a.active'); if (n && a) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2; }, [page, quick]);
  const go = (to: string, Icon: typeof House, name: string) => <NavLink key={to} to={'/settings' + (to && '/' + to)} end replace><Icon size={19} />{name}</NavLink>, names: Record<string, string> = { '': 'This device', profile: 'Profile', playback: 'Playback', subtitles: 'Subtitles', quick: 'Quick Connect', display: 'Display', home: 'Home screen', controls: 'Controls' };
  return <div className="page plain"><div className="bar-wrap"><h1>Settings</h1></div><div className="settings">
    <nav aria-label="Settings" ref={tabs}>{go('', MonitorSmartphone, names[''])}{go('profile', UserRound, names.profile)}{go('playback', MonitorPlay, names.playback)}{go('subtitles', Captions, names.subtitles)}{quick && go('quick', KeyRound, names.quick)}<small>Classic pages</small>{go('display', LayoutTemplate, names.display)}{go('home', House, names.home)}{go('controls', Gamepad2, names.controls)}</nav>
    <div className="set-body" key={page}>{page === '' ? <Device /> : page === 'profile' ? <Profile /> : page === 'quick' ? <Quick /> : page in PLANS ? <Mirrored name={page as FormName} /> : <Empty title="That page does not exist" />}</div></div></div>;
}
