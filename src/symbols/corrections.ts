// Corrections to the library's drawings, so that they match the pictures in the standard (decisions 32,
// 35 and 36). The frame and labels stay as they are.
// - icon-fit.json: the right icon at another size or place. Measured by tools/app6_compare.
// - own-drawings.json: a wrong drawing, corrected or drawn anew by us.
// - own-modifiers.json: the same for a sector modifier (stage 9.4).
import type { DrawInstruction, SymbolColors } from 'milsymbol';
import fitData from '../../data/app6e-v1/icon-fit.json';
import ownModifierData from '../../data/app6e-v1/own-modifiers.json';
import ownData from '../../data/app6e-v1/own-drawings.json';

/** Scaled around the middle of the octagon (100, 100), then moved; in drawing units. */
export interface IconFit {
  scale: number;
  dx: number;
  dy: number;
  /** It stays in the octagon's main sector, so it keeps its size when a modifier is added. */
  main?: boolean;
}

interface Look {
  fill?: boolean;
  /** Line width; missing = no line. */
  stroke?: number;
  /** Only where the standard gives the symbol a colour of its own. */
  color?: string;
}
type OwnPart = Look &
  (
    | { d: string }
    | { circle: [cx: number, cy: number, r: number] }
    | { text: string; at: [number, number]; size: number }
  );
/** A change to one shape or text of the library's icon. `to`: the new one; null removes it. */
type IconEdit = { d: string; to?: string | null; fill?: boolean } | { text: string; to: string | null; size?: number };

export type OwnDrawing = {
  /** The library has the right symbol, but lines that follow the frame: its drawing stays until ours is approved. */
  refines?: boolean;
  /** The library does not know the code, or names it otherwise, so it was a placeholder. */
  missing?: boolean;
  /** The space it takes; only for control measures, which have no frame. */
  box?: [x1: number, y1: number, x2: number, y2: number];
} & ({ parts: OwnPart[] } | { edit: IconEdit[] });

export const iconFits = fitData.fits as Readonly<Record<string, IconFit>>;
export const ownDrawings = ownData.drawings as unknown as Readonly<Record<string, OwnDrawing>>;
/** By symbol set / sector / code, e.g. "10/1/47". */
export const ownModifiers = ownModifierData.modifiers as unknown as Readonly<Record<string, OwnDrawing>>;
/** The restricted target and no strike signs, by context. They always have their own colours. */
export const targetSigns = ownModifierData.targetSigns as unknown as Readonly<
  Record<'3' | '4', { parts: OwnPart[] }>
>;
/** The library version that the corrections were made for. */
export const correctedLibraries = [fitData.library, ownData.library, ownModifierData.library];

type Instructions = DrawInstruction | Instructions[];
/** Thinnest line of a scaled icon: the standard's thin lines are about this wide. */
const MIN_STROKE = 2;

/** Changes a copy of every shape and text, at any depth. `null` removes it. */
function mapLeaves(
  x: Instructions,
  change: (leaf: DrawInstruction) => DrawInstruction | null,
): Instructions | null {
  if (Array.isArray(x)) return x.map((y) => mapLeaves(y, change)).filter((y) => y !== null);
  if ('draw' in x) return { ...x, draw: mapLeaves(x.draw as Instructions, change) as DrawInstruction[] };
  return change({ ...x });
}

/** The icon at the standard's size and place, with lines that stay wide enough to print. */
export function fitted(icon: Instructions, { scale, dx, dy }: IconFit): DrawInstruction {
  const thick = mapLeaves(icon, (leaf) => {
    if (!('stroke' in leaf) || !leaf.stroke) return leaf;
    const width = leaf.strokewidth ?? 3;
    return { ...leaf, strokewidth: Math.max(width, Math.min(width, MIN_STROKE) / scale) };
  });
  return {
    type: 'translate',
    x: 100 - 100 * scale + dx,
    y: 100 - 100 * scale + dy,
    draw: [{ type: 'scale', factor: scale, draw: [thick as DrawInstruction] }],
  };
}

/** Our own drawing, made from scratch or from the library's icon. Throws when an edit does not fit. */
export function ownIcon(
  own: OwnDrawing,
  icon: Instructions,
  color: string,
  fontfamily: string,
): Instructions {
  if ('parts' in own) {
    return own.parts.map((p): DrawInstruction => {
      const ink = p.color ?? color;
      const look = {
        fill: p.fill ? ink : (false as const),
        stroke: p.stroke ? ink : (false as const),
        ...(p.stroke ? { strokewidth: p.stroke } : {}),
      };
      if ('d' in p) return { type: 'path', d: p.d, ...look };
      if ('circle' in p) return { type: 'circle', cx: p.circle[0], cy: p.circle[1], r: p.circle[2], ...look };
      return {
        type: 'text',
        text: p.text,
        x: p.at[0],
        y: p.at[1],
        textanchor: 'middle',
        fontsize: p.size,
        fontfamily,
        fontweight: 'bold',
        fill: ink,
        stroke: false,
      };
    });
  }
  const unused = new Set(own.edit);
  const result = mapLeaves(icon, (leaf) => {
    for (const edit of own.edit) {
      if ('d' in edit && leaf.type === 'path' && leaf.d === edit.d) {
        unused.delete(edit);
        if (edit.to === null) return null;
        return { ...leaf, d: edit.to ?? leaf.d, ...(edit.fill ? { fill: color } : {}) };
      }
      if ('text' in edit && leaf.type === 'text' && leaf.text === edit.text) {
        unused.delete(edit);
        if (edit.to === null) return null;
        return { ...leaf, text: edit.to, ...(edit.size ? { fontsize: edit.size } : {}) };
      }
    }
    return leaf;
  });
  if (unused.size || !result) throw new Error('A correction does not match the icon of the library');
  return result;
}

export const iconColor = (colors: SymbolColors, affiliation: string): string =>
  (colors.iconColor as unknown as Record<string, string>)[affiliation] ?? 'black';
