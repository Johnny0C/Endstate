// Spike (a): compare the APP-6(E) Ver 1 oracle (from tools/app6_oracle) with milsymbol and mil-sym-ts.
// Run: node compare.mjs   (after: python -I tools/app6_oracle/extract.py reference/APP-06_EdE_V1.pdf)
// Writes out/results.json (detailed, git-ignored) and prints a summary.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ms from 'milsymbol';
import * as R from '@armyc2.c5isr.renderer/mil-sym-ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const oracle = JSON.parse(fs.readFileSync(path.join(here, '../../tools/app6_oracle/out/oracle.json'), 'utf8'));
const { MSLookup, SectorModUtils, SymbolID } = R;
const V = 14; // APP-6(E)(1), Table A-1
const lookup = MSLookup.getInstance();
const sectors = SectorModUtils.getInstance();

// British/American spelling and punctuation are not counted as name differences.
const UKUS = [[/armour/g, 'armor'], [/defence/g, 'defense'], [/centre/g, 'center'], [/manoeuvre/g, 'maneuver'],
  [/organisation/g, 'organization'], [/signaller/g, 'signaler'], [/motorised/g, 'motorized'], [/theatre/g, 'theater'],
  [/litre/g, 'liter'], [/metre/g, 'meter'], [/programme/g, 'program'], [/colour/g, 'color'], [/harbour/g, 'harbor'],
  [/labour/g, 'labor'], [/ise\b/g, 'ize'], [/ised\b/g, 'ized'], [/isation/g, 'ization']];
const norm = (s) => UKUS.reduce((a, [re, to]) => a.replace(re, to), s.toLowerCase()).replace(/[^a-z0-9]+/g, '').trim();
const nameMatch = (a, b) => {
  if (!a || !b) return 'missing';
  const x = norm(a), y = norm(b);
  if (x === y) return 'same';
  if (x.includes(y) || y.includes(x)) return 'similar';
  return 'different';
};

// SIDC: 1-2 version, 3 context, 4 SI, 5-6 SS, 7 status, 8 HQ/TF/D, 9-10 amplifier,
// 11-16 entity, 17-18 mod1, 19-20 mod2, 21 common mod1 flag, 22 common mod2 flag, 23-30 zero.
const sidc = (ss, entity, m1 = '00', m2 = '00', c1 = '0', c2 = '0') =>
  `${V}03${ss}0000${entity}${m1}${m2}${c1}${c2}00000000`;

const svgCache = new Map();
const svgOf = (code) => {
  if (!svgCache.has(code)) svgCache.set(code, new ms.Symbol(code, { size: 30 }).asSVG());
  return svgCache.get(code);
};

const entityTables = Object.entries(oracle.tables).filter(([, t]) => t.kind === 'entity');
const results = { entities: {}, modifiers: {}, extraInMilSymTs: {} };
const summary = [];

for (const [tid, t] of entityTables) {
  const ss = t.symbol_set;
  const blank = svgOf(sidc(ss, '000000'));
  const rows = t.rows.map((r) => {
    const code = sidc(ss, r.code);
    const sym = new ms.Symbol(code, { size: 30 });
    const info = lookup.getMSLInfo(ss + r.code, V);
    const geom = info ? info.getGeometry().toLowerCase() : null;
    return {
      code: r.code, name: r.name, level: r.level, training: r.for_training_only,
      ms_valid: sym.isValid(),
      ms_draws_icon: sym.asSVG() !== blank,
      mst_present: !!info,
      mst_name: info ? info.getName() : null,
      mst_name_match: info ? nameMatch(r.name, info.getName()) : 'missing',
      mst_geometry: geom,
      mst_points: info ? [info.getMinPointCount(), info.getMaxPointCount()] : null,
    };
  });
  // Codes mil-sym-ts knows for this symbol set that the oracle does not have.
  const oracleCodes = new Set(t.rows.map((r) => r.code));
  const extra = lookup.getIDList(V).filter((id) => id.startsWith(ss) && id.length === 8 && !oracleCodes.has(id.slice(2)))
    .map((id) => ({ code: id.slice(2), name: lookup.getMSLInfo(id, V)?.getName() }));
  results.entities[tid] = rows;
  results.extraInMilSymTs[tid] = extra;

  const drawable = rows.filter((r) => !r.training);
  const pt = rows.filter((r) => !r.training && r.mst_geometry === 'point');
  const mp = rows.filter((r) => !r.training && (r.mst_geometry === 'line' || r.mst_geometry === 'area'));
  const count = (xs, f) => xs.filter(f).length;
  summary.push({
    table: tid, ss, codes: rows.length, drawable: drawable.length,
    ms_valid: count(drawable, (r) => r.ms_valid),
    ms_draws_icon: count(drawable, (r) => r.ms_draws_icon),
    mst_present: count(rows, (r) => r.mst_present),
    mst_same_name: count(rows, (r) => r.mst_name_match === 'same'),
    mst_similar_name: count(rows, (r) => r.mst_name_match === 'similar'),
    mst_diff_name: count(rows, (r) => r.mst_name_match === 'different'),
    mst_geom: Object.fromEntries(['point', 'line', 'area', null].map((g) => [String(g), count(rows, (r) => r.mst_geometry === g)])),
    ms_valid_point: `${count(pt, (r) => r.ms_valid)}/${pt.length}`,
    ms_valid_multipoint: mp.length ? `${count(mp, (r) => r.ms_valid)}/${mp.length}` : '',
    extra_in_mst: extra.length,
  });
}

// Sector modifiers: compare code sets with mil-sym-ts, and test that milsymbol changes the drawing.
const modSummary = [];
const baseEntity = { '10': '121100', '11': '110100', '15': '110100', '20': '110000', '25': '000000', '27': '110100', '40': '110100' };
for (const [tid, t] of Object.entries(oracle.tables)) {
  if (t.kind !== 'mod1' && t.kind !== 'mod2') continue;
  const loc = t.kind === 'mod1' ? 1 : 2;
  const common = t.symbol_set === 'common';
  const ssNum = common ? 0 : Number(t.symbol_set);
  let mstList = [];
  for (const v of [16, 15]) { // SectorModUtils only tracks 2525Ech1 (15) / APP6Ech2 (16)
    try { mstList = sectors.getSectorModList(v, ssNum, loc) ?? []; } catch { mstList = []; }
    if (mstList.length) break;
  }
  const mstCodes = new Map(mstList.map(([c, n]) => [c, n]));
  const ss = common ? '10' : t.symbol_set;
  const ent = baseEntity[ss];
  const base = svgOf(sidc(ss, ent));
  const rows = t.rows.filter((r) => !/^0+$/.test(r.code)).map((r) => {
    let code;
    if (common) {
      const [flag, two] = [r.code[0], r.code.slice(1)];
      code = loc === 1 ? sidc(ss, ent, two, '00', flag, '0') : sidc(ss, ent, '00', two, '0', flag);
    } else {
      code = loc === 1 ? sidc(ss, ent, r.code) : sidc(ss, ent, '00', r.code);
    }
    return {
      code: r.code, name: r.name,
      ms_valid: new ms.Symbol(code, { size: 30 }).isValid(),
      ms_draws: svgOf(code) !== base,
      mst_present: mstCodes.has(r.code),
      mst_name_match: nameMatch(r.name, mstCodes.get(r.code)),
    };
  });
  results.modifiers[tid] = rows;
  const c = (f) => rows.filter(f).length;
  modSummary.push({ table: tid, ss: t.symbol_set, sector: loc, codes: rows.length, ms_valid: c((r) => r.ms_valid),
    ms_draws: c((r) => r.ms_draws), mst_list: mstList.length, mst_present: c((r) => r.mst_present),
    mst_same_name: c((r) => r.mst_name_match === 'same') });
}

fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(path.join(here, 'out/results.json'), JSON.stringify({ summary, modSummary, results }, null, 1));
console.log('milsymbol', ms.version, '| mil-sym-ts lookup version', V, '| IDs known for v14:', lookup.getIDList(V).length);
console.table(summary.map(({ mst_geom, ...s }) => s));
console.table(summary.map((s) => ({ table: s.table, ...s.mst_geom })));
console.table(modSummary);
