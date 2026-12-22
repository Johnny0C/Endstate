// Favourite lines and areas (decision 30; plan 5, stage 5.4b): everything but the points.
import type { NewGraphic } from '../canvas/objectOps';
import type { FavoriteKind } from '../library/Favorites';
import { graphicStore } from '../storage/favorites';
import { samplePoints } from '../symbols/graphicSamples';
import { DEFAULT_LABEL_MM } from '../symbols/graphicUnits';
import { validateGraphic } from '../symbols/validate';
import { graphicName } from './names';

export const graphicFavorites: FavoriteKind<NewGraphic> = {
  store: graphicStore,
  prefix: 'graphic-',
  texts: {
    title: 'favorites.titleGraphics',
    list: 'favorites.listGraphics',
    empty: 'favorites.emptyGraphics',
  },
  sidcOf: (g) => g.sidc,
  modifiersOf: (g) => g.modifiers,
  // The points are set by placing it, so the example points stand in for them.
  issues: (list, { sidc, modifiers }) =>
    validateGraphic(list, { sidc, modifiers, points: samplePoints(sidc.entity) }),
  rest: (g) => [g.labelMm ?? DEFAULT_LABEL_MM, g.tactical ?? false, g.smooth ?? false, g.textTop ?? false],
  nameOf: (list, g) => graphicName(list, g.sidc.entity),
};
