// Spike (a), negative test: does milsymbol's isValid() reject codes that are NOT in APP-6(E) Ver 1?
// Builds every entity/type/subtype combination from digit pairs that occur in each in-scope table,
// keeps those not in the table, and counts how many milsymbol accepts. Also tests the codes that
// mil-sym-ts knows but Ver 1 does not (later change proposals). Run after compare.mjs.
import fs from 'node:fs';
import ms from 'milsymbol';

const oracle = JSON.parse(fs.readFileSync(new URL('../../tools/app6_oracle/out/oracle.json', import.meta.url), 'utf8'));
const { results } = JSON.parse(fs.readFileSync(new URL('./out/results.json', import.meta.url), 'utf8'));
const valid = (ss, code) => new ms.Symbol(`1403${ss}0000${code}`.padEnd(30, '0')).isValid();

let tested = 0;
const accepted = [];
const laterRevision = [];
for (const [tid, t] of Object.entries(oracle.tables)) {
  if (t.kind !== 'entity') continue;
  const have = new Set(t.rows.map((r) => r.code));
  const part = (a, b) => [...new Set(t.rows.map((r) => r.code.slice(a, b)))];
  for (const e of part(0, 2)) for (const ty of part(2, 4)) for (const s of part(4, 6)) {
    const code = e + ty + s;
    if (have.has(code)) continue;
    tested++;
    if (valid(t.symbol_set, code)) accepted.push(`${t.symbol_set}:${code}`);
  }
  for (const x of results.extraInMilSymTs[tid]) {
    if (x.code !== '000000' && valid(t.symbol_set, x.code)) laterRevision.push(`${t.symbol_set}:${x.code} ${x.name}`);
  }
}
console.log(`invented codes tested: ${tested}, accepted by milsymbol: ${accepted.length}`);
console.log('examples:', accepted.slice(0, 10).join(', '));
console.log(`later-revision (non-Ver 1) codes accepted by milsymbol: ${laterRevision.length}`);
laterRevision.forEach((x) => console.log('  ', x));
