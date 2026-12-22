// Drawing a line or area from its stored attributes: like the symbol engine (engine.ts), it decides between a
// drawing and the "Symbol not available" placeholder (decision 12), and never throws.
import type { StringKey } from '../i18n/en';
import type { CodeList } from './codelist';
import type { Bounds } from './graphicGeometry';
import { drawGraphic, sector1Figure, type GraphicLibrary, type GraphicPicture } from './graphicRenderer';
import { DEFAULT_LABEL_MM, mmPerUnit } from './graphicUnits';
import { sidcToString } from './sidc';
import { isGraphic, modifierOf, validateGraphic, type GraphicConfig, type SymbolIssue } from './validate';

export interface GraphicToDraw extends GraphicConfig {
  /** Height of the texts in mm; the marks on a line grow with it. Missing = 3. */
  labelMm?: number | undefined;
  /** Writes "TAA" for "AA" in an assembly area (decision 53). */
  tactical?: boolean | undefined;
  /** A curve through the points, where the shape is free (decision 48). */
  smooth?: boolean | undefined;
  /** The text in the middle of an area at its top (owner, 2026-12-22). */
  textTop?: boolean | undefined;
}

export type GraphicDrawing = { issues: SymbolIssue[] } & (
  | ({ state: 'drawn' } & GraphicPicture)
  | {
      state: 'placeholder';
      /** Symbol set and entity, e.g. "25 291000". */
      code: string;
      name?: string;
      reason: StringKey;
      /** The box around the points, from the first one, in drawing units. */
      bounds: Bounds;
    }
);

export interface GraphicEngine {
  /** The drawing, cached for equal graphics wherever they are on the sketch. Never throws. */
  drawing(config: GraphicToDraw): GraphicDrawing;
}

/** Well above a full sketch (2,000), or the previews of a resize would push out the drawings in use. */
const CACHE_SIZE = 5000;

export function createGraphicEngine(list: CodeList, library: GraphicLibrary): GraphicEngine {
  const cache = new Map<string, GraphicDrawing>();

  /** Why there is no drawing; undefined when there should be one. */
  const refusal = ({ sidc }: GraphicToDraw, issues: readonly SymbolIssue[]): StringKey | undefined => {
    const entity = list.entity(sidc.symbolSet, sidc.entity);
    if (!entity) return 'symbol.placeholder.unknown';
    if (!isGraphic(entity)) return 'graphic.placeholder.notGraphic';
    if (entity.render.engine !== 'mil-sym-ts') return 'symbol.placeholder.entity';
    if (issues.some((i) => i.field === 'points')) return 'graphic.placeholder.points';
    if (modifierOf(list, sidc, 'sector1')) {
      try {
        sector1Figure(library, sidc);
      } catch {
        return 'symbol.placeholder.modifier';
      }
    }
    return undefined;
  };

  const make = (config: GraphicToDraw): GraphicDrawing => {
    const { sidc } = config;
    const issues = validateGraphic(list, config);
    const k = 1 / mmPerUnit(config);
    const points = config.points.map((p) => ({ x: p.x * k, y: p.y * k }));
    let reason = refusal(config, issues);
    if (!reason) {
      try {
        return { issues, state: 'drawn', ...drawGraphic(list, library, { ...config, points }) };
      } catch (e) {
        console.error('Graphic not drawn:', e);
        reason = 'symbol.placeholder.failed';
      }
    }
    const name = list.entity(sidc.symbolSet, sidc.entity)?.name;
    const [o] = points as [{ x: number; y: number }];
    const [xs, ys] = [points.map((p) => p.x - o.x), points.map((p) => p.y - o.y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return {
      issues,
      state: 'placeholder',
      code: `${sidc.symbolSet} ${sidc.entity}`,
      ...(name === undefined ? {} : { name }),
      reason,
      bounds: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y },
    };
  };

  return {
    drawing(config) {
      const { sidc, modifiers, points, labelMm, tactical, smooth, textTop } = config;
      const [o] = points;
      const key = JSON.stringify([
        sidcToString(sidc),
        Object.entries(modifiers).sort(([a], [b]) => (a < b ? -1 : 1)),
        labelMm ?? DEFAULT_LABEL_MM,
        tactical ?? false,
        smooth ?? false,
        textTop ?? false,
        // Only the shape counts, so a graphic that is moved or copied keeps its drawing.
        points.map((p) => [Math.round((p.x - (o?.x ?? 0)) * 1e4), Math.round((p.y - (o?.y ?? 0)) * 1e4)]),
      ]);
      let drawing = cache.get(key);
      if (drawing) cache.delete(key);
      else drawing = make(config);
      cache.set(key, drawing);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
      return drawing;
    },
  };
}
