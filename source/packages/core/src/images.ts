import type { JellyfinClient } from './client';
import type { ImageType, Item } from './types';

const img = (c: JellyfinClient, id: string, type: ImageType, tag: string, width: number, index?: number) =>
  c.url(`/Items/${id}/Images/${type}${index !== undefined ? '/' + index : ''}`, { tag, maxWidth: Math.round(width), quality: 88, format: type === 'Logo' ? undefined : 'Webp' });

export function backdrop(c: JellyfinClient, it: Item, width: number, index = 0): string | null {
  if (it.BackdropImageTags?.[index]) return img(c, it.Id, 'Backdrop', it.BackdropImageTags[index], width, index);
  if (it.BackdropImageTags?.[0]) return img(c, it.Id, 'Backdrop', it.BackdropImageTags[0], width, 0);
  if (it.ParentBackdropItemId && it.ParentBackdropImageTags?.[0]) return img(c, it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0], width, 0);
  return null;
}
export function logo(c: JellyfinClient, it: Item, width: number): string | null {
  if (it.ImageTags?.Logo) return img(c, it.Id, 'Logo', it.ImageTags.Logo, width);
  if (it.ParentLogoItemId && it.ParentLogoImageTag) return img(c, it.ParentLogoItemId, 'Logo', it.ParentLogoImageTag, width);
  return null;
}
export function poster(c: JellyfinClient, it: Item, width: number): string | null {
  if (it.Type === 'Episode' && it.SeriesId && it.SeriesPrimaryImageTag) return img(c, it.SeriesId, 'Primary', it.SeriesPrimaryImageTag, width);
  return it.ImageTags?.Primary ? img(c, it.Id, 'Primary', it.ImageTags.Primary, width) : null;
}
/** The item's own still: an episode frame, a person's photo, a collection's cover. */
export function primary(c: JellyfinClient, it: Item, width: number): string | null { return it.ImageTags?.Primary ? img(c, it.Id, 'Primary', it.ImageTags.Primary, width) : null; }
/** Artwork with the title already on it, when the library has it. */
export function thumb(c: JellyfinClient, it: Item, width: number): string | null {
  if (it.ImageTags?.Thumb) return img(c, it.Id, 'Thumb', it.ImageTags.Thumb, width);
  if (it.ParentThumbItemId && it.ParentThumbImageTag) return img(c, it.ParentThumbItemId, 'Thumb', it.ParentThumbImageTag, width);
  return null;
}
export function personImage(c: JellyfinClient, id: string, tag: string | undefined, width: number): string | null { return tag ? img(c, id, 'Primary', tag, width) : null; }
export function avatar(c: JellyfinClient, userId: string, tag?: string): string | null { return tag ? c.url('/UserImage', { userId, tag, quality: 90 }) : null; }
export function blurhash(it: Item, type: ImageType = 'Backdrop'): string | null { const h = it.ImageBlurHashes?.[type]; return h ? Object.values(h)[0] ?? null : null; }
