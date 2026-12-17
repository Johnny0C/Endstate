// Picks the abbreviations of AAP-15(2013) that name something in the app's symbol list, and writes
// data/aap15/abbreviations.json. Run extract.py first (once). Nothing here reads the PDF.
//   node tools/aap15/select.mjs
// "sure": the full form is, or is part of, an official name. "ask": the owner decides on the review page
// (npm run abbreviations); run this again after a review, for data/aap15/search.json, which the app uses. The hand-made choices are in choices.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const glossary = read(path.join(here, 'out/aap15.json'));
const choices = read(path.join(here, 'choices.json'));
const list = read(path.join(root, 'data/app6e-v1/codelist.json'));

const plain = (s) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Every official name in the app: symbols, lines and areas, modifiers, and field values. */
const names = [];
const add = (kind, name, key) => names.push({ kind, name, key, plain: ` ${plain(name)} ` });
for (const set of list.symbolSets) {
  for (const e of set.entities) {
    const point = e.geometry?.kind === 'point';
    add((e.trainingOnly && !e.hasTemplate) || e.noOwnSymbol ? 'category' : point ? 'symbol' : 'line or area', e.name, `${set.code}:${e.code}`);
  }
  for (const s of ['sector1', 'sector2']) for (const m of set[s]?.modifiers ?? []) add('modifier', m.name);
}
for (const t of Object.values(list.commonModifiers)) for (const m of t.modifiers) add('modifier', m.name);
for (const f of Object.values(list.sidcFields)) for (const v of f.values) add('field', v.name);

/** What a text finds: the names that hold it as whole words. */
export const findNames = (text) => names.filter((n) => n.plain.includes(` ${plain(text)} `));

// "Tx" and "TX" are one abbreviation here: a search ignores capitals.
const id = (abbr, meaning) => `${abbr.toUpperCase()}|${plain(meaning)}`;
const excluded = new Set(choices.exclude.map(([a, m]) => id(a, m)));
const out = new Map();
const put = (status, abbr, meaning, finds, page) => {
  const key = id(abbr, meaning);
  if (!out.has(key)) out.set(key, { key, abbr, meaning, finds, page, status });
};

// The choices made by hand. Each must be in the glossary, and find something.
const problems = [];
for (const status of ['sure', 'ask']) {
  for (const [abbr, meaning, finds, shown = meaning] of choices[status]) {
    const entry = glossary.find(
      (e) => e.abbr.some((a) => a.text === abbr) && e.terms.some((t) => plain(t.text) === plain(meaning)),
    );
    if (!entry) problems.push(`${abbr} = ${meaning}: not in AAP-15`);
    else if (!findNames(finds).length) problems.push(`${abbr}: "${finds}" finds nothing`);
    else put(status, abbr, shown, finds, entry.page);
  }
}
if (problems.length) throw new Error(problems.join('\n'));

// The full forms that are (part of) an official name. Single letters are useless for searching.
let letters = 0;
for (const { abbr, terms, page } of glossary) {
  for (const { text, french, rating } of terms) {
    if (french || rating === 'obsolete' || !findNames(text).length) continue;
    for (const a of abbr) {
      if (a.rating === 'obsolete' || excluded.has(id(a.text, text)) || plain(a.text) === plain(text)) continue;
      // The glossary writes some abbreviations with a full stop: "Arty", but "Log.".
      const short = a.text.replace(/\.$/, '');
      if (short.length < 2) letters++;
      else put(choices.askToo.includes(short.toUpperCase()) ? 'ask' : 'sure', short, text, text, page);
    }
  }
}

const entries = [...out.values()].sort((a, b) => (a.key.toLowerCase() < b.key.toLowerCase() ? -1 : 1));
const count = (s) => entries.filter((e) => e.status === s).length;
const file = path.join(root, 'data/aap15/abbreviations.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(
  file,
  `{\n "source": "AAP-15(2013), NATO Glossary of Abbreviations Used in NATO Documents and Publications",\n "entries": [\n` +
    entries.map((e) => `  ${JSON.stringify(e)}`).join(',\n') +
    '\n ]\n}\n',
);
// For the app: the sure ones the owner did not refuse, and the others the owner approved.
const reviewFile = path.join(root, 'data/aap15/review.json');
const verdicts = fs.existsSync(reviewFile) ? read(reviewFile).verdicts : {};
const used = entries.filter((e) => (e.status === 'sure' ? verdicts[e.key] !== 'no' : verdicts[e.key] === 'yes'));
fs.writeFileSync(
  path.join(root, 'data/aap15/search.json'),
  `[\n${used.map(({ abbr, meaning, finds }) => ` ${JSON.stringify({ abbr, meaning, finds })}`).join(',\n')}\n]\n`,
);
// For the review page: what each one finds.
const found = Object.fromEntries(
  entries.map((e) => [e.key, findNames(e.finds).map(({ kind, name, key }) => ({ kind, name, key }))]),
);
fs.writeFileSync(path.join(here, 'out/found.json'), JSON.stringify(found));
console.log(`${glossary.length} entries read: ${count('sure')} sure, ${count('ask')} to ask; ${letters} single letters left out; ${used.length} used by the app`);
