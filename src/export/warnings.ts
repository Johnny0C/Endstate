// What the export dialog says before exporting (stage 8.4): symbols, lines and areas that break a rule
// of the standard (their orange mark is left out of exports, decision 70), placeholders (printed as
// placeholders, decision 12), and tasks the table has no room for (left out, as on screen). Only what
// the export shows counts: the target's sketches, without hidden objects and hidden layers.
import { drawOrder } from '../canvas/render';
import { fontBox, measureText } from '../canvas/measure';
import type { Project, SketchObject } from '../model/schema';
import { graphicEngineState } from '../symbols/useGraphicEngine';
import { symbolEngineState } from '../symbols/useSymbolEngine';
import { layoutSheetPicture } from './pictureLayout';
import { prepare, sketchesOf, type ExportTarget } from './svgExport';

export interface ExportWarnings {
  /** Symbols, lines and areas that break a rule, and the names of the sketches they are in. */
  invalid: number;
  invalidIn: string[];
  /** Symbols, lines and areas drawn as the "Symbol not available" placeholder. */
  placeholders: number;
  /** Tasks left out of the table on the sheet. */
  missingTasks: number;
}

/** How an object is drawn: whether it breaks a rule and whether it is a placeholder. */
export type Judge = (o: SketchObject) => { invalid: boolean; placeholder: boolean } | undefined;

/** The warnings for exporting `targets`. Pure: `judge` and `missingTasks` come from the engines. */
export function countWarnings(
  project: Project,
  targets: readonly ExportTarget[],
  judge: Judge,
  missingTasks: number,
): ExportWarnings {
  const sketches = new Map(targets.flatMap((t) => sketchesOf(project, t)).map((s) => [s.id, s]));
  const out: ExportWarnings = { invalid: 0, invalidIn: [], placeholders: 0, missingTasks };
  for (const sketch of sketches.values()) {
    let invalidHere = false;
    for (const group of drawOrder(sketch)) {
      for (const o of group.objects) {
        const j = judge(o);
        if (!j) continue;
        if (j.invalid) {
          out.invalid++;
          invalidHere = true;
        }
        if (j.placeholder) out.placeholders++;
      }
    }
    if (invalidHere) out.invalidIn.push(sketch.name);
  }
  return out;
}

/** The warnings, after loading the engines the target's sketches need. */
export async function exportWarnings(
  project: Project,
  targets: readonly ExportTarget[],
): Promise<ExportWarnings> {
  await prepare(targets.flatMap((t) => sketchesOf(project, t)));
  const symbols = symbolEngineState();
  const graphics = graphicEngineState();
  const judge: Judge = (o) => {
    if (o.kind === 'symbol' && symbols.status === 'ready') {
      const d = symbols.engine.drawing(o);
      return { invalid: d.issues.length > 0, placeholder: d.state === 'placeholder' };
    }
    if (o.kind === 'tacticalGraphic' && graphics.status === 'ready') {
      const d = graphics.engine.drawing(o);
      return { invalid: d.issues.length > 0, placeholder: d.state === 'placeholder' };
    }
    return undefined;
  };
  const sheet = targets.some((t) => t.kind === 'sheet');
  const missing = sheet ? layoutSheetPicture(project, measureText, fontBox).missingTasks : 0;
  return countWarnings(project, targets, judge, missing);
}
