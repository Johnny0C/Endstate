// milsymbol (MIT) behind the SymbolRenderer interface: single-point symbols. Its output is parsed
// against an allow-list (svgParts.ts), never inserted as markup.
// The main icon and sector modifiers are corrected to the standard on the way (corrections.ts).
import ms, { type DrawInstruction, type ExtensionFunction, type SymbolOptions } from 'milsymbol';
import {
  fitted,
  iconColor,
  iconFits,
  ownDrawings,
  ownIcon,
  ownModifiers,
  type IconFit,
  type OwnDrawing,
} from './corrections';
import type { Sector } from './codelist';
import { UNITS_PER_L, type Approved, type Picture, type SymbolRenderer } from './engine';
import { withPointFields } from './pointFields';
import { sidcToString } from './sidc';
import { parseSvg } from './svgParts';
import { targetContext, withTargetSign } from './targetSigns';
import type { SymbolConfig } from './validate';

/**
 * Our text field ids (Table 1-5) to the library's option names. It has no option for H1, T1, T2, W1,
 * AM, AN, AP, AP1 and AT: those are reported by `undrawn()`. The single control measures do not use
 * this: pointFields.ts draws their texts.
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

type Correction = { fit: IconFit } | { own: OwnDrawing };
/** The correction for the symbol being made now. The library makes a symbol in one go, in its constructor. */
let correction: Correction | undefined;
/** Our own signs for its sector modifiers. */
let modifierSigns: Partial<Record<Sector, OwnDrawing>> & { withSector2?: boolean } = {};

// The library builds a symbol from parts, and lets us replace them. The third one draws the icon and
// the sector modifiers, in that order; ours calls it and changes the icon or a modifier.
const ICON_PART = 2;
const symbolParts = ms.getSymbolParts();
const libraryIcon = symbolParts[ICON_PART] as ExtensionFunction;
const correctedModifiers: ExtensionFunction = function (lib) {
  const result = libraryIcon.call(this, lib);
  const { sector1, sector2, withSector2 } = modifierSigns;
  if (!sector1 && !sector2) return result;
  const color = iconColor(this.getColors(), this.getMetadata().affiliation);
  const post = [...result.post];
  // The last ones: before them the library may add more than the icon.
  const last = post.length - 1;
  const replace = (sign: OwnDrawing | undefined, at: number) => {
    const library = post[at];
    if (!sign) return;
    if (!library) throw new Error('The library has no modifier to correct');
    post[at] = ownIcon(sign, structuredClone(library), color, 'Arimo') as DrawInstruction;
  };
  replace(sector1, withSector2 ? last - 1 : last);
  replace(sector2, last);
  return { ...result, post };
};
const correctedIcon: ExtensionFunction = function (lib) {
  if (!correction) return correctedModifiers.call(this, lib);
  // Equipment and weapons get a smaller icon when there are modifiers, because the library's icons
  // are too large for the main sector. Ours fit in it, so they start from the icon without modifiers.
  const metadata = this.getMetadata();
  const plain = Object.create(this, {
    metadata: {
      value: {
        ...metadata,
        functionid: `${metadata.functionid.slice(0, 6)}0000`,
        _modifier1: '000',
        _modifier2: '000',
      },
    },
  }) as typeof this;
  const icon = structuredClone(libraryIcon.call(plain, lib).post[0]);
  const result = correctedModifiers.call(this, lib);
  const [shown, ...modifiers] = result.post;
  if (!icon || !shown) throw new Error('The library has no icon to correct');
  if ('fit' in correction) {
    const { fit } = correction;
    return { ...result, post: [fitted(fit.main ? icon : structuredClone(shown), fit), ...modifiers] };
  }
  const { own } = correction;
  const drawn = ownIcon(own, icon, iconColor(this.getColors(), metadata.affiliation), 'Arimo');
  let { bbox } = result;
  if (own.box) {
    const [x1, y1, x2, y2] = own.box;
    bbox = new lib.BBox({ x1, y1, x2, y2 });
  }
  return { ...result, post: [drawn as DrawInstruction, ...modifiers], bbox };
};
ms.setSymbolParts(symbolParts.map((part, i) => (i === ICON_PART ? correctedIcon : part)));

/** Our signs for the sector modifiers in use that are approved. */
function signsOf({ sidc }: SymbolConfig, { ownModifiers: sectors = [] }: Approved) {
  const signs: typeof modifierSigns = { withSector2: sidc.sector2 !== '00' || sidc.commonSector2 !== '0' };
  for (const sector of sectors) {
    const key = `${sidc.symbolSet}/${sector === 'sector1' ? 1 : 2}/${sidc[sector]}`;
    const sign = ownModifiers[key];
    if (!sign) throw new Error(`No modifier of our own for ${key}`);
    signs[sector] = sign;
  }
  return signs;
}

function symbolOf(config: SymbolConfig, approved: Approved, corrected?: Correction) {
  const { sidc, modifiers } = config;
  const options: Record<string, string | number> = {};
  for (const [id, text] of Object.entries(modifiers)) {
    // Field Q, the direction of movement, is three digits in the standard and a number here.
    if (id === 'Q') {
      if (/^\d{3}$/.test(text)) options.direction = Number(text);
    } else if (Object.hasOwn(TEXT_OPTIONS, id)) {
      options[TEXT_OPTIONS[id] as string] = text;
    }
  }
  modifierSigns = signsOf(config, approved);
  correction = corrected;
  try {
    // APP6 rather than the library's default (MIL-STD-2525): 38 of our symbols differ.
    return new ms.Symbol(sidcToString(sidc), {
      ...options,
      size: UNITS_PER_L,
      standard: 'APP6',
      fontfamily: 'Arimo',
      // The library's default is the pink of MIL-STD-2525. APP-6(E) gives civilians the colour of their identity.
      civilianColor: !approved.standardCivilians,
    });
  } finally {
    correction = undefined;
    modifierSigns = {};
  }
}

const isControlMeasure = ({ sidc }: SymbolConfig) => sidc.symbolSet === '25';
/** What the library draws of a symbol: of a control measure's fields only Q, the direction arrow. */
const libraryPart = (config: SymbolConfig): SymbolConfig => {
  if (!isControlMeasure(config)) return config;
  const { Q } = config.modifiers;
  return { ...config, modifiers: Q === undefined ? {} : { Q } };
};

const keyOf = ({ sidc }: SymbolConfig) => `${sidc.symbolSet}:${sidc.entity}`;

function renderer(
  name: SymbolRenderer['name'],
  correctionFor: (config: SymbolConfig) => Correction | undefined,
): SymbolRenderer {
  const targetOf = (config: SymbolConfig, approved: Approved) =>
    approved.targetSigns && !isControlMeasure(config) ? targetContext(config.sidc.context) : undefined;
  const make = (config: SymbolConfig, approved: Approved) => {
    const part = libraryPart(config);
    const target = targetOf(config, approved);
    return symbolOf(
      target ? { ...part, sidc: { ...part.sidc, context: target.library } } : part,
      approved,
      correctionFor(config),
    );
  };
  const draw = (config: SymbolConfig, approved: Approved = {}): Picture => {
    const symbol = make(config, approved);
    const { viewBox, parts } = parseSvg(symbol.asSVG());
    // At this size one pixel is one drawing unit; the library measures its anchor from the top left.
    const anchor = symbol.getAnchor();
    const picture = { parts, bounds: viewBox, anchor: { x: viewBox.x + anchor.x, y: viewBox.y + anchor.y } };
    const { sidc, modifiers } = config;
    if (isControlMeasure(config)) return withPointFields(picture, sidc.entity, modifiers, sidc.standardIdentity);
    const target = targetOf(config, approved);
    return target ? withTargetSign(picture, target.sign) : picture;
  };
  return {
    name,
    modifiersFrom: 'milsymbol',
    version: ms.getVersion(),
    draw,
    fingerprint: (config, approved = {}) =>
      isControlMeasure(config)
        ? JSON.stringify(draw(config).parts)
        : make(config, approved).asSVG() + (targetOf(config, approved)?.sign ?? ''),
  };
}

/** The library's drawing as it is. Only for the comparison with the standard (tools/app6_compare). */
export const uncorrectedRenderer = renderer('milsymbol', () => undefined);

/** The library's drawing, with the icon at the standard's size and place (decision 36). */
export const milsymbolRenderer = renderer('milsymbol', (config) => {
  const fit = iconFits[keyOf(config)];
  return fit && { fit };
});

/** The symbols we corrected or drew ourselves (decision 35), in the library's frames and labels. */
export const ownRenderer = renderer('own', (config) => {
  const own = ownDrawings[keyOf(config)];
  if (!own) throw new Error(`No drawing of our own for ${keyOf(config)}`);
  return { own };
});
