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

/**
 * The style new objects get. View state: remembered while the project is open, never undoable.
 * Stage 3.4 lets the user change it in the Properties panel.
 */
export interface DrawStyle {
  stroke: { color: string; widthMm: number; dash: Dash };
  /** Used by the filled-area tool. Transparency is the colour's alpha (#RRGGBBAA). */
  fill: { color: string };
  font: {
    family: FontFamily;
    sizePt: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    align: 'left' | 'center' | 'right';
  };
  textColor: string;
}

export const DEFAULT_STYLE: DrawStyle = {
  stroke: { color: '#000000', widthMm: 0.5, dash: 'solid' },
  // Blue at 40 % opacity: the area stays see-through over what lies under it.
  fill: { color: '#0070C066' },
  font: { family: 'Roboto', sizePt: 12, bold: false, italic: false, underline: false, align: 'left' },
  textColor: '#000000',
};
