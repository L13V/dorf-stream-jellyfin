// The app is drawn inside its own sealed container, so Jellyfin's styles, custom CSS and other plugins cannot reach in, and ours cannot leak out.
let root: ShadowRoot | null = null, layer: HTMLElement | null = null;
export const setShadow = (r: ShadowRoot, l: HTMLElement) => { root = r; layer = l; };
/** Where menus and dialogs are attached. */
export const overlay = () => layer!;
export const focused = () => root!.activeElement as HTMLElement | null;
export const eventTarget = (e: Event) => (e.composedPath()[0] ?? e.target) as HTMLElement;
