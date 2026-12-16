import type { NewGraphic } from '../canvas/objectOps';
import { plainSidc } from '../symbols/sidc';

/** What a project opens with: a friendly, present phase line. */
export const DEFAULT_GRAPHIC: NewGraphic = { sidc: plainSidc('25', '140300'), modifiers: {} };
