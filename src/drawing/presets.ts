// Drawing colours and the default style for new drawing objects (plan 3, choice 6).
// These are general drawing colours, NOT APP-6 affiliation colours: symbols and tactical graphics
// always use the standard's colours (decision 13).
export const COLOR_PRESETS = [
  { key: 'black', color: '#000000' },
  { key: 'white', color: '#FFFFFF' },
  { key: 'grey', color: '#808080' },
  { key: 'blue', color: '#0070C0' },
  { key: 'red', color: '#D00000' },
  { key: 'green', color: '#008A3E' },
  { key: 'yellow', color: '#E6B800' },
  { key: 'purple', color: '#7F3F98' },
] as const;

export type Dash = 'solid' | 'dashed' | 'dotted';
export type FontFamily = 'Roboto' | 'Open Sans' | 'Arimo';

export type ArrowKind = 'none' | 'open' | 'filled';
export interface Arrows {
  start: ArrowKind;
  end: ArrowKind;
}
export interface LineStyle {
  color: string;
  widthMm: number;
  dash: Dash;
}

/**
 * The style new objects get, set in the Properties panel while a drawing tool is picked. View state:
 * remembered while the project is open, never undoable. Transparency is a colour's alpha (#RRGGBBAA).
 */
export interface DrawStyle {
  /** Lines, and the borders of closed shapes. */
  stroke: LineStyle;
  /** Rectangles, circles, ellipses and polygons: whether they get a border, and their fill. */
  shapeBorder: boolean;
  shapeFill?: { color: string } | undefined;
  /** The filled-area tool: always filled, with or without a border. */
  fill: { color: string };
  areaBorder: boolean;
  /** Arrowheads: `line` for the line and polyline tools, `arrow` for the arrow tool. */
  arrows: { line: Arrows; arrow: Arrows };
  /** Degrees of bend for the line and the arrow tool (decision 50); 0 = straight. */
  bend: { line: number; arrow: number };
  font: {
    family: FontFamily;
    sizePt: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    align: 'left' | 'center' | 'right';
  };
  textColor: string;
  /** Optional text background: a box with a fill, a border or both. */
  textBox: { fill?: { color: string } | undefined; stroke?: LineStyle | undefined };
}

export const DEFAULT_STYLE: DrawStyle = {
  stroke: { color: '#000000', widthMm: 0.5, dash: 'solid' },
  shapeBorder: true,
  // Blue at 40 % opacity: the area stays see-through over what lies under it.
  fill: { color: '#0070C066' },
  areaBorder: false,
  arrows: { line: { start: 'none', end: 'none' }, arrow: { start: 'none', end: 'filled' } },
  bend: { line: 0, arrow: 0 },
  font: { family: 'Roboto', sizePt: 12, bold: false, italic: false, underline: false, align: 'left' },
  textColor: '#000000',
  textBox: {},
};

/** Text annotation fonts. Arimo is shown as Arial, whose metric-compatible stand-in it is. */
export const FONT_FAMILIES: readonly { family: FontFamily; label: string }[] = [
  { family: 'Roboto', label: 'Roboto' },
  { family: 'Open Sans', label: 'Open Sans' },
  { family: 'Arimo', label: 'Arial' },
];
