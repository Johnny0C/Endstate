// Checks the committed code list against the oracle and the rules in CLAUDE.md (decisions 1, 9, 12).
// Run: npm test   (in tools/app6_codelist; needs tools/app6_oracle/out/oracle.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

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
  for (const [key, r] of Object.entries(review)) {
    const [ss, code] = key.split(':');
    const e = entities.find((x) => x.ss === ss && x.code === code);
    assert.ok(e, `review entry for unknown code ${key}`);
    assert.equal(e.name, r.ver1Name, `review is stale for ${key}`);
    if (r.verdict !== 'wording') assert.equal(e.render.engine, 'placeholder', key);
  }
  const reviewed = new Set(Object.keys(review));
  for (const e of entities.filter((x) => x.render.reason === 'name-differs' || x.render.reason === 'not-in-mil-sym-ts')) {
    assert.ok(reviewed.has(`${e.ss}:${e.code}`), `unreviewed ${e.ss}:${e.code}`);
  }
});

test('names carry no text-extraction artifacts', () => {
  for (const e of entities) {
    assert.ok(!/€|�/.test(e.name), `mis-decoded text in ${e.ss}:${e.code}`);
    assert.ok(!/\w[-–] [a-z]/.test(e.name), `broken hyphen in ${e.ss}:${e.code}`);
    assert.ok(!/\b(and|or|of|the|with)$/i.test(e.name), `truncated name ${e.ss}:${e.code}`);
  }
});

test('generator is deterministic: a fresh run reproduces the committed file', () => {
  const before = crypto.createHash('sha256').update(codelistText).digest('hex');
  execFileSync(process.execPath, [new URL('../generate.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { stdio: 'ignore' });
  const after = crypto.createHash('sha256').update(read('data/app6e-v1/codelist.json')).digest('hex');
  assert.equal(after, before);
});
