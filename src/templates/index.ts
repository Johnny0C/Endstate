// Built-in sheet templates. The planning sheet is data (decision 3): the owner edits the JSON file.
// Both are validated with the template rules when the factory uses them.
import type { SheetTemplate } from '../model/template';
import planningSheetJson from './sheet-template.default.json';

/** The raw JSON as shipped. Validated by the factory before use (sheet-template.md §5). */
export const PLANNING_SHEET_TEMPLATE: unknown = planningSheetJson;

/** A template with no blocks: the page sketch is the whole page (sheet-template.md §4, rule 8). */
export const BLANK_CANVAS_TEMPLATE: SheetTemplate = {
  format: 'nato-sketch-sheet-template',
  formatVersion: 1,
  id: 'blank-canvas',
  nameKey: 'template.blankCanvas.name',
  marginsMm: { top: 0, right: 0, bottom: 0, left: 0 },
  labels: {},
};
