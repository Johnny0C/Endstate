// The sheet layout engine (plan stage 2.4, sheet-template.md §2). Pure: from the template, the
// project's divider sizes and the paper it computes, in mm, where every block and divider goes.
// Fractions are shares of the space inside the margins. A block never gets less than its minMm
// along a split's axis, unless the paper itself is too small for all minimums together.
import type { BlockNode, LayoutNode, SheetTemplate, SplitNode } from '../model/template';
import { minSizeMm, splitSizeProblem } from '../model/template';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Width of the strip that holds a "left-vertical" label, in mm on A4; it grows with the text (textScale.ts). */
export const LABEL_STRIP_MM = 6;

export interface BlockBox {
  block: BlockNode;
  rect: Rect;
}

export interface SplitBox {
  split: SplitNode;
  rect: Rect;
  /** The fractions used: the project's own sizes if valid, else the template's. */
  fractions: number[];
  /** Each child's size in mm along the split's axis, after minimum sizes are applied. */
  sizesMm: number[];
  /** Each child's minimum size in mm along the axis. */
  minsMm: number[];
  /** True when the minimums together do not fit; the sizes are then shrunk proportionally. */
  tooSmall: boolean;
}

export interface DividerBox {
  splitId: string;
  /** The divider lies between child `index` and child `index + 1`. */
  index: number;
  direction: SplitNode['direction'];
  /** For a row split: x of a vertical line; for a column split: y of a horizontal line. */
  at: number;
  /** The line's extent across the split. */
  from: number;
  to: number;
}

export interface SheetLayout {
  /** The space inside the margins. */
  inner: Rect;
  blocks: BlockBox[];
  splits: SplitBox[];
  dividers: DividerBox[];
}

/**
 * Child sizes along one axis. Children whose share would fall below their minimum get the
 * minimum; the rest is shared among the others by their fractions (repeated until stable).
 * If the minimums alone do not fit, every child gets its minimum scaled down to fit.
 */
export function resolveSizes(
  fractions: readonly number[],
  mins: readonly number[],
  length: number,
): { sizes: number[]; tooSmall: boolean } {
  const n = fractions.length;
  const minSum = mins.reduce((a, b) => a + b, 0);
  if (minSum > length) {
    const k = minSum > 0 ? length / minSum : 0;
    return { sizes: mins.map((m) => m * k), tooSmall: true };
  }
  const fixed = new Array<boolean>(n).fill(false);
  const sizes = new Array<number>(n).fill(0);
  for (;;) {
    let remaining = length;
    let share = 0;
    for (let i = 0; i < n; i++) {
      if (fixed[i]) remaining -= mins[i] ?? 0;
      else share += fractions[i] ?? 0;
    }
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (fixed[i]) {
        sizes[i] = mins[i] ?? 0;
        continue;
      }
      sizes[i] = share > 0 ? ((fractions[i] ?? 0) / share) * remaining : 0;
    }
    for (let i = 0; i < n; i++) {
      if (!fixed[i] && (sizes[i] ?? 0) < (mins[i] ?? 0)) {
        fixed[i] = true;
        changed = true;
      }
    }
    if (!changed) return { sizes, tooSmall: false };
  }
}

/** The fractions in force for a split: the project's sizes when they are valid, else the template's. */
export function fractionsFor(split: SplitNode, splitSizes: Readonly<Record<string, number[]>>): number[] {
  const own = splitSizes[split.id];
  if (own && !splitSizeProblem(own, split.children.length)) return own;
  return split.sizes;
}

export function layoutSheet(
  template: Pick<SheetTemplate, 'root' | 'marginsMm'>,
  splitSizes: Readonly<Record<string, number[]>>,
  page: { w: number; h: number },
): SheetLayout {
  const m = template.marginsMm;
  const inner: Rect = {
    x: m.left,
    y: m.top,
    w: Math.max(0, page.w - m.left - m.right),
    h: Math.max(0, page.h - m.top - m.bottom),
  };
  const out: SheetLayout = { inner, blocks: [], splits: [], dividers: [] };
  if (template.root) place(template.root, inner, splitSizes, out);
  return out;
}

function place(
  node: LayoutNode,
  rect: Rect,
  splitSizes: Readonly<Record<string, number[]>>,
  out: SheetLayout,
) {
  if (node.type === 'block') {
    out.blocks.push({ block: node, rect });
    return;
  }
  const row = node.direction === 'row';
  const fractions = fractionsFor(node, splitSizes);
  const minsMm = node.children.map((c) => (row ? minSizeMm(c).w : minSizeMm(c).h));
  const { sizes, tooSmall } = resolveSizes(fractions, minsMm, row ? rect.w : rect.h);
  out.splits.push({ split: node, rect, fractions, sizesMm: sizes, minsMm, tooSmall });
  let offset = row ? rect.x : rect.y;
  node.children.forEach((child, i) => {
    const size = sizes[i] ?? 0;
    const childRect = row
      ? { x: offset, y: rect.y, w: size, h: rect.h }
      : { x: rect.x, y: offset, w: rect.w, h: size };
    if (i > 0) {
      out.dividers.push({
        splitId: node.id,
        index: i - 1,
        direction: node.direction,
        at: offset,
        from: row ? rect.y : rect.x,
        to: row ? rect.y + rect.h : rect.x + rect.w,
      });
    }
    place(child, childRect, splitSizes, out);
    offset += size;
  });
}

/**
 * Moves divider `index` of a split by `deltaMm` (positive = right or down). Only the two children
 * beside it change, and each stays at or above its minimum. Returns the new fractions, which
 * always sum to 1. `sizesMm` and `minsMm` are the split's current values from the layout.
 */
export function dragDivider(
  sizesMm: readonly number[],
  minsMm: readonly number[],
  index: number,
  deltaMm: number,
): number[] {
  const sizes = [...sizesMm];
  const a = sizes[index];
  const b = sizes[index + 1];
  if (a === undefined || b === undefined) throw new RangeError(`No divider ${index}`);
  const lo = (minsMm[index] ?? 0) - a; // most it may move left/up
  const hi = b - (minsMm[index + 1] ?? 0); // most it may move right/down
  const delta = lo > hi ? 0 : Math.min(hi, Math.max(lo, deltaMm));
  sizes[index] = a + delta;
  sizes[index + 1] = b - delta;
  const total = sizes.reduce((x, y) => x + y, 0);
  if (!(total > 0)) return sizesMm.map(() => 1 / sizesMm.length);
  return sizes.map((s) => s / total);
}

/**
 * Where a block's content goes: its rect minus the label strip of a left-vertical label. `scale` is
 * the sheet's text scale (textScale.ts): a larger label needs a wider strip.
 */
export function contentRect(block: BlockNode, rect: Rect, scale = 1): Rect {
  if (block.labelPosition !== 'left-vertical') return rect;
  const strip = Math.min(LABEL_STRIP_MM * scale, rect.w);
  return { x: rect.x + strip, y: rect.y, w: rect.w - strip, h: rect.h };
}
