import type { NewGraphic } from '../canvas/objectOps';
import type { LibraryView } from '../library/LibraryBrowser';
import { plainSidc } from '../symbols/sidc';

/** What a project opens with: a friendly, present phase line, with its category open. */
export const DEFAULT_GRAPHIC: NewGraphic = { sidc: plainSidc('25', '140300'), modifiers: {} };
export const INITIAL_GRAPHICS_VIEW: LibraryView = { query: '', open: ['25:140000'], favoritesOpen: false };
