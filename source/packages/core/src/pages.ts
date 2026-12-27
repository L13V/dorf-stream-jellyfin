// What there is to see, by name. The website and the TV app each draw it their own way, but both have to draw all of it: they fill these in with `Record<...>`, and neither can be built with one missing.
/** The menu, in order. "Requests" only shows when requests can be made, "Anime" when there is such a library (shelves.ts). */
export const MENU = { home: 'Home', movies: 'Movies', shows: 'Shows', anime: 'Anime', mylist: 'My List', requests: 'Requests' } as const;
export type MenuPage = keyof typeof MENU;
/** The sections of the home page, in order, below the big feature. */
export const HOME_ROWS = ['continue', 'added', 'like', 'top', 'mood'] as const;
export type HomeRow = (typeof HOME_ROWS)[number];
/** The sections of the Movies, Shows and Anime pages, in order. The way into the full list is separate: with a remote it has to come first, with a mouse last. */
export const BROWSE_ROWS = ['added', 'best', 'mood'] as const;
export type BrowseRow = (typeof BROWSE_ROWS)[number];
/** What a search can find. */
export const FOUND = ['titles', 'people', 'episodes', 'missing'] as const;
export type Found = (typeof FOUND)[number];
export const TITLES = { continue: 'Continue watching', added: 'Just added', like: 'Because you watched', top: 'Top 10 on Dorf-Stream', topRated: 'Top 10 by rating', mood: 'What are you in the mood for?', best: 'Best rated you have not seen', genres: 'Browse by genre', people: 'People', episodes: 'Episodes', missing: 'Not in the library yet', cast: 'Cast', extras: 'Extras', similar: 'More like this' } as const;
/** How a new device starts. Sound with previews is not among them: a browser refuses it until someone has clicked. */
export const START = { previews: true, /** seconds */ ahead: 10, back: 10, nextCard: true } as const;
