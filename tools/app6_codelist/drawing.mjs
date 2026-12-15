// Applies the verdicts on the drawings (data/app6e-v1/drawing-review.json, decision 28).

/** How a code is rendered after its drawing was compared with the standard's picture. */
export function withVerdict(render, verdict) {
  // Verdicts are about milsymbol's drawings; any other code has none to judge.
  if (render.engine !== 'milsymbol') return render;
  if (verdict === 'different') return { engine: 'placeholder', reason: 'drawing-differs' };
  return verdict === 'same' ? { ...render, checked: true } : render;
}

/** Refuses a verdict file that does not fit: another library version, unknown codes or verdicts. */
export function checkReview(review, library, knownKeys) {
  if (review.library !== library) {
    throw new Error(`drawing-review.json is about ${review.library}, but the app uses ${library}: compare again`);
  }
  for (const [key, verdict] of Object.entries(review.codes)) {
    if (!knownKeys.has(key)) throw new Error(`drawing-review.json has an unknown code ${key}`);
    if (!['same', 'different', 'unsure'].includes(verdict)) throw new Error(`Unknown verdict for ${key}: ${verdict}`);
  }
}
