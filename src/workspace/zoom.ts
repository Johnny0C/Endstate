// Zoom for the sheet and sketch views: Fit, a preset, or any level set with the mouse wheel
// (decision 26). 100% shows the paper at its real size on a standard 96 dpi screen.
export const PX_PER_MM = 96 / 25.4;
export const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4] as const;
/** The range the wheel can reach: 10% to 800%. */
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 8;
export type Zoom = 'fit' | number;

/** Room left around the paper when it is fitted, in CSS px. */
export const FIT_PADDING_PX = 24;

export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** The zoom factor at which the page fits the view; never above 4 (400%), never zero. */
export function fitZoom(page: { w: number; h: number }, view: { w: number; h: number }): number {
  const w = Math.max(1, view.w - 2 * FIT_PADDING_PX);
  const h = Math.max(1, view.h - 2 * FIT_PADDING_PX);
  const z = Math.min(w / (page.w * PX_PER_MM), h / (page.h * PX_PER_MM));
  return Math.min(4, Math.max(0.01, z));
}

export function zoomFactor(
  zoom: Zoom,
  page: { w: number; h: number },
  view: { w: number; h: number },
): number {
  return zoom === 'fit' ? fitZoom(page, view) : zoom;
}

/** "fit", or a level in range; anything else is Fit. */
export function parseZoom(value: string): Zoom {
  const n = Number(value);
  return value !== 'fit' && Number.isFinite(n) && n >= ZOOM_MIN && n <= ZOOM_MAX ? n : 'fit';
}

/** Pixels of wheel movement per "line" when the browser reports lines (deltaMode 1). */
const LINE_PX = 16;
/** How fast the wheel zooms: one notch (about 100 px) is about 16%. */
const WHEEL_RATE = 0.0015;

/** The zoom after a wheel movement: wheel towards you (positive delta) zooms out. Clamped. */
export function wheelZoom(factor: number, deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * LINE_PX : deltaY;
  return clampZoom(factor * Math.exp(-px * WHEEL_RATE));
}
