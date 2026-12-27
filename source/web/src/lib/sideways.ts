// On a phone a film takes the whole screen and turns sideways, where the browser allows it.
import { ownPlayer } from './apps';
export const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
let turned = false, left: (() => void) | null = null; type Turn = { lock?(o: string): Promise<void>; unlock?(): void };
/** Called when somebody leaves full screen with the phone's own Back, not with one of our buttons. */
export const onUpright = (f: () => void) => { left = f; };
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement || !turned) return; setTimeout(() => { if (!turned || document.fullscreenElement) return; turned = false; try { (screen.orientation as unknown as Turn).unlock?.(); } catch { /* it turns back by itself */ } if (document.visibilityState === 'visible' && !document.pictureInPictureElement) left?.(); }, 180); });
export function goSideways() { if (ownPlayer() || !isPhone() || document.fullscreenElement || !document.documentElement.requestFullscreen) return; turned = true; document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (turned) return (screen.orientation as unknown as Turn).lock?.('landscape').catch(() => {}); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }, () => { turned = false; }); }
export function goUpright() { if (!turned) return; turned = false; try { (screen.orientation as unknown as Turn).unlock?.(); } catch { /* it turns back by itself */ } if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
/** Our own button: out of full screen, and the film goes on. */
export function leaveFull() { if (turned) goUpright(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
