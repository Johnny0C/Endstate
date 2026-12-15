// Applies the verdicts on the drawings (data/app6e-v1/drawing-review.json, decisions 28 and 35).
import { drawingId } from '../app6_compare/review.mjs';

/**
 * How a code is rendered after its drawing was compared with the standard's picture.
 * `own`: our own drawing for a code whose library drawing is different, and the verdict on it, if any.
 */
export function withVerdict(render, verdict, own) {
  // Verdicts are about milsymbol's drawings; any other code has none to judge.
  if (render.engine !== 'milsymbol') return render;
  if (verdict === 'different') {
    if (!own?.drawing) return { engine: 'placeholder', reason: 'drawing-differs' };
    // A verdict holds only for the drawing it was given for: a changed one must be approved again.
    const given = own.review?.drawing === drawingId(own.drawing) ? own.review.verdict : undefined;
    if (given === 'same') return { engine: 'own', checked: true };
    return { engine: 'placeholder', reason: given === 'different' ? 'drawing-differs' : 'own-drawing-waiting' };
  }
  return verdict === 'same' ? { ...render, checked: true } : render;
}

/** Refuses a verdict file that does not fit: another library version, unknown codes or verdicts. */
export function checkReview(review, library, knownKeys) {
  if (review.library !== library) {
    throw new Error(`drawing-review.json is about ${review.library}, but the app uses ${library}: compare again`);
  }
  const given = [...Object.entries(review.codes), ...Object.entries(review.own ?? {}).map(([k, v]) => [k, v.verdict])];
  for (const [key, verdict] of given) {
    if (!knownKeys.has(key)) throw new Error(`drawing-review.json has an unknown code ${key}`);
    if (!['same', 'different', 'unsure'].includes(verdict)) throw new Error(`Unknown verdict for ${key}: ${verdict}`);
  }
}

/** Refuses our own drawings when they are not for codes that were judged different, or for another library. */
export function checkOwn(own, library, review) {
  if (own.library !== library) {
    throw new Error(`own-drawings.json is made for ${own.library}, but the app uses ${library}`);
  }
  for (const key of Object.keys(own.drawings)) {
    if (review.codes[key] !== 'different') throw new Error(`own-drawings.json has ${key}, which is not judged different`);
  }
}
