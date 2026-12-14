// Zoom for the sheet (plan stage 2.4): Fit, or a preset level with scrollbars. 100% shows the
// paper at its real size on a standard 96 dpi screen. Free pan and wheel zoom come in Phase 3.
export const PX_PER_MM = 96 / 25.4;
export const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4] as const;
export type Zoom = 'fit' | (typeof ZOOM_PRESETS)[number];

/** Room left around the paper when it is fitted, in CSS px. */
export const FIT_PADDING_PX = 24;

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

export function parseZoom(value: string): Zoom {
  const n = Number(value);
  return (ZOOM_PRESETS as readonly number[]).includes(n) ? (n as Zoom) : 'fit';
}
