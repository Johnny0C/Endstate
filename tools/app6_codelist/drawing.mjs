// Applies the verdicts on the drawings (data/app6e-v1/drawing-review.json, decisions 28 and 35).
import { drawingId } from '../app6_compare/review.mjs';

/**
 * How a code is rendered after its drawing was compared with the standard's picture.
 * `own`: our own drawing for a code whose library drawing is different, and the verdict on it, if any.
 */
export function withVerdict(render, verdict, own) {
  // The library does not know the code, or by another name; ours is used once it is approved (stage 9.4).
  if (own?.drawing?.missing) return withOwn(own);
  // Verdicts are about milsymbol's drawings; any other code has none to judge.
  if (render.engine !== 'milsymbol') return render;
  const given = verdictOn(own);
  // Only the lines differ (decision 37): the library's drawing stays until ours is approved.
  if (own?.drawing?.refines && given === 'same') return { engine: 'own', checked: true };
  if (verdict === 'different') {
    if (!own?.drawing) return { engine: 'placeholder', reason: 'drawing-differs' };
    return withOwn(own);
  }
  return verdict === 'same' ? { ...render, checked: true } : render;
}

/** A verdict holds only for the drawing it was given for: a changed one must be approved again. */
const verdictOn = (own) =>
  own?.drawing && own.review?.drawing === drawingId(own.drawing) ? own.review.verdict : undefined;

function withOwn(own) {
  const given = verdictOn(own);
  if (given === 'same') return { engine: 'own', checked: true };
  return { engine: 'placeholder', reason: given === 'different' ? 'drawing-differs' : 'own-drawing-waiting' };
}

/** A sector modifier: the library's sign stays until ours is approved (stage 9.4). */
export const withModifierVerdict = (render, own) =>
  verdictOn(own) === 'same' ? { engine: 'own', checked: true } : render;

/** What a verdict on the colour of civilians is about: the option of the library, not a drawing. */
export const CIVILIANS = { civilianColor: false };
/** The frames that are pink in the library; a hostile one is red already. */
export const CIVILIAN_FRAMES = ['0', '1', '2', '3', '4'].map((identity) => `frame/${identity}/11`);
export const civiliansApproved = (amplifiers = {}) =>
  CIVILIAN_FRAMES.every((k) => verdictOn({ drawing: CIVILIANS, review: amplifiers[k] }) === 'same');

/** The restricted target and no strike signs, by their key on the review page: used once both are approved. */
export const TARGET_SIGNS = { 'context/3/20': '3', 'context/4/20': '4' };
export const targetSignsApproved = (amplifiers = {}, signs) =>
  Object.entries(TARGET_SIGNS).every(([k, sign]) => verdictOn({ drawing: signs[sign], review: amplifiers[k] }) === 'same');

/**
 * The same for a line or area (decision 47). `corrected`: the library draws it unlike the standard or not at
 * all, and ours waits for approval. (Ours count as engine "mil-sym-ts" too: the app decides which lines are whose.) That a verdict is about the drawing as it is now is checked by a test in the app
 * (src/symbols/graphicReview.test.ts), because only the app can make the drawing.
 */
export function withGraphicVerdict(render, verdict, corrected) {
  if (render.engine !== 'mil-sym-ts' && !corrected) return render;
  if (verdict === 'different') return { engine: 'placeholder', reason: 'drawing-differs' };
  if (verdict === 'same') return { engine: 'mil-sym-ts', checked: true };
  return corrected ? { engine: 'placeholder', reason: 'own-drawing-waiting' } : render;
}

/** Refuses a verdict file that does not fit: another library version, unknown codes or verdicts. */
export function checkReview(review, library, knownKeys) {
  if (review.library !== library) {
    throw new Error(`drawing-review.json is about ${review.library}, but the app uses ${library}: compare again`);
  }
  const given = [
    ...Object.entries(review.codes),
    ...Object.entries({ ...review.own, ...review.graphics }).map(([k, v]) => [k, v.verdict]),
  ];
  for (const [key, verdict] of given) {
    if (!knownKeys.has(key)) throw new Error(`drawing-review.json has an unknown code ${key}`);
    if (!['same', 'different', 'unsure'].includes(verdict)) throw new Error(`Unknown verdict for ${key}: ${verdict}`);
  }
}

/** Refuses our own drawings for another library, and those for codes not judged different, unless marked `refines` or `missing`. */
export function checkOwn(own, library, review) {
  if (own.library !== library) {
    throw new Error(`own-drawings.json is made for ${own.library}, but the app uses ${library}`);
  }
  for (const [key, drawing] of Object.entries(own.drawings)) {
    if (!drawing.refines && !drawing.missing && review.codes[key] !== 'different') throw new Error(`own-drawings.json has ${key}, which is not judged different`);
  }
}
