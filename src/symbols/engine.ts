// Drawing a symbol from its stored attributes (plan 4, choice 1). A `SymbolRenderer` wraps one
// library; the code list says which one draws which code. `SymbolEngine` decides between a drawing
// and the "Symbol not available" placeholder (decision 12), and is all that the rest of the app sees.
// The rules of the standard are in validate.ts; a library's own validity check is never used.
import type { StringKey } from '../i18n/en';
import type { CodeField, CodeList, RenderInfo, Sector } from './codelist';
import { sidcToString } from './sidc';
import type { SvgPart } from './svgParts';
import {
  isPlaceable,
  modifierOf,
  validateSymbol,
  withModifier,
  type SymbolConfig,
  type SymbolIssue,
} from './validate';

/** Drawing units: the standard's basic symbol size L (the octagon) is this many units. */
export const UNITS_PER_L = 100;

export interface Picture {
  parts: SvgPart[];
  /** The symbol's true point in drawing units; for a headquarters, the foot of the staff. */
  anchor: { x: number; y: number };
  /** Everything drawn, labels included, in drawing units. Label widths are the library's estimate. */
  bounds: { x: number; y: number; w: number; h: number };
}

/** The corrections that are approved, so that they may be used. The library's own drawing is used for the rest. */
export interface Approved {
  /** The sectors whose modifier we draw ourselves. */
  ownModifiers?: readonly Sector[];
  /** Civilians in the colour of their identity instead of the library's pink. */
  standardCivilians?: boolean;
  /** The restricted target and no strike signs, which the library does not have. */
  targetSigns?: boolean;
}

export interface SymbolRenderer {
  readonly name: RenderInfo['engine'];
  readonly version: string;
  /** The library that draws its sector modifiers. */
  readonly modifiersFrom: RenderInfo['engine'];
  /** Throws when it cannot draw the symbol completely. */
  draw(config: SymbolConfig, approved?: Approved): Picture;
  /** A value that differs whenever the drawing differs. */
  fingerprint(config: SymbolConfig, approved?: Approved): string;
}

export type SymbolDrawing = {
  /** What the standard does not allow in this configuration. The symbol is shown, and marked. */
  issues: SymbolIssue[];
} & (
  | ({ state: 'drawn' } & Picture)
  | {
      state: 'placeholder';
      /** Symbol set and entity, e.g. "10 140701". */
      code: string;
      /** The official name; missing when the code does not exist. */
      name?: string;
      reason: StringKey;
    }
);

/** A part of a configuration that the drawing does not show. */
export type UndrawnField = CodeField | Sector | `text:${string}`;

export interface SymbolEngine {
  /** The drawing, cached per configuration. Never throws. */
  drawing(config: SymbolConfig): SymbolDrawing;
  /**
   * The used fields that make no difference to the drawing, found by leaving each one out. The app
   * must tell the user: the information is stored, but it is not on the sketch.
   */
  undrawn(config: SymbolConfig): UndrawnField[];
}

const CODE_FIELDS: readonly CodeField[] = ['context', 'standardIdentity', 'status', 'hqTfDummy', 'amplifier'];
const SECTORS: readonly Sector[] = ['sector1', 'sector2'];
const CACHE_SIZE = 3000;

export function createSymbolEngine(list: CodeList, renderers: readonly SymbolRenderer[]): SymbolEngine {
  const cache = new Map<string, SymbolDrawing>();

  /** The renderer for a symbol, or why there is none. */
  const pick = ({ sidc }: SymbolConfig): SymbolRenderer | StringKey => {
    const entity = list.entity(sidc.symbolSet, sidc.entity);
    if (!entity) return 'symbol.placeholder.unknown';
    if (!isPlaceable(entity)) return 'symbol.placeholder.notSymbol';
    const renderer = renderers.find((r) => r.name === entity.render.engine);
    if (!renderer) return 'symbol.placeholder.entity';
    // A library given a code the standard does not have might draw something for it.
    if (CODE_FIELDS.some((f) => !list.value(f, sidc[f]))) return 'symbol.placeholder.unknown';
    for (const sector of SECTORS) {
      const used = modifierOf(list, sidc, sector);
      if (used === null) return 'symbol.placeholder.unknown';
      if (used && ![renderer.modifiersFrom, 'own'].includes(used.modifier.render.engine))
        return 'symbol.placeholder.modifier';
    }
    return renderer;
  };

  const approved = ({ sidc }: SymbolConfig): Approved => ({
    ownModifiers: SECTORS.filter((s) => modifierOf(list, sidc, s)?.modifier.render.engine === 'own'),
    standardCivilians: !!list.data.standardCivilians,
    targetSigns: !!list.data.targetSigns,
  });

  const make = (config: SymbolConfig): SymbolDrawing => {
    const { sidc } = config;
    const issues = validateSymbol(list, config);
    let reason = pick(config);
    if (typeof reason !== 'string') {
      try {
        return { issues, state: 'drawn', ...reason.draw(config, approved(config)) };
      } catch (e) {
        console.error('Symbol not drawn:', e);
        reason = 'symbol.placeholder.failed';
      }
    }
    const name = list.entity(sidc.symbolSet, sidc.entity)?.name;
    return {
      issues,
      state: 'placeholder',
      code: `${sidc.symbolSet} ${sidc.entity}`,
      ...(name === undefined ? {} : { name }),
      reason,
    };
  };

  return {
    drawing(config) {
      const texts = Object.entries(config.modifiers).sort(([a], [b]) => (a < b ? -1 : 1));
      const key = JSON.stringify([sidcToString(config.sidc), texts, config.rotation ?? 0]);
      let drawing = cache.get(key);
      // Used again: move it to the end, so that the oldest one goes first.
      if (drawing) cache.delete(key);
      else drawing = make(config);
      cache.set(key, drawing);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
      return drawing;
    },

    undrawn(config) {
      const renderer = pick(config);
      const { sidc, modifiers } = config;
      const neutral = { context: '0', status: '0', hqTfDummy: '0', amplifier: '00' } as const;
      const without: [UndrawnField, SymbolConfig][] = [
        ...(Object.keys(neutral) as (keyof typeof neutral)[])
          .filter((f) => sidc[f] !== neutral[f])
          .map((f): [UndrawnField, SymbolConfig] => [f, { ...config, sidc: { ...sidc, [f]: neutral[f] } }]),
        ...SECTORS.filter((s) => modifierOf(list, sidc, s)).map((s): [UndrawnField, SymbolConfig] => [
          s,
          { ...config, sidc: withModifier(sidc, s, undefined) },
        ]),
        ...Object.keys(modifiers).map((id): [UndrawnField, SymbolConfig] => [
          `text:${id}`,
          { ...config, modifiers: Object.fromEntries(Object.entries(modifiers).filter(([k]) => k !== id)) },
        ]),
      ];
      // A placeholder shows none of them.
      if (typeof renderer === 'string') return without.map(([field]) => field);
      const full = renderer.fingerprint(config, approved(config));
      return without.filter(([, c]) => renderer.fingerprint(c, approved(c)) === full).map(([field]) => field);
    },
  };
}
