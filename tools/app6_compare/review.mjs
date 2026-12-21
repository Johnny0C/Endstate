// The verdict file, data/app6e-v1/drawing-review.json.
import crypto from 'node:crypto';
import fs from 'node:fs';

export const VERDICTS = ['same', 'different', 'unsure'];

/** Identifies one version of a drawing of our own: a verdict holds only for the drawing it was given for. */
export const drawingId = (drawing) =>
  crypto.createHash('sha256').update(JSON.stringify(drawing)).digest('hex').slice(0, 12);

/**
 * Saves one verdict (null takes it back), codes in order, one per line. `drawing`: the id of our own
 * drawing that was judged, or `fields`: that of a symbol's text fields, or `graphic`: that of a line or area, or
 * `amplifier`: that of a frame, amplifier or modifier; without them the verdict is about the library's drawing.
 */
export function saveVerdict(file, key, verdict, { own, fields, graphic, amplifier } = {}) {
  const review = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = amplifier ? 'amplifiers' : graphic ? 'graphics' : fields ? 'fields' : own ? 'own' : 'codes';
  const drawing = amplifier ?? graphic ?? fields ?? own;
  review[list] ??= {};
  if (verdict === null) delete review[list][key];
  else review[list][key] = drawing ? { verdict, drawing } : verdict;
  review[list] = Object.fromEntries(Object.entries(review[list]).sort(([a], [b]) => (a < b ? -1 : 1)));
  // Written aside first, so that a crash never leaves half a file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(review, null, 1) + '\n');
  fs.renameSync(`${file}.tmp`, file);
}

/** The verdict for each item on the page: on its text fields, or our own drawing, where it has those. */
export function verdictsFor(review, items) {
  const out = {};
  for (const { key, own, fields, graphic, amplifier } of items) {
    const list = amplifier ? 'amplifiers' : graphic ? 'graphics' : fields ? 'fields' : 'own';
    const given = review[list]?.[key];
    const version = amplifier ?? graphic ?? fields ?? own;
    const verdict = version ? (given?.drawing === version ? given.verdict : undefined) : review.codes[key];
    if (verdict) out[key] = verdict;
  }
  return out;
}
