// The verdict file, data/app6e-v1/drawing-review.json.
import fs from 'node:fs';

export const VERDICTS = ['same', 'different', 'unsure'];

/** Saves one verdict (null takes it back), codes in order, one per line. */
export function saveVerdict(file, key, verdict) {
  const review = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (verdict === null) delete review.codes[key];
  else review.codes[key] = verdict;
  review.codes = Object.fromEntries(Object.entries(review.codes).sort(([a], [b]) => (a < b ? -1 : 1)));
  // Written aside first, so that a crash never leaves half a file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(review, null, 1) + '\n');
  fs.renameSync(`${file}.tmp`, file);
}
