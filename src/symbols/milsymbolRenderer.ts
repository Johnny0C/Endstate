// milsymbol (MIT) behind the SymbolRenderer interface: single-point symbols. Its output is parsed
// against an allow-list (svgParts.ts), never inserted as markup.
import ms, { type SymbolOptions } from 'milsymbol';
import { UNITS_PER_L, type SymbolRenderer } from './engine';
import { sidcToString } from './sidc';
import { parseSvg } from './svgParts';
import type { SymbolConfig } from './validate';

/**
 * Our text field ids (Table 1-5) to the library's option names. It has no option for H1, T1, T2, W1,
 * AM, AN, AP, AP1 and AT: those are reported by `undrawn()`.
 */
const TEXT_OPTIONS: Readonly<Record<string, keyof SymbolOptions>> = {
  C: 'quantity',
  F: 'reinforcedReduced',
  G: 'staffComments',
  H: 'additionalInformation',
  J: 'evaluationRating',
  K: 'combatEffectiveness',
  L: 'signatureEquipment',
  M: 'higherFormation',
  P: 'iffSif',
  T: 'uniqueDesignation',
  V: 'type',
  W: 'dtg',
  X: 'altitudeDepth',
  Y: 'location',
  Z: 'speed',
  AA: 'specialHeadquarters',
  AD: 'platformType',
  AE: 'equipmentTeardownTime',
  AF: 'commonIdentifier',
  AO: 'engagementBar',
  AR: 'specialDesignator',
  AW: 'headquartersElement',
  AX: 'installationComposition',
};

function symbolOf({ sidc, modifiers }: SymbolConfig) {
  const options: Record<string, string | number> = {};
  for (const [id, text] of Object.entries(modifiers)) {
    // Field Q, the direction of movement, is three digits in the standard and a number here.
    if (id === 'Q') {
      if (/^\d{3}$/.test(text)) options.direction = Number(text);
    } else if (Object.hasOwn(TEXT_OPTIONS, id)) {
      options[TEXT_OPTIONS[id] as string] = text;
    }
  }
  // APP6 rather than the library's default (MIL-STD-2525): 38 of our symbols differ.
  return new ms.Symbol(sidcToString(sidc), {
    ...options,
    size: UNITS_PER_L,
    standard: 'APP6',
    fontfamily: 'Arimo',
  });
}

export const milsymbolRenderer: SymbolRenderer = {
  name: 'milsymbol',
  version: ms.getVersion(),
  draw(config) {
    const symbol = symbolOf(config);
    const { viewBox, parts } = parseSvg(symbol.asSVG());
    // At this size one pixel is one drawing unit; the library measures its anchor from the top left.
    const anchor = symbol.getAnchor();
    return { parts, bounds: viewBox, anchor: { x: viewBox.x + anchor.x, y: viewBox.y + anchor.y } };
  },
  fingerprint: (config) => symbolOf(config).asSVG(),
};
