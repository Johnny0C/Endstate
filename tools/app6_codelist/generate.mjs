// Generates the APP-6(E) Ver 1 code list that the app ships (CLAUDE.md decisions 9 and 12).
//
// Input:  tools/app6_oracle/out/oracle.json  (our own reading of Annex A; never the PDF itself)
//         data/app6e-v1/name-review.json     (hand review of codes whose library name differs)
//         data/app6e-v1/drawing-review.json  (verdicts on the drawings, from tools/app6_compare)
//         data/app6e-v1/graphic-review.json  (lines and areas that were corrected, used once they are approved)
//         data/app6e-v1/own-drawings.json    (our own drawings, used once they are approved)
//         data/app6e-v1/own-modifiers.json   (the same for sector modifiers)
// Output: data/app6e-v1/codelist.json        (committed; the app's allow-list with official names)
//         docs/phase1/coverage.md, docs/phase1/placeholders.md
//         tools/app6_codelist/out/review-candidates.json (git-ignored; what still needs review)
//
// The libraries are only asked "can you draw this code, and what do you call it?". They never
// decide what is valid: every code comes from the oracle, and library-only codes are left out.
// Output is deterministic (no timestamps), so regenerating gives the same bytes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ms from 'milsymbol';
import * as R from '@armyc2.c5isr.renderer/mil-sym-ts';
import { GEOMETRY, HAS_TEMPLATE, NO_OWN_SYMBOL, onlyWithFor, sidcFields, textFields } from './fields.mjs';
import { checkOwn, checkReview, civiliansApproved, targetSignsApproved, withGraphicVerdict, withModifierVerdict, withVerdict } from './drawing.mjs';

const GENERATOR_VERSION = '2.0.0';
const LIBS = { milsymbol: '3.0.6', 'mil-sym-ts': '2.11.1' };
const IN_SCOPE = ['10', '11', '15', '20', '25', '27', '40']; // decision 1
const V = 14; // SIDC version for APP-6(E) Ver 1 (Table A-1, see spikes/a-symbols)

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const p = (...xs) => path.join(root, ...xs);

// ---------- inputs ----------
const oraclePath = p('tools/app6_oracle/out/oracle.json');
if (!fs.existsSync(oraclePath)) {
  console.error('oracle.json missing. Run tools/app6_oracle/extract.py first (see spikes/a-symbols/FINDINGS.md).');
  process.exit(1);
}
const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
const provenance = fs.readFileSync(p('docs/provenance.md'), 'utf8');
const expectedSha = /SHA-256: `([0-9A-F]{64})`/.exec(provenance)?.[1];
if (!expectedSha || oracle.source.sha256.toUpperCase() !== expectedSha) {
  console.error(`Oracle was built from a PDF whose SHA-256 (${oracle.source.sha256}) does not match docs/provenance.md.`);
  process.exit(1);
}
const reviewPath = p('data/app6e-v1/name-review.json');
const drawingReview = JSON.parse(fs.readFileSync(p('data/app6e-v1/drawing-review.json'), 'utf8'));
const graphicReview = JSON.parse(fs.readFileSync(p('data/app6e-v1/graphic-review.json'), 'utf8'));
const ownDrawings = JSON.parse(fs.readFileSync(p('data/app6e-v1/own-drawings.json'), 'utf8'));
const ownModifiers = JSON.parse(fs.readFileSync(p('data/app6e-v1/own-modifiers.json'), 'utf8'));
const review = fs.existsSync(reviewPath) ? JSON.parse(fs.readFileSync(reviewPath, 'utf8')).codes : {};

// ---------- library queries (same method as spikes/a-symbols/compare.mjs) ----------
const lookup = R.MSLookup.getInstance();
const sectors = R.SectorModUtils.getInstance();

const UKUS = [[/armour/g, 'armor'], [/defence/g, 'defense'], [/centre/g, 'center'], [/manoeuvre/g, 'maneuver'],
  [/organisation/g, 'organization'], [/signaller/g, 'signaler'], [/motorised/g, 'motorized'], [/theatre/g, 'theater'],
  [/litre/g, 'liter'], [/metre/g, 'meter'], [/programme/g, 'program'], [/colour/g, 'color'], [/harbour/g, 'harbor'],
  [/labour/g, 'labor'], [/ise\b/g, 'ize'], [/ised\b/g, 'ized'], [/isation/g, 'ization']];
const norm = (s) => UKUS.reduce((a, [re, to]) => a.replace(re, to), s.toLowerCase()).replace(/[^a-z0-9]+/g, '');
const nameMatch = (a, b) => {
  if (!a || !b) return 'missing';
  const x = norm(a), y = norm(b);
  if (x === y) return 'same';
  if (x.includes(y) || y.includes(x)) return 'similar';
  return 'different';
};

// SIDC positions: 1-2 version, 3 context, 4 SI, 5-6 SS, 7 status, 8 HQ/TF/D, 9-10 amplifier,
// 11-16 entity, 17-18 sector 1, 19-20 sector 2, 21-22 common-modifier flags, 23-30 zero.
const sidc = (ss, entity, m1 = '00', m2 = '00', c1 = '0', c2 = '0') => `${V}03${ss}0000${entity}${m1}${m2}${c1}${c2}00000000`;
const svgCache = new Map();
const svgOf = (code) => {
  if (!svgCache.has(code)) svgCache.set(code, new ms.Symbol(code, { size: 30 }).asSVG());
  return svgCache.get(code);
};

// ---------- reasons a code gets the placeholder (decision 12) ----------
const REASONS = {
  'milsymbol-rejects': 'milsymbol 3.0.6 does not accept this code',
  'milsymbol-no-icon': 'milsymbol 3.0.6 accepts the code but draws no icon',
  'not-in-mil-sym-ts': 'Not in mil-sym-ts 2.11.1: the libraries follow later revisions and may not mean the Ver 1 symbol',
  'name-differs': 'The library name for this code differs from Ver 1, so it may draw a different symbol',
  'drawing-differs': 'Compared with the picture in the standard: the library draws a different symbol',
  'own-drawing-waiting': 'The library draws a different symbol. Our own drawing is ready, but not yet approved',
  'geometry-unknown': 'No library gives the geometry (point, line or area) for this code',
  'no-line-renderer': 'mil-sym-ts 2.11.1 does not draw this line or area',
};

const isUnspecified = (code) => /^0+$/.test(code);
const parentOf = (code, level) =>
  level === 'type' ? code.slice(0, 2) + '0000' : level === 'subtype' ? code.slice(0, 4) + '00' : undefined;

const tables = Object.entries(oracle.tables);
const setNames = Object.fromEntries(oracle.tables['A-4'].rows.map((r) => [r.code, r.name]));
const reviewCandidates = [];

function entityRow(ss, r) {
  const info = lookup.getMSLInfo(ss + r.code, V);
  const mstName = info ? info.getName().trim() : undefined;
  const match = info ? nameMatch(r.name, mstName) : 'missing';
  let geomKind = info ? info.getGeometry().toLowerCase() : undefined;
  if (geomKind !== 'point' && geomKind !== 'line' && geomKind !== 'area') geomKind = undefined;
  // Symbol sets other than 25 contain only single-point symbols (APP-6(E) chapters 3, 4 and 7).
  if (!geomKind && ss !== '25') geomKind = 'point';

  const read = GEOMETRY[`${ss}:${r.code}`];
  if (read && geomKind) throw new Error(`${ss}:${r.code}: a library gives the geometry now; check GEOMETRY`);
  if (read) geomKind = read.kind;

  const geometry = read
    ? { kind: read.kind, minPoints: read.minPoints, maxPoints: read.maxPoints, source: `APP-6(E) p. ${read.page}`, verified: true }
    : geomKind
    ? { kind: geomKind, minPoints: info ? info.getMinPointCount() : 1, maxPoints: info ? info.getMaxPointCount() : 1,
        source: info ? `mil-sym-ts ${LIBS['mil-sym-ts']}` : 'symbol set (single-point by definition)', verified: false }
    : undefined;

  let engine, reason;
  if (!geomKind) { engine = 'placeholder'; reason = 'geometry-unknown'; }
  else if (geomKind === 'point') {
    const code = sidc(ss, r.code);
    const sym = new ms.Symbol(code, { size: 30 });
    if (!sym.isValid()) { engine = 'placeholder'; reason = 'milsymbol-rejects'; }
    else if (!isUnspecified(r.code) && svgOf(code) === svgOf(sidc(ss, '000000'))) { engine = 'placeholder'; reason = 'milsymbol-no-icon'; }
    else engine = 'milsymbol';
  } else {
    engine = info ? 'mil-sym-ts' : 'placeholder';
    if (!info) reason = 'no-line-renderer';
  }

  // A library that names the code differently, or does not know it, may draw a different symbol.
  // Such codes stay placeholders unless a reviewer marked the difference as wording only.
  const key = `${ss}:${r.code}`;
  if (engine !== 'placeholder' && (match === 'different' || match === 'missing')) {
    reviewCandidates.push({ key, name: r.name, libraryName: mstName ?? null, match });
    if (review[key]?.verdict !== 'wording') { engine = 'placeholder'; reason = match === 'missing' ? 'not-in-mil-sym-ts' : 'name-differs'; }
  }

  const out = { code: r.code, name: r.name };
  if (r.remarks) out.remarks = r.remarks;
  out.level = r.level;
  const parent = parentOf(r.code, r.level);
  if (parent) out.parent = parent;
  out.trainingOnly = r.for_training_only;
  if (HAS_TEMPLATE[key]) out.hasTemplate = { page: HAS_TEMPLATE[key] };
  if (NO_OWN_SYMBOL[key]) out.noOwnSymbol = { page: NO_OWN_SYMBOL[key] };
  out.page = r.page;
  if (geometry) out.geometry = geometry;
  const turn = ss === '25' && oracle.rotatable.find((x) => x.code === r.code);
  if (turn) out.rotation = { stepDegrees: turn.stepDegrees, page: turn.page };
  const judged = withVerdict(reason ? { engine, reason } : { engine }, drawingReview.codes[key], {
    drawing: ownDrawings.drawings[key],
    review: drawingReview.own?.[key],
  });
  const corrected = ss === '25' && !!graphicReview.corrected[r.code];
  // A verdict on a drawing that was changed since no longer counts.
  const given = drawingReview.graphics?.[key];
  const stale = given && given.drawing === graphicReview.redrawn[r.code];
  out.render = withGraphicVerdict(judged, stale ? undefined : given?.verdict, corrected);
  if (!corrected && out.render.engine === 'placeholder' && reason && (reason === 'name-differs' || reason === 'not-in-mil-sym-ts')) out.render.libraryName = mstName ?? null;
  return out;
}

const baseEntity = { '10': '121100', '11': '110100', '15': '110100', '20': '110000', '25': '000000', '27': '110100', '40': '110100' };
function modifierRows(t, loc) {
  const common = t.symbol_set === 'common';
  const ss = common ? '10' : t.symbol_set;
  const ent = baseEntity[ss];
  const base = svgOf(sidc(ss, ent));
  return t.rows.map((r) => {
    const out = { code: r.code, name: r.name };
    if (r.remarks) out.remarks = r.remarks;
    out.page = r.page;
    const onlyWith = onlyWithFor(ss, r, oracle.tables, common);
    if (onlyWith) out.onlyWith = onlyWith;
    if (isUnspecified(r.code)) { out.render = { engine: 'none' }; return out; }
    let code;
    if (common) {
      const [flag, two] = [r.code[0], r.code.slice(1)];
      code = loc === 1 ? sidc(ss, ent, two, '00', flag, '0') : sidc(ss, ent, '00', two, '0', flag);
    } else code = loc === 1 ? sidc(ss, ent, r.code) : sidc(ss, ent, '00', r.code);
    const ok = new ms.Symbol(code, { size: 30 }).isValid() && svgOf(code) !== base;
    const key = `${t.symbol_set}/${loc}/${r.code}`;
    out.render = ok
      ? withModifierVerdict({ engine: 'milsymbol' }, { drawing: ownModifiers.modifiers[key], review: drawingReview.amplifiers?.[`modifier/${key}`] })
      : { engine: 'placeholder', reason: 'milsymbol-rejects' };
    return out;
  });
}

// ---------- build ----------
const symbolSets = IN_SCOPE.map((ss) => {
  const find = (kind) => tables.find(([, t]) => t.symbol_set === ss && t.kind === kind);
  const [eid, et] = find('entity');
  const m1 = find('mod1'), m2 = find('mod2');
  return {
    code: ss,
    name: setNames[ss],
    entityTable: eid,
    entities: et.rows.map((r) => entityRow(ss, r)),
    sector1: m1 ? { table: m1[0], modifiers: modifierRows(m1[1], 1) } : undefined,
    sector2: m2 ? { table: m2[0], modifiers: modifierRows(m2[1], 2) } : undefined,
  };
});
checkReview(drawingReview, `milsymbol ${LIBS.milsymbol}`, new Set(symbolSets.flatMap((s) => s.entities.map((e) => `${s.code}:${e.code}`))));
checkOwn(ownDrawings, `milsymbol ${LIBS.milsymbol}`, drawingReview);
if (ownModifiers.library !== ownDrawings.library) throw new Error(`own-modifiers.json is made for ${ownModifiers.library}`);
const commonMods = {
  sector1: { table: 'A-50', modifiers: modifierRows(oracle.tables['A-50'], 1) },
  sector2: { table: 'A-51', modifiers: modifierRows(oracle.tables['A-51'], 2) },
};

const codelist = {
  format: 'nato-sketch-app6-codelist',
  formatVersion: 2,
  edition: oracle.source.edition,
  sidcVersion: String(V),
  source: { sha256: oracle.source.sha256, pageNumbers: 'printed page numbers of the standard' },
  generator: { version: GENERATOR_VERSION, libraries: LIBS },
  acknowledgement: 'Symbol codes, names and remarks are taken from NATO APP-6 Edition E Version 1 (STANAG 2019), ' +
    'published by the NATO Standardization Office. Reproduced with acknowledgement of NATO.',
  notes: [
    'geometry comes from mil-sym-ts, or from the page of APP-6(E) that it names. The points and rules of lines and areas are in graphics.json.',
    'render.engine "placeholder" means the code is valid and selectable but is drawn as the neutral placeholder (decision 12).',
    'render.engine "own" means drawn by us after the picture in the standard, and approved (decision 35).',
    'render.checked means that a person compared the drawing with the picture in the standard; without it, it is not yet checked (decision 28).',
    'sidcFields and textFields say for which symbol sets a value or field applies (Tables 1-5 and A-1 to A-8).',
    'onlyWith lists the entities a modifier may be used with, read from its remark in Annex A.',
    'rotation marks the only single-point symbols whose draw rules allow rotation (Chapter 8); all others may not be rotated.',
    'trainingOnly rows are marked in the standard "for training or hierarchical purposes only".',
    'hasTemplate: a trainingOnly row that Chapter 8 gives a template and draw rules all the same, so it can be placed (decision 45).',
    'noOwnSymbol: the standard gives this code no symbol of its own, on the page named; it is a heading too (decision 42).',
  ],
  reasons: REASONS,
  crossReferences: oracle.cross_references,
  ...(civiliansApproved(drawingReview.amplifiers) ? { standardCivilians: true } : {}),
  ...(targetSignsApproved(drawingReview.amplifiers, ownModifiers.targetSigns) ? { targetSigns: true } : {}),
  sidcFields: sidcFields(oracle, IN_SCOPE),
  textFields: textFields(oracle, IN_SCOPE),
  symbolSets,
  commonModifiers: commonMods,
};

// One entity or modifier per line keeps diffs readable.
function write(obj) {
  const lines = JSON.stringify(obj, (k, v) => v, 2).split('\n');
  return lines.join('\n');
}
const compact = (x) => JSON.stringify(x);
function serialise(cl) {
  const head = { ...cl, symbolSets: undefined, commonModifiers: undefined, sidcFields: undefined, textFields: undefined };
  const parts = [];
  parts.push(write(head).replace(/\n}$/, ','));
  const modBlock = (m, ind) => m ? `{ "table": ${compact(m.table)}, "modifiers": [\n${m.modifiers.map((x) => ind + '  ' + compact(x)).join(',\n')}\n${ind}] }` : 'null';
  const list = (xs, ind) => `[\n${xs.map((x) => ind + '  ' + compact(x)).join(',\n')}\n${ind}]`;
  parts.push('  "sidcFields": {\n' + Object.entries(cl.sidcFields).map(([k, f]) =>
    `    ${compact(k)}: { "table": ${compact(f.table)}, "values": ${list(f.values, '    ')} }`).join(',\n') + '\n  },');
  parts.push(`  "textFields": ${list(cl.textFields, '  ')},`);
  parts.push('  "symbolSets": [\n' + cl.symbolSets.map((s) =>
    `    {\n      "code": ${compact(s.code)}, "name": ${compact(s.name)}, "entityTable": ${compact(s.entityTable)},\n` +
    `      "entities": [\n${s.entities.map((e) => '        ' + compact(e)).join(',\n')}\n      ],\n` +
    `      "sector1": ${modBlock(s.sector1, '      ')},\n      "sector2": ${modBlock(s.sector2, '      ')}\n    }`).join(',\n') + '\n  ],');
  parts.push(`  "commonModifiers": {\n    "sector1": ${modBlock(cl.commonModifiers.sector1, '    ')},\n    "sector2": ${modBlock(cl.commonModifiers.sector2, '    ')}\n  }\n}\n`);
  return parts.join('\n');
}
const text = serialise(codelist);
JSON.parse(text); // must be valid JSON
fs.mkdirSync(p('data/app6e-v1'), { recursive: true });
fs.writeFileSync(p('data/app6e-v1/codelist.json'), text);

// ---------- reports ----------
const ents = symbolSets.flatMap((s) => s.entities.map((e) => ({ ss: s.code, setName: s.name, ...e })));
const count = (xs, f) => xs.filter(f).length;
const usable = (x) => (!x.trainingOnly || x.hasTemplate) && !x.noOwnSymbol;
const rows = symbolSets.map((s) => {
  const e = s.entities, use = e.filter(usable);
  const geo = (k) => count(use, (x) => x.geometry?.kind === k);
  return `| ${s.code} ${s.name} | ${e.length} | ${count(e, (x) => x.trainingOnly && !x.hasTemplate)} | ${count(e, (x) => x.noOwnSymbol)} | ${geo('point')} | ${geo('line') + geo('area')} | ` +
    `${count(use, (x) => x.render.engine === 'milsymbol')} | ${count(use, (x) => x.render.engine === 'own')} | ${count(use, (x) => x.render.engine === 'mil-sym-ts')} | ` +
    `${count(use, (x) => x.render.engine === 'placeholder')} |`;
});
const use = ents.filter(usable);
const total = `| **Total** | ${ents.length} | ${count(ents, (x) => x.trainingOnly && !x.hasTemplate)} | ${count(ents, (x) => x.noOwnSymbol)} | ${count(use, (x) => x.geometry?.kind === 'point')} | ` +
  `${count(use, (x) => x.geometry && x.geometry.kind !== 'point')} | ${count(use, (x) => x.render.engine === 'milsymbol')} | ${count(use, (x) => x.render.engine === 'own')} | ` +
  `${count(use, (x) => x.render.engine === 'mil-sym-ts')} | ${count(use, (x) => x.render.engine === 'placeholder')} |`;
const allMods = [...symbolSets.flatMap((s) => [s.sector1, s.sector2].filter(Boolean).map((m) => ({ ss: s.code, ...m }))),
  { ss: 'common', ...commonMods.sector1 }, { ss: 'common', ...commonMods.sector2 }];
const modRows = allMods.map((m) => {
  const real = m.modifiers.filter((x) => x.render.engine !== 'none');
  return `| ${m.ss} | ${m.table} | ${real.length} | ${count(real, (x) => x.render.engine === 'milsymbol')} | ${count(real, (x) => x.render.engine === 'placeholder')} |`;
});
const reasonCounts = Object.keys(REASONS).map((k) => `| ${k} | ${REASONS[k]} | ${count(use, (x) => x.render.reason === k)} |`);

const GEN = 'Generated by `tools/app6_codelist/generate.mjs` from the local oracle. Do not edit by hand; rerun the generator.';
fs.writeFileSync(p('docs/phase1/coverage.md'), `# APP-6(E) Ver 1 code list: coverage

${GEN}

Source: ${oracle.source.edition} (SHA-256 \`${oracle.source.sha256}\`). Libraries: milsymbol ${LIBS.milsymbol}, mil-sym-ts ${LIBS['mil-sym-ts']}. The code list itself is \`data/app6e-v1/codelist.json\`.

## Entities per symbol set

"Usable" leaves out the rows the standard marks "for training or hierarchical purposes only". Those rows are still in the code list, marked \`trainingOnly\`. One of them, Boundary (25:110100), has a template in Chapter 8 and counts as usable (decision 45). It also leaves out the codes that the standard gives no symbol of their own, marked \`noOwnSymbol\` (decision 42).

| Symbol set | Codes | Training only | No symbol of its own | Usable: point | Usable: line/area | Drawn by milsymbol | Own drawing | Drawn by mil-sym-ts | Placeholder |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
${total}

## Why codes get the placeholder (usable codes)

| Reason | Meaning | Codes |
|---|---|---|
${reasonCounts.join('\n')}

Codes with "name-differs" or "not-in-mil-sym-ts" can be released to the library after a reviewer marks the difference as wording only in \`data/app6e-v1/name-review.json\`. Every release is a judgement on names only; the drawings are compared visually with the standard in Phase 4.

## Sector modifiers

| Symbol set | Table | Modifiers (excluding "00") | Drawn by milsymbol | Placeholder |
|---|---|---|---|---|
${modRows.join('\n')}

A symbol that uses a modifier marked "placeholder" is drawn as the placeholder as a whole.
`);

const ph = use.filter((x) => x.render.engine === 'placeholder');
fs.writeFileSync(p('docs/phase1/placeholders.md'), `# APP-6(E) Ver 1 codes shown as a placeholder

${GEN}

These ${ph.length} usable codes are valid and selectable, but are drawn as the neutral placeholder: a grey dashed box with the code, the official name and "Symbol not available" (CLAUDE.md decision 12). Real drawings replace them after checking against the standard.

| Set | Code | Official name (Ver 1) | Geometry | Reason | Library name |
|---|---|---|---|---|---|
${ph.map((x) => `| ${x.ss} | ${x.code} | ${x.name} | ${x.geometry?.kind ?? '?'} | ${x.render.reason} | ${x.render.libraryName ?? ''} |`).join('\n')}
`);

fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(path.join(here, 'out/review-candidates.json'), JSON.stringify(reviewCandidates, null, 1));
const unreviewed = reviewCandidates.filter((c) => !review[c.key]).length;
const sha = crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
console.log(`entities ${ents.length} | usable ${use.length} | placeholders ${ph.length} | review candidates ${reviewCandidates.length} (unreviewed ${unreviewed}) | codelist sha ${sha}`);
