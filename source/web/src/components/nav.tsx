import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Captions, ChevronDown, Clapperboard, Download, FilePenLine, Heart, House, KeyRound, LayoutDashboard, LogOut, MonitorPlay, Search, Server, Settings, Smartphone, Tv, Sparkles, Swords } from 'lucide-react';
import { images, MENU, type Item, type MenuPage, type User } from '@dorf/core';
import { keepAnime, setClassic, signOut } from '../lib/host';
import { eventTarget } from '../lib/shadow';
import { note } from '../lib/timing';
import { useClient, useSession } from '../lib/session';
import { ownPassword } from '../lib/cache';
import { shell } from '../lib/apps';
import { useAnime, useSeerr, useViews } from '../lib/data';
import { fetchAdmin } from '../pages/admin';
import { Img, asset, cx, useDismiss } from './ui';

const TINTS = ['#4c6fff', '#8f5bff', '#c0508a', '#d0455d', '#0f9f8f', '#d98324'];
export function Avatar({ user, size = 32 }: { user: Pick<User, 'Id' | 'Name' | 'PrimaryImageTag'>; size?: number }) {
  const c = useClient(), src = images.avatar(c, user.Id, user.PrimaryImageTag), tint = TINTS[[...user.Name].reduce((a, x) => a + x.charCodeAt(0), 0) % TINTS.length];
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, background: tint }}>{user.Name.slice(0, 1).toUpperCase()}<Img src={src} eager /></span>;
}
/** Music, live TV, books and photos stay on Jellyfin's own pages. */
const nativeHref = (v: Item) => ({ music: `#/music?topParentId=${v.Id}&collectionType=music`, livetv: '#/livetv?collectionType=livetv' } as Record<string, string>)[v.CollectionType ?? ''] ?? `#/list?parentId=${v.Id}&serverId=${v.ServerId}`;
const WHERE: Record<MenuPage, string> = { home: '/', movies: '/movies', shows: '/shows', anime: '/anime', mylist: '/mylist', requests: '/requests' };
let told = false;
export function Nav() {
  const { user, client } = useSession(), quick = useQuery({ queryKey: ['quick'], queryFn: () => client.quickConnectEnabled(), staleTime: 60 * 60_000 }).data, [solid, setSolid] = useState(false), [open, setOpen] = useState(false), [more, setMore] = useState(false), menu = useRef<HTMLDivElement>(null), moreRef = useRef<HTMLDivElement>(null), seerr = useSeerr(), views = useViews().data ?? [], anime = useAnime(), go = useNavigate(), loc = useLocation();
  useDismiss(open, () => setOpen(false), menu); useDismiss(more, () => setMore(false), moreRef);
  useEffect(() => { const f = () => setSolid(scrollY > 24); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useEffect(() => { setOpen(false); setMore(false); }, [loc]);
  useEffect(() => { if (!told) { told = true; note('app open to menu', performance.now()); } }, []);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(eventTarget(e).tagName)) { e.preventDefault(); go('/search'); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [go]);
  useEffect(() => { if (open && user.Policy?.IsAdministrator) fetchAdmin().catch(() => {}); }, [open]); // eslint-disable-line -- so that the dashboard opens at once
  useEffect(() => { if (anime) keepAnime(anime.ids); }, [anime]);
  const others = views.filter(v => !['movies', 'tvshows'].includes(v.CollectionType ?? '') && !anime?.ids.includes(v.Id));
  const external = (t?: string) => ['music', 'livetv', 'books', 'photos', 'musicvideos'].includes(t ?? '');
  return <>
    <header className={cx('nav', solid && 'solid')}>
      <Link to="/" className="brand" aria-label="Dorf-Stream home"><img src={asset('wordmark.png')} alt="Dorf-Stream" /></Link>
      <nav aria-label="Main">{(Object.keys(MENU) as MenuPage[]).filter(k => (k !== 'requests' || seerr !== 'off') && (k !== 'anime' || !!anime?.has)).map(k => <NavLink key={k} to={WHERE[k]} end={k === 'home'}>{MENU[k]}</NavLink>)}
        {!!others.length && <div className="more" ref={moreRef}><button aria-expanded={more} onClick={() => setMore(!more)}>More <ChevronDown size={16} /></button>{more && <div className="pop">{others.map(v => external(v.CollectionType) ? <a key={v.Id} href={nativeHref(v)}>{v.Name}</a> : <Link key={v.Id} to={`/library/${v.Id}`}>{v.Name}</Link>)}</div>}</div>}</nav>
      <div className="nav-right"><NavLink to="/search" className="icon" aria-label="Search" title="Search"><Search size={22} /></NavLink>
        <div className="more" ref={menu}><button className="me" aria-expanded={open} aria-label={`Account: ${user.Name}`} onClick={() => setOpen(!open)}><Avatar user={user} /><ChevronDown size={16} /></button>
          {open && <div className="pop right account"><Link to="/settings/profile" className="pop-head"><Avatar user={user} size={40} /><span><b>{user.Name}</b><small>{ownPassword(user) === false ? 'Your picture' : 'Picture and password'}</small></span></Link><Link to="/settings"><Settings size={18} />Settings</Link><Link to="/settings/playback"><Clapperboard size={18} />Playback</Link><Link to="/settings/subtitles"><Captions size={18} />Subtitles</Link>{quick && <Link to="/settings/quick"><KeyRound size={18} />Quick Connect</Link>}{user.Policy?.IsAdministrator && <><hr /><Link to="/admin"><LayoutDashboard size={18} />Dashboard</Link><a href="#/metadata"><FilePenLine size={18} />Metadata manager</a></>}{shell() && <><hr />{shell()!.openClientSettings && <button onClick={() => shell()!.openClientSettings!()}><Smartphone size={18} />App settings</button>}{shell()!.openDownloadManager && <button onClick={() => shell()!.openDownloadManager!()}><Download size={18} />Downloads</button>}{shell()!.selectServer && <button onClick={() => shell()!.selectServer!()}><Server size={18} />Change server</button>}</>}<hr /><button onClick={() => { setClassic(true); location.reload(); }}><MonitorPlay size={18} />Classic look</button><hr /><button onClick={() => signOut()}><LogOut size={18} />Sign out or switch</button></div>}</div></div>
    </header>
    <nav className="tabs" aria-label="Main">{([['/', House, 'Home'], ['/movies', Clapperboard, 'Movies'], ['/shows', Tv, 'Shows'], ...(anime?.has ? [['/anime', Swords, MENU.anime]] : []), ['/mylist', Heart, 'My List'], ...(seerr !== 'off' ? [['/requests', Sparkles, 'Requests']] : [])] as [string, typeof House, string][]).map(([to, Icon, l]) => <NavLink key={to} to={to} end={to === '/'}><Icon size={22} /><span>{l}</span></NavLink>)}</nav>
  </>;
}
