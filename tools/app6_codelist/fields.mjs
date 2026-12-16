// The SIDC code fields, the text amplifiers and the "only with" rules for the code list (Phase 4,
// stage 4.1). Codes, names, lengths and symbol sets come from the oracle. What is written here by hand
// is only how the standard's own sentences become rules; each has its source. The result is listed in
// docs/phase4/validation-rules.md.

/** The amplifier fields of Table 1-5, by id. */
const byId = (oracle) => new Map(oracle.amplifier_fields.map((f) => [f.id, f]));

/**
 * The code fields with, per value, the in-scope symbol sets it applies to. Table 1-5 gives the symbol
 * sets of each graphic amplifier and says which SIDC digits determine it:
 * status 2-5 = AL (operational condition), digit 8 = AB (feint/dummy) + S (headquarters) + D (task
 * force), digits 9-10 = B (echelon), R (mobility) or AV (leadership). Naval towed arrays (AG) apply to no
 * symbol set ("N/A").
 */
export function sidcFields(oracle, scope) {
  const f = oracle.sidc_fields;
  const fields = byId(oracle);
  const setsOf = (id) => scope.filter((ss) => fields.get(id).symbolSets.includes(ss));
  const both = (a, b) => a.filter((x) => b.includes(x));
  const row = ({ code, name, footnote, page }, extra = {}) =>
    ({ code, name, ...(footnote ? { footnote: FOOTNOTES[footnote] } : {}), page, ...extra });

  const groupOf = { 0: 'Unknown', 1: 'Unknown', 2: 'Friend', 3: 'Friend', 4: 'Neutral', 5: 'Hostile', 6: 'Hostile' };
  for (const v of f.standardIdentity) {
    // Table A-3 names the identities of each group; check our mapping against it.
    const group = f.standardIdentityGroups[groupOf[v.code]].toLowerCase();
    if (!group.includes(v.name.split('/')[0].toLowerCase())) throw new Error(`Table A-3 does not put ${v.name} in ${groupOf[v.code]}`);
  }
  // Table A-7 spells out the parts of each combination.
  const hq = (name) => {
    let sets = scope;
    if (name.includes('FEINT/DUMMY')) sets = both(sets, setsOf('AB'));
    if (name.includes('HEADQUARTERS')) sets = both(sets, setsOf('S'));
    if (name.includes('TASK FORCE')) sets = both(sets, setsOf('D'));
    return sets;
  };
  const amplifierField = { 0: undefined, 1: 'B', 2: 'B', 3: 'R', 4: 'R', 5: 'R', 6: 'AG', 7: 'AV' };
  const kind = { B: 'echelon', R: 'mobility', AG: 'towedArray', AV: 'leadership' };
  return {
    context: { table: 'A-2', values: f.context.map((v) => row(v)) },
    standardIdentity: { table: 'A-2', values: f.standardIdentity.map((v) => row(v, { group: groupOf[v.code] })) },
    status: {
      table: 'A-6',
      values: f.status.map((v) => row(v, { symbolSets: Number(v.code) >= 2 ? setsOf('AL') : scope })),
    },
    hqTfDummy: { table: 'A-7', values: f.hqTfDummy.map((v) => row(v, { symbolSets: hq(v.name) })) },
    amplifier: {
      table: 'A-8',
      values: f.amplifier.map((v) => {
        const id = amplifierField[v.code[0]];
        return row(v, id ? { kind: kind[id], symbolSets: setsOf(id) } : { symbolSets: scope });
      }),
    },
  };
}

/** Notes 1 and 2 under Table A-2, in our words. */
const FOOTNOTES = {
  1: 'Exercise and simulation are for US use only in this standard.',
  2: 'The identities Joker and Faker are for US use only in this standard.',
};

const MONTHS = 'JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC';
// The standard writes the year with four digits; two are accepted as well (CLAUDE.md decision 34).
const DTG = `^((0[1-9]|[12]\\d|3[01])([01]\\d|2[0-3])[0-5]\\d([0-5]\\d)?[A-Z](${MONTHS})(\\d{2}|\\d{4})|O/O)$`;

/**
 * How the formats of Table 1-5 are checked. `values`: a closed list in the table's remarks.
 * `pattern`: the printed format as a regular expression, with `example` in that format.
 * `max`/`min` replace the printed length only where the table splits it over two parts (AT), or where
 * its own examples do not fit it (Y, T2).
 * Fields not listed here are only checked for length.
 */
const RULES = {
  C: { pattern: '^[1-9]\\d{0,8}( ?[A-Za-z][A-Za-z ]{0,9})?$', example: '100 Beds' },
  F: { values: [['+', 'Reinforced'], ['-', 'Reduced'], ['±', 'Reinforced and reduced']], echelons: ['11', '12', '13', '14', '15', '16', '17', '18', '21'] },
  J: { pattern: '^[A-F][1-6]$', example: 'A1' },
  K: { values: [['FO', 'Fully operational'], ['SO', 'Substantially operational'], ['MO', 'Marginally operational'], ['NO', 'Not operational'], ['UNK', 'Unknown']] },
  L: { values: [['!', 'Detectable electronic signature']] },
  // The table prints 7, but the standard's own example "II CORPS" (p. 520) has 8 (CLAUDE.md decision 49).
  T2: { max: 30 },
  W: { pattern: DTG, example: '151700ADEC2026' },
  W1: { pattern: DTG, example: '151900ADEC2026' },
  // The table prints 12 to 22, but the standard's own examples (p. 589) have 10 (CLAUDE.md decision 43).
  Y: { min: 10 },
  X: { pattern: '^(MSL|GL|FL\\d{3}|\\d{1,6} ?(FT|M|KM|SM) ?(AGL|AMSL|BMSL|HAE))$', example: '9000FTAMSL' },
  Z: { pattern: '^\\d{1,5} (KPH|KPS|MPH|NMH|KTS)$', example: '40 KPH' },
  AD: { values: [['ELNOT', 'ELNOT'], ['CENOT', 'CENOT']] },
  AE: { pattern: '^\\d{1,3}$', example: '30' },
  AM: { pattern: '^\\d{1,5} [A-Za-z]{1,3}$', example: '100 M' },
  AN: { pattern: '^(([0-2]\\d\\d|3[0-5]\\d) DGT|([0-5]\\d{3}|6[0-3]\\d{2}) MGT)$', example: '045 DGT' },
  AP: { pattern: '^[A-Z]{2}\\d{4}$', example: 'AB1234' },
  AP1: { pattern: '^-\\d{1,2}$', example: '-01' },
  AR: { values: [['NRT', 'Non-real time'], ['SIG', 'Tactically significant tracks']] },
  AT: { pattern: '^[1-9]\\d{0,8} [A-Za-z][A-Za-z ]{0,9}$', example: '400 Beds', min: 3, max: 20 },
  AX: { values: [['DEVELOP', 'Development'], ['RSRCH', 'Research'], ['PROD', 'Production'], ['SVC', 'Service'], ['STORE', 'Storage'], ['UTIL', 'Utility']] },
};

/** Text fields that are not offered, with the reason (also in validation-rules.md). */
const LEFT_OUT = {
  AS: 'stored in SIDC digits 28-30; the standard does not give the list of codes',
  YP: 'for data exchange only; not displayed',
};

/** The amplifiers a user types, plus Q (direction of movement), for the in-scope symbol sets. */
export function textFields(oracle, scope) {
  const out = [];
  for (const f of oracle.amplifier_fields) {
    const symbolSets = scope.filter((ss) => f.symbolSets.includes(ss));
    if (symbolSets.length === 0 || LEFT_OUT[f.id]) continue;
    if (f.id === 'Q') {
      // Graphic, but it needs a value: the angle, three digits 000-360 (Table 1-5, field Q, remark 1).
      out.push({ id: 'Q', name: f.name, min: 3, max: 3, pattern: '^([0-2]\\d\\d|3[0-5]\\d|360)$', example: '045', symbolSets, page: f.page });
      continue;
    }
    if (f.type.startsWith('Graphic')) continue;
    const { values, ...rule } = RULES[f.id] ?? {};
    const lengths = f.formats.map((x) => /\{(\d+)(?:[,-] ?(\d+))?\}/.exec(x)).filter(Boolean);
    if (!lengths.length) throw new Error(`Table 1-5: no length for field ${f.id}`);
    const n = lengths.map((m) => [Number(m[1]), Number(m[2] ?? m[1])]);
    const field = { id: f.id, name: f.name, min: Math.min(...n.map((x) => x[0])), max: Math.max(...n.map((x) => x[1])), ...rule };
    // T1 has a second, shorter length "for use with point symbols".
    if (f.id === 'T1') field.maxForPoints = Math.min(...n.map((x) => x[1]));
    if (values) field.values = values.map(([code, name]) => ({ code, name }));
    out.push({ ...field, symbolSets, page: f.page });
  }
  for (const id of Object.keys(RULES)) if (!out.some((f) => f.id === id)) throw new Error(`Rule for unknown field ${id}`);
  return out;
}

/**
 * Codes the standard gives no symbol of their own, with the page that says so (CLAUDE.md decision 42).
 * They become headings, apart from the rows Annex A itself marks as such (`trainingOnly`).
 */
export const NO_OWN_SYMBOL = {
  '25:160200': 428, // Observation Post/Outpost (specified): "Templates follow"
  '25:212900': 480, // Harbour Entrance Point: "no associated symbol"
};

/**
 * Codes that Annex A marks "for training or hierarchical purposes only", but that have a template and draw
 * rules of their own in Chapter 8, with its page (CLAUDE.md decision 45). They can be placed.
 */
export const HAS_TEMPLATE = {
  '25:110100': 397, // Boundary: Figure 8-5 and Table 8-1
};

/** Codes whose geometry no library gives, read from their template in Chapter 8. */
export const GEOMETRY = {
  '25:142000': { kind: 'line', minPoints: 2, maxPoints: null, page: 446 }, // Named Area of Interest Line
  '25:213800': { kind: 'point', minPoints: 1, maxPoints: 1, page: 486 }, // Navigational Reference Point
};

/** The entities each "only with" remark in Annex A names: a code, or a prefix for a whole family. */
const ONLY_WITH = {
  '20:Used with Electric Power': ['120501'],
  '20:Telecommunication': ['1212'],
  '20:Used with CBRN': ['110600'],
  '25:For use with Limited Access Area, Restricted Terrain, and Severely Restricted Terrain only.': ['151100', '152400', '152500'],
  // The remark names minefields and mined areas; the mineline's own template has "Modifier 1" too (p. 566).
  '25:Minefields & mined areas only.': ['2707', '2708', '290101'],
};
/** Remarks on modifiers that are not a limit on the entity. */
const NO_LIMIT = /^(N\/A|Optional hatching colour - [A-Z]+)$/;

/** The entity codes a modifier may be used with, or undefined for no limit. Unknown remarks stop the run. */
export function onlyWithFor(ss, r, tables, common) {
  if (!r.remarks || NO_LIMIT.test(r.remarks) || /^0+$/.test(r.code)) return undefined;
  const prefixes = common ? undefined : ONLY_WITH[`${ss}:${r.remarks}`];
  if (!prefixes) throw new Error(`No rule for the remark on modifier ${ss}:${r.code}: "${r.remarks}"`);
  const entities = Object.values(tables).find((t) => t.symbol_set === ss && t.kind === 'entity').rows;
  return entities.filter((e) => prefixes.some((p) => e.code.startsWith(p))).map((e) => e.code);
}
