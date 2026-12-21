// Sketch frame geometry (sheet-template.md §3), pure so it is unit-tested. All values are mm,
// with frame x/y measured from the sketch area's content rectangle (layout.ts contentRect()).
import { t } from '../i18n/t';
import { pageSizeMm } from '../model/paper';
import type { Project, Sketch } from '../model/schema';
import { contentRect, layoutSheet, type Rect } from './layout';
import { textScale } from './textScale';

/** A new frame's size when the area has room for it. */
export const DEFAULT_FRAME_MM = { w: 100, h: 70 } as const;
/** No frame side gets smaller than this by dragging a handle (the custom paper minimum). */
export const MIN_FRAME_MM = 10;
/** With no free place left, a new frame goes this far right and down per frame already there. */
const CASCADE_MM = 5;
/** Room between a new frame and the frames beside it. */
const FRAME_GAP_MM = 5;
/** Less than this past the area's edge is rounding, not clipping. */
const EPS_MM = 0.01;

export interface Size {
  w: number;
  h: number;
}

/** The sketch area's content rectangle on the page (mm), or undefined if the sheet has none. */
export function sketchAreaRect(project: Project): Rect | undefined {
  // A blank canvas has no blocks: its sketch area is the whole page (decision 21).
  if (project.mode === 'blankCanvas') {
    const page = pageSizeMm(project.paper);
    return { x: 0, y: 0, w: page.w, h: page.h };
  }
  const page = pageSizeMm(project.paper);
  const layout = layoutSheet(project.sheet.template, project.sheet.splitSizes, page);
  const placed = layout.blocks.find((b) => b.block.kind === 'sketchArea');
  return placed && contentRect(placed.block, placed.rect, textScale(page));
}

/**
 * Where a new frame goes: the default size, made smaller to fit the area (never below the
 * minimum), in the first free place from left to right, then down (stage 9.7). When none is free, it is
 * cascaded from the top-left by the number of frames already there.
 */
export function newFrameRect(area: Size, frames: readonly Rect[]): Rect {
  const w = Math.max(MIN_FRAME_MM, Math.min(DEFAULT_FRAME_MM.w, area.w));
  const h = Math.max(MIN_FRAME_MM, Math.min(DEFAULT_FRAME_MM.h, area.h));
  const xs = [0, ...frames.map((f) => f.x + f.w + FRAME_GAP_MM)].sort((a, b) => a - b);
  const ys = [0, ...frames.map((f) => f.y + f.h + FRAME_GAP_MM)].sort((a, b) => a - b);
  for (const y of ys)
    for (const x of xs) {
      const fits = x >= 0 && y >= 0 && x + w <= area.w + EPS_MM && y + h <= area.h + EPS_MM;
      const free = frames.every((f) => x >= f.x + f.w || f.x >= x + w || y >= f.y + f.h || f.y >= y + h);
      if (fits && free) return { x, y, w, h };
    }
  const step = CASCADE_MM * frames.length;
  return {
    x: Math.max(0, Math.min(step, area.w - w)),
    y: Math.max(0, Math.min(step, area.h - h)),
    w,
    h,
  };
}

/**
 * Where a copy of a sketch goes: at its own size (1:1), cascaded from the original's frame (or from
 * the top-left for a whole-page sketch) past frames already at that spot. It stays inside the area
 * where it fits; one bigger than the area is clipped and flagged, like any frame.
 */
export function copyFrameRect(area: Size, size: Size, from: Rect | undefined, frames: readonly Rect[]): Rect {
  const at = (n: number): Rect => ({
    x: Math.max(0, Math.min((from?.x ?? 0) + CASCADE_MM * n, area.w - size.w)),
    y: Math.max(0, Math.min((from?.y ?? 0) + CASCADE_MM * n, area.h - size.h)),
    w: size.w,
    h: size.h,
  });
  const first = from ? 1 : 0;
  for (let n = first; n <= first + frames.length; n++) {
    const r = at(n);
    if (!frames.some((f) => Math.abs(f.x - r.x) < 1 && Math.abs(f.y - r.y) < 1)) return r;
  }
  return at(first); // No room to cascade: on top of the others.
}

/** True when part of the frame lies outside the area, so the sheet shows it cut off. */
export function isClipped(frame: Rect, area: Size): boolean {
  return (
    frame.x < -EPS_MM ||
    frame.y < -EPS_MM ||
    frame.x + frame.w > area.w + EPS_MM ||
    frame.y + frame.h > area.h + EPS_MM
  );
}

/**
 * The part of a frame that the sheet shows, in mm on the page (`area` is the sketch area's rectangle
 * on the page), or undefined when the frame lies wholly outside the area.
 */
export function visibleFrameRect(frame: Rect, area: Rect): Rect | undefined {
  const x = Math.max(0, frame.x);
  const y = Math.max(0, frame.y);
  const w = Math.min(area.w, frame.x + frame.w) - x;
  const h = Math.min(area.h, frame.y + frame.h) - y;
  if (w <= EPS_MM || h <= EPS_MM) return undefined;
  return { x: area.x + x, y: area.y + y, w, h };
}

/** Keeps `v` in [lo, hi], but never pulls it past where it started (`start`). */
function clampFrom(v: number, lo: number, hi: number, start: number): number {
  return Math.min(Math.max(hi, start), Math.max(Math.min(lo, start), v));
}

/**
 * Moves a frame by a drag. It stays inside the area; a frame that was already partly outside (it
 * is clipped) may stay where it was, so a small drag never makes it jump.
 */
export function moveFrame(start: Rect, dx: number, dy: number, area: Size): Rect {
  return {
    ...start,
    x: clampFrom(start.x + dx, 0, area.w - start.w, start.x),
    y: clampFrom(start.y + dy, 0, area.h - start.h, start.y),
  };
}

/** A resize handle: which edges it moves. */
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * Resizes a frame by dragging a handle. Each side stays at least MIN_FRAME_MM, and a moved edge
 * stays inside the area (unless it started outside, as in moveFrame). The opposite edge stays put.
 */
export function resizeFrame(start: Rect, handle: Handle, dx: number, dy: number, area: Size): Rect {
  let { x, y, w, h } = start;
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  if (handle.includes('e')) {
    w = clampFrom(right + dx, start.x + MIN_FRAME_MM, area.w, right) - start.x;
  }
  if (handle.includes('w')) {
    x = clampFrom(start.x + dx, 0, right - MIN_FRAME_MM, start.x);
    w = right - x;
  }
  if (handle.includes('s')) {
    h = clampFrom(bottom + dy, start.y + MIN_FRAME_MM, area.h, bottom) - start.y;
  }
  if (handle.startsWith('n')) {
    y = clampFrom(start.y + dy, 0, bottom - MIN_FRAME_MM, start.y);
    h = bottom - y;
  }
  return { x, y, w, h };
}

/** "Sketch n" with the lowest n that no sketch of the project is called yet. */
export function nextSketchName(sketches: readonly Pick<Sketch, 'name'>[]): string {
  const taken = new Set(sketches.map((s) => s.name));
  for (let n = 1; ; n++) {
    const name = t('sketch.defaultName', { n });
    if (!taken.has(name)) return name;
  }
}

/** "{name} copy", or "{name} copy 2" and up when that is taken. */
export function copySketchName(sketches: readonly Pick<Sketch, 'name'>[], name: string): string {
  const taken = new Set(sketches.map((s) => s.name));
  const first = t('sketch.copyName', { name });
  if (!taken.has(first)) return first;
  for (let n = 2; ; n++) {
    const next = t('sketch.copyNameN', { name, n });
    if (!taken.has(next)) return next;
  }
}
