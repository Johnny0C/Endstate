// Checks the committed code list against the oracle and the rules in CLAUDE.md (decisions 1, 9, 12).
// Run: npm test   (in tools/app6_codelist; needs tools/app6_oracle/out/oracle.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { CIVILIAN_FRAMES, CIVILIANS, checkOwn, checkReview, civiliansApproved, targetSignsApproved, withGraphicVerdict, withModifierVerdict, withVerdict } from '../drawing.mjs';
import { drawingId, verdictsFor } from '../../app6_compare/review.mjs';

const read = (rel) => fs.readFileSync(new URL('../../../' + rel, import.meta.url), 'utf8');
const oracle = JSON.parse(read('tools/app6_oracle/out/oracle.json'));
const codelistText = read('data/app6e-v1/codelist.json');
const cl = JSON.parse(codelistText);
const review = JSON.parse(read('data/app6e-v1/name-review.json')).codes;
const IN_SCOPE = ['10', '11', '15', '20', '25', '27', '40'];
const entities = cl.symbolSets.flatMap((s) => s.entities.map((e) => ({ ss: s.code, ...e })));

test('covers exactly the in-scope symbol sets', () => {
  assert.deepEqual(cl.symbolSets.map((s) => s.code), IN_SCOPE);
});

test('every oracle entity is present once, with the same name, and nothing else', () => {
  const want = new Map();
  for (const t of Object.values(oracle.tables)) {
    if (t.kind !== 'entity') continue;
    for (const r of t.rows) want.set(`${t.symbol_set}:${r.code}`, r.name);
  }
  assert.equal(entities.length, 1250);
  assert.equal(want.size, entities.length);
  const seen = new Set();
  for (const e of entities) {
    const key = `${e.ss}:${e.code}`;
    assert.ok(!seen.has(key), `duplicate ${key}`);
    seen.add(key);
    assert.equal(e.name, want.get(key), `name or code not in oracle: ${key}`);
  }
});

test('every sector modifier matches the oracle', () => {
  const lists = [...cl.symbolSets.flatMap((s) => [s.sector1, s.sector2]).filter(Boolean),
    cl.commonModifiers.sector1, cl.commonModifiers.sector2];
  let n = 0;
  for (const m of lists) {
    const t = oracle.tables[m.table];
    assert.deepEqual(m.modifiers.map((x) => [x.code, x.name]), t.rows.map((r) => [r.code, r.name]), m.table);
    n += m.modifiers.length;
  }
  assert.equal(n, 396);
});

test('every type and subtype has its parent', () => {
  const have = new Set(entities.map((e) => `${e.ss}:${e.code}`));
  for (const e of entities.filter((x) => x.parent)) assert.ok(have.has(`${e.ss}:${e.parent}`), `${e.ss}:${e.code}`);
});

test('every placeholder has a known reason; every drawn code has none', () => {
  for (const e of entities) {
    if (e.render.engine === 'placeholder') assert.ok(cl.reasons[e.render.reason], `${e.ss}:${e.code}`);
    else assert.equal(e.render.reason, undefined, `${e.ss}:${e.code}`);
  }
});

test('line and area codes are never sent to milsymbol, point codes never to mil-sym-ts', () => {
  for (const e of entities) {
    if (e.render.engine === 'milsymbol') assert.equal(e.geometry.kind, 'point', `${e.ss}:${e.code}`);
    if (e.render.engine === 'mil-sym-ts') assert.notEqual(e.geometry.kind, 'point', `${e.ss}:${e.code}`);
  }
});

test('a library name difference is drawn only when reviewed as wording', () => {
  const own = JSON.parse(read('data/app6e-v1/own-drawings.json')).drawings;
  const { corrected } = JSON.parse(read('data/app6e-v1/graphic-review.json'));
  for (const [key, r] of Object.entries(review)) {
    const [ss, code] = key.split(':');
    const e = entities.find((x) => x.ss === ss && x.code === code);
    assert.ok(e, `review entry for unknown code ${key}`);
    assert.equal(e.name, r.ver1Name, `review is stale for ${key}`);
    // Unless it is a line or area that we draw ourselves, and the owner approved that drawing (stage 5.6).
    const ours = ss === '25' && code in corrected && e.render.checked;
    // Or a symbol that was missing and that we draw now (stage 9.4).
    if (r.verdict !== 'wording' && !ours && !(own[key]?.missing && e.render.checked)) assert.equal(e.render.engine, 'placeholder', key);
  }
  const reviewed = new Set(Object.keys(review));
  for (const e of entities.filter((x) => x.render.reason === 'name-differs' || x.render.reason === 'not-in-mil-sym-ts')) {
    assert.ok(reviewed.has(`${e.ss}:${e.code}`), `unreviewed ${e.ss}:${e.code}`);
  }
});

test('verdicts on drawings: different gives the placeholder, same marks it as checked', () => {
  const drawn = { engine: 'milsymbol' };
  assert.deepEqual(withVerdict(drawn, 'different'), { engine: 'placeholder', reason: 'drawing-differs' });
  assert.deepEqual(withVerdict(drawn, 'same'), { engine: 'milsymbol', checked: true });
  for (const v of ['unsure', undefined]) assert.deepEqual(withVerdict(drawn, v), drawn);
  // A code that is a placeholder for another reason is never released by a verdict.
  const placeholder = { engine: 'placeholder', reason: 'name-differs' };
  for (const v of ['same', 'different']) assert.deepEqual(withVerdict(placeholder, v), placeholder);

  const file = (codes, library = 'm 1') => ({ library, codes });
  const known = new Set(['10:121100']);
  assert.doesNotThrow(() => checkReview(file({ '10:121100': 'same' }), 'm 1', known));
  assert.throws(() => checkReview(file({}, 'm 0'), 'm 1', known), /compare again/);
  assert.throws(() => checkReview(file({ '10:999999': 'same' }), 'm 1', known), /unknown code/);
  assert.throws(() => checkReview(file({ '10:121100': 'ok' }), 'm 1', known), /Unknown verdict/);
});

test('our own drawing is used only when that very drawing was approved', () => {
  const drawn = { engine: 'milsymbol' };
  const drawing = { parts: [{ d: 'M0,0 H1', stroke: 3 }] };
  const given = (verdict, d = drawing) => withVerdict(drawn, 'different', { drawing: d, review: { verdict, drawing: drawingId(drawing) } });
  assert.deepEqual(given('same'), { engine: 'own', checked: true });
  assert.equal(given('different').reason, 'drawing-differs');
  assert.equal(given('unsure').reason, 'own-drawing-waiting');
  assert.equal(withVerdict(drawn, 'different', { drawing }).reason, 'own-drawing-waiting');
  // Changed after it was approved: it waits again, and the review page shows it as not judged.
  const changed = { parts: [{ d: 'M0,0 H2', stroke: 3 }] };
  assert.equal(given('same', changed).reason, 'own-drawing-waiting');
  const review = { codes: { a: 'different' }, own: { a: { verdict: 'same', drawing: drawingId(drawing) } } };
  assert.deepEqual(verdictsFor(review, [{ key: 'a', own: drawingId(drawing) }]), { a: 'same' });
  assert.deepEqual(verdictsFor(review, [{ key: 'a', own: drawingId(changed) }]), {});
  // Text fields are judged apart from the drawing, and for one version of their places.
  const judged = { codes: { 'a+fields': 'same' }, fields: { 'a+fields': { verdict: 'unsure', drawing: 'x1' } } };
  assert.deepEqual(verdictsFor(judged, [{ key: 'a+fields', fields: 'x1' }]), { 'a+fields': 'unsure' });
  assert.deepEqual(verdictsFor(judged, [{ key: 'a+fields', fields: 'x2' }]), {});

  // Decision 37: the library's drawing stays until ours is approved, whatever was said about the library's.
  const refining = { refines: true, ...drawing };
  const refined = (verdict, codes) => withVerdict(drawn, codes, { drawing: refining, review: verdict && { verdict, drawing: drawingId(refining) } });
  assert.deepEqual(refined(undefined, undefined), drawn);
  assert.deepEqual(refined(undefined, 'same'), { ...drawn, checked: true });
  assert.deepEqual(refined('different', undefined), drawn);
  for (const v of ['same', undefined]) assert.deepEqual(refined('same', v), { engine: 'own', checked: true });
  assert.doesNotThrow(() => checkOwn({ library: 'm 1', drawings: { b: refining } }, 'm 1', review));

  assert.throws(() => checkOwn({ library: 'm 0', drawings: {} }, 'm 1', review), /made for m 0/);
  assert.throws(() => checkOwn({ library: 'm 1', drawings: { b: drawing } }, 'm 1', review), /not judged different/);
});

test('every symbol judged different has a drawing of our own', () => {
  const { codes } = JSON.parse(read('data/app6e-v1/drawing-review.json'));
  const own = JSON.parse(read('data/app6e-v1/own-drawings.json')).drawings;
  const refining = Object.keys(own).filter((k) => own[k].refines);
  assert.deepEqual(refining, ['11:110500', '11:110600', '27:110213', '27:110214', '27:110215', '40:110108']);
  assert.deepEqual(
    Object.keys(own).filter((k) => !refining.includes(k) && !own[k].missing),
    Object.keys(codes).filter((k) => codes[k] === 'different'),
  );
});

test('size corrections are only for land symbols that the library draws', () => {
  const { library, fits } = JSON.parse(read('data/app6e-v1/icon-fit.json'));
  assert.equal(library, 'milsymbol 3.0.6');
  for (const [key, fit] of Object.entries(fits)) {
    const e = entities.find((x) => `${x.ss}:${x.code}` === key);
    assert.ok(e && e.ss !== '25' && e.render.engine === 'milsymbol', key);
    assert.ok(fit.scale > 0.4 && fit.scale < 2 && Math.abs(fit.dx) < 20 && Math.abs(fit.dy) < 20, key);
  }
});

test('lines and areas: a corrected drawing waits for approval, a different one is never drawn', () => {
  const drawn = { engine: 'mil-sym-ts' };
  assert.deepEqual(withGraphicVerdict(drawn, undefined, false), drawn);
  assert.deepEqual(withGraphicVerdict(drawn, undefined, true), { engine: 'placeholder', reason: 'own-drawing-waiting' });
  assert.deepEqual(withGraphicVerdict(drawn, 'unsure', true), { engine: 'placeholder', reason: 'own-drawing-waiting' });
  assert.deepEqual(withGraphicVerdict(drawn, 'same', true), { engine: 'mil-sym-ts', checked: true });
  for (const corrected of [true, false])
    assert.deepEqual(withGraphicVerdict(drawn, 'different', corrected), { engine: 'placeholder', reason: 'drawing-differs' });
  for (const engine of ['milsymbol', 'placeholder']) assert.deepEqual(withGraphicVerdict({ engine }, 'same', false), { engine });
  // A line that the library does not have, drawn by us.
  const none = { engine: 'placeholder', reason: 'no-line-renderer' };
  assert.deepEqual(withGraphicVerdict(none, undefined, true), { engine: 'placeholder', reason: 'own-drawing-waiting' });
  assert.deepEqual(withGraphicVerdict(none, 'same', true), { engine: 'mil-sym-ts', checked: true });
  const review = { codes: {}, graphics: { a: { verdict: 'same', drawing: 'x1' } } };
  assert.deepEqual(verdictsFor(review, [{ key: 'a', graphic: 'x1' }]), { a: 'same' });
  assert.deepEqual(verdictsFor(review, [{ key: 'a', graphic: 'x2' }]), {});
});

test('the committed code list follows the committed verdicts', () => {
  const { drawings } = JSON.parse(read('data/app6e-v1/own-drawings.json'));
  const { codes, own = {}, graphics = {} } = JSON.parse(read('data/app6e-v1/drawing-review.json'));
  const { corrected, redrawn } = JSON.parse(read('data/app6e-v1/graphic-review.json'));
  for (const e of entities) {
    if (e.geometry && e.geometry.kind !== 'point') {
      const last = graphics[`${e.ss}:${e.code}`];
      // A verdict on the version before a change does not count.
      const given = last?.drawing === redrawn[e.code] ? undefined : last?.verdict;
      assert.deepEqual(e.render, withGraphicVerdict({ engine: 'mil-sym-ts' }, given, !!corrected[e.code]), e.code);
      continue;
    }
    const verdict = codes[`${e.ss}:${e.code}`];
    const replaced = ['drawing-differs', 'own-drawing-waiting'].includes(e.render.reason) || e.render.engine === 'own';
    // A refining drawing (decision 37) replaces the library's once it is approved, whatever was said about that.
    const key = `${e.ss}:${e.code}`;
    const refined = !!drawings[key]?.refines && own[key]?.verdict === 'same' && own[key].drawing === drawingId(drawings[key]);
    assert.equal(replaced, verdict === 'different' || refined || !!drawings[key]?.missing, `${e.ss}:${e.code}`);
    if (e.render.engine === 'own') assert.equal(own[`${e.ss}:${e.code}`].verdict, 'same');
    const checked = (verdict === 'same' && e.render.engine === 'milsymbol') || e.render.engine === 'own';
    assert.equal(e.render.checked === true, checked, `${e.ss}:${e.code}`);
  }
  const { modifiers, targetSigns } = JSON.parse(read('data/app6e-v1/own-modifiers.json'));
  const { amplifiers } = JSON.parse(read('data/app6e-v1/drawing-review.json'));
  for (const s of cl.symbolSets)
    for (const sector of [1, 2])
      for (const m of s[`sector${sector}`]?.modifiers ?? []) {
        const key = `${s.code}/${sector}/${m.code}`;
        const given = amplifiers[`modifier/${key}`];
        const approved = !!modifiers[key] && given?.verdict === 'same' && given.drawing === drawingId(modifiers[key]);
        assert.equal(m.render.engine === 'own', approved, key);
      }
  assert.equal(!!cl.standardCivilians, civiliansApproved(amplifiers));
  assert.equal(!!cl.targetSigns, targetSignsApproved(amplifiers, targetSigns));
});

test('names carry no text-extraction artifacts', () => {
  for (const e of entities) {
    assert.ok(!/€|�/.test(e.name), `mis-decoded text in ${e.ss}:${e.code}`);
    assert.ok(!/\w[-–] [a-z]/.test(e.name), `broken hyphen in ${e.ss}:${e.code}`);
    assert.ok(!/\b(and|or|of|the|with)$/i.test(e.name), `truncated name ${e.ss}:${e.code}`);
  }
});

test('the SIDC field values match the oracle, and name only in-scope symbol sets', () => {
  assert.equal(cl.formatVersion, 2);
  assert.deepEqual(Object.keys(cl.sidcFields), ['context', 'standardIdentity', 'status', 'hqTfDummy', 'amplifier']);
  for (const [field, { values }] of Object.entries(cl.sidcFields)) {
    assert.deepEqual(values.map((v) => [v.code, v.name]), oracle.sidc_fields[field].map((v) => [v.code, v.name]), field);
    for (const v of values) for (const ss of v.symbolSets ?? []) assert.ok(IN_SCOPE.includes(ss), `${field} ${v.code}`);
  }
});

test('text fields: from the oracle, sane lengths, and every example and value fits its own rule', () => {
  const known = new Map(oracle.amplifier_fields.map((f) => [f.id, f]));
  for (const f of cl.textFields) {
    assert.ok(known.has(f.id), f.id);
    assert.deepEqual(f.symbolSets, IN_SCOPE.filter((ss) => known.get(f.id).symbolSets.includes(ss)), f.id);
    assert.ok(f.min >= 1 && f.max >= f.min, f.id);
    assert.equal(Boolean(f.pattern), Boolean(f.example), f.id);
    const samples = f.pattern ? [f.example] : (f.values ?? []).map((v) => v.code);
    for (const s of samples) {
      assert.ok(s.length >= f.min && s.length <= f.max, `${f.id}: length of ${s}`);
      if (f.pattern) assert.match(s, new RegExp(f.pattern), f.id);
    }
  }
});

test('"only with" limits name existing entities of the same symbol set', () => {
  let limited = 0;
  for (const set of cl.symbolSets) {
    const have = new Set(set.entities.map((e) => e.code));
    for (const m of [...(set.sector1?.modifiers ?? []), ...(set.sector2?.modifiers ?? [])]) {
      if (!m.onlyWith) continue;
      limited++;
      assert.ok(m.onlyWith.length > 0, `${set.code}:${m.code}`);
      for (const code of m.onlyWith) assert.ok(have.has(code), `${set.code}:${m.code} -> ${code}`);
    }
  }
  assert.equal(limited, 65);
});

test('only the four point symbols the standard lets rotate have a rotation', () => {
  const got = entities.filter((e) => e.rotation).map((e) => [`${e.ss}:${e.code}`, e.rotation.stepDegrees]);
  assert.deepEqual(got, [['25:130400', null], ['25:218600', 90], ['25:281300', 90], ['25:281301', 90]]);
});

test('only the two codes without a symbol of their own are headings by our decision (42)', () => {
  const got = entities.filter((e) => e.noOwnSymbol).map((e) => [`${e.ss}:${e.code}`, e.noOwnSymbol.page, e.trainingOnly]);
  assert.deepEqual(got, [['25:160200', 428, false], ['25:212900', 480, false]]);
});

test('only Boundary is placed although Annex A marks it as a heading (decision 45)', () => {
  const got = entities.filter((e) => e.hasTemplate).map((e) => [`${e.ss}:${e.code}`, e.hasTemplate.page, e.trainingOnly]);
  assert.deepEqual(got, [['25:110100', 397, true]]);
});

test('every code that can be placed has a known geometry', () => {
  const bare = entities.filter((e) => !e.trainingOnly && !e.geometry).map((e) => `${e.ss}:${e.code}`);
  assert.deepEqual(bare, []);
});

test('the mine types can be used on the mineline too, as in its template', () => {
  const mines = cl.symbolSets.find((s) => s.code === '25').sector1.modifiers.find((m) => m.code === '16');
  assert.ok(mines.onlyWith.includes('290101') && mines.onlyWith.includes('270800'));
});

test('a location (Y) has 10 to 22 characters (decision 43)', () => {
  const { min, max } = cl.textFields.find((f) => f.id === 'Y');
  assert.deepEqual([min, max], [10, 22]);
});

test('a controlling headquarters (T2) has up to 30 characters (decision 49)', () => {
  const { min, max } = cl.textFields.find((f) => f.id === 'T2');
  assert.deepEqual([min, max], [1, 30]);
});

test('generator is deterministic: a fresh run reproduces the committed file', () => {
  const before = crypto.createHash('sha256').update(codelistText).digest('hex');
  execFileSync(process.execPath, [new URL('../generate.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { stdio: 'ignore' });
  const after = crypto.createHash('sha256').update(read('data/app6e-v1/codelist.json')).digest('hex');
  assert.equal(after, before);
});

test('a code that was missing, a modifier and the colour of civilians wait for their own approval', () => {
  const drawing = { missing: true, edit: [] };
  const review = (verdict, d = drawing) => ({ verdict, drawing: drawingId(d) });
  const placeholder = { engine: 'placeholder', reason: 'name-differs' };
  assert.equal(withVerdict(placeholder, undefined, { drawing }).reason, 'own-drawing-waiting');
  assert.equal(withVerdict(placeholder, 'same', { drawing }).reason, 'own-drawing-waiting');
  assert.equal(withVerdict(placeholder, undefined, { drawing, review: review('different') }).reason, 'drawing-differs');
  assert.deepEqual(withVerdict(placeholder, undefined, { drawing, review: review('same') }), { engine: 'own', checked: true });

  const drawn = { engine: 'milsymbol' };
  assert.deepEqual(withModifierVerdict(drawn, {}), drawn);
  for (const v of ['different', 'unsure']) assert.deepEqual(withModifierVerdict(drawn, { drawing, review: review(v) }), drawn);
  assert.deepEqual(withModifierVerdict(drawn, { drawing, review: review('same', { edit: [1] }) }), drawn);
  assert.deepEqual(withModifierVerdict(drawn, { drawing, review: review('same') }), { engine: 'own', checked: true });

  const frames = (n, d = CIVILIANS) => Object.fromEntries(CIVILIAN_FRAMES.slice(0, n).map((k) => [k, review('same', d)]));
  assert.equal(civiliansApproved(frames(5)), true);
  for (const f of [undefined, frames(4), frames(5, {})]) assert.equal(civiliansApproved(f), false);

  const signs = { 3: { parts: [3] }, 4: { parts: [4] } };
  const given = { 'context/3/20': review('same', signs[3]), 'context/4/20': review('same', signs[4]) };
  assert.equal(targetSignsApproved(given, signs), true);
  assert.equal(targetSignsApproved({ ...given, 'context/4/20': review('unsure', signs[4]) }, signs), false);
  assert.equal(targetSignsApproved(given, { ...signs, 3: {} }), false);
});

test('every modifier of our own is one the library draws, and was found to be another sign', () => {
  const { modifiers } = JSON.parse(read('data/app6e-v1/own-modifiers.json'));
  const { different } = JSON.parse(read('data/app6e-v1/symbol-review.json')).amplifiers;
  for (const key of Object.keys(modifiers)) {
    const [set, sector, code] = key.split('/');
    const m = cl.symbolSets.find((s) => s.code === set)[`sector${sector}`].modifiers.find((x) => x.code === code);
    assert.ok(['milsymbol', 'own'].includes(m.render.engine), key);
    assert.ok(different[`modifier/${key}`], key);
  }
});
