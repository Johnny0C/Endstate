// Contact sheets of the single symbols beside the standard's pictures (stage 9.3). It judges nothing: a person
// looks at them. Needs out/data.json (npm run compare -- --build). Writes out/graphics/symbols-<n>.png (git-ignored).
//
//   node tools/app6_compare/symbols.mjs [set:code ...]     without codes: the common symbols
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contactSheets } from './sheets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const wanted = process.argv.slice(2);
const codes = wanted.length
  ? wanted
  : read('data/app6e-v1/common-symbols.json').groups.flatMap((g) => Object.keys(g.codes));
const byKey = new Map(read('tools/app6_compare/out/data.json').map((i) => [i.key, i]));
const missing = codes.filter((c) => !byKey.has(c));
if (missing.length) console.log(`not drawn: ${missing.join(' ')}`);
await contactSheets(
  codes.flatMap((c) => byKey.get(c) ?? []).map((i) => ({ ...i, label: `${i.key} ${i.name}`, folder: 'icons' })),
  'symbols',
);
