// The scale of a line or area's drawing, apart from the drawing itself so that it costs nothing to load.

/** Drawing units in the height of a label: texts and marks on a line are designed in these. */
export const UNITS_PER_LABEL = 10;

/** Text height (font size) in mm when a graphic does not store one. */
export const DEFAULT_LABEL_MM = 3;

/** Drawing units to mm for a graphic. */
export const mmPerUnit = (o: { labelMm?: number | undefined }) =>
  (o.labelMm ?? DEFAULT_LABEL_MM) / UNITS_PER_LABEL;
