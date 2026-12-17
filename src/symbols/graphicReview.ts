// The example of each line and area that is compared with the standard (decision 47), for the review page
// (tools/app6_compare) and the test that a verdict is about the drawing as it is now. Not part of the app.
import { drawingWaits, type CodeList } from './codelist';
import type { GraphicDrawing, GraphicToDraw } from './graphicEngine';
import { samplePoints } from './graphicSamples';
import { graphicFieldIds, graphicOf, takesEchelon, takesModifier } from './graphics';
import { plainSidc } from './sidc';

const TEXTS: Readonly<Record<string, string>> = {
  T: 'Raven', T1: '2 BDE', T2: 'II CORPS', H: 'INFO', V: 'M1A2', W: '240400ZMAY2026', W1: '250300ZMAY2026',
  X: '500FTAGL', X1: '3000FTAGL', X2: 'GL', X3: 'GL', AM: '1200', AM1: '2800', AM2: '3400', AM3: '5000',
  AN: '290', AN1: '30', AN2: '290', AN3: '30', AN4: '315', AN5: '30', AN6: '315', AN7: '35',
  AP: 'AB1234', Y: '32UMB12341234',
}; // prettier-ignore

/** Smaller where many lines of text have to fit. */
function reviewLabel(entity: string): number {
  const rule = graphicOf(entity)?.rule;
  if (rule === 'axis' || rule === 'rangeSectors') return 2.5;
  return /^(17|2401)/.test(entity) ? 4 : 5;
}

/** An example with every field, the echelon and the modifiers of its template, on a page of 100 x 70 mm. */
export const reviewGraphic = (
  entity: string,
  labelMm = reviewLabel(entity),
): GraphicToDraw => ({
  sidc: {
    ...plainSidc('25', entity),
    ...(takesEchelon(entity) ? { amplifier: '18' } : {}),
    ...(takesModifier(entity, 'sector1') ? { sector1: entity.startsWith('15') ? '04' : '16' } : {}),
    ...(takesModifier(entity, 'sector2') ? { sector2: '03' } : {}),
  },
  modifiers: Object.fromEntries(graphicFieldIds(entity).map((id) => [id, TEXTS[id] ?? id])),
  points: samplePoints(entity),
  labelMm,
});

/** The code list as if every line and area that waits for approval, or was judged different, were in use. */
export const withWaitingDrawings = (list: CodeList): CodeList => ({
  ...list,
  entity(symbolSet, code) {
    const entity = list.entity(symbolSet, code);
    return entity && entity.geometry?.kind !== 'point' && drawingWaits(entity)
      ? { ...entity, render: { engine: 'mil-sym-ts' } }
      : entity;
  },
});

/** What a verdict is about, as text: the drawing, with its numbers rounded to a tenth of a unit. */
export const drawingText = (drawing: GraphicDrawing): string =>
  drawing.state === 'drawn'
    ? JSON.stringify(drawing.parts).replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10 + 0))
    : drawing.reason;
