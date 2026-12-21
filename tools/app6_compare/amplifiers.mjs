// Frames, amplifiers and sector modifiers beside the standard's examples (Phase 9, stage 9.3), for the review page
// and, run by itself, as contact sheets in out/graphics (git-ignored):
//
//   node tools/app6_compare/amplifiers.mjs [beginning of a key, e.g. frame or modifier/10/1 ...]
//
// Ours comes from the app's own renderer, on an "Unspecified" symbol, so that only the part to judge is drawn.
// The standard's pictures: extract_modifiers.py. What was found is in data/app6e-v1/symbol-review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { CIVILIAN_FRAMES, CIVILIANS, TARGET_SIGNS } from '../app6_codelist/drawing.mjs';
import { drawingId } from './review.mjs';
import { contactSheets } from './sheets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const SETS = { 10: 'Land unit', 15: 'Land equipment', 20: 'Land installation', 27: 'Dismounted individual', 40: 'Activity' };
/** The column of each symbol set in tables 1-6 and 1-7 (PDF pages 83 and 84). */
const CONDITION = { 10: 2, 15: 3, 20: 4 };
/** Table 1-8 (PDF page 91): the row of each echelon. Command is only in figure 1-16. */
const ECHELON_ROW = { 11: 2, 12: 3, 13: 4, 14: 5, 15: 6, 16: 7, 17: 8, 18: 9, 21: 10, 22: 11, 23: 12, 24: 13, 25: 14 };
/** Table 1-10 (PDF pages 93 and 94): the row of each mobility indicator. */
const MOBILITY = {
  31: '93-r5', 32: '93-r6', 33: '93-r7', 34: '93-r8', 35: '93-r9', 36: '93-r10',
  41: '94-r5', 42: '94-r6', 37: '94-r7', 51: '94-r8', 52: '94-r9',
}; // prettier-ignore
const MOBILITY_COLUMN = { 1: 'c2', 3: 'c3', 4: 'c4', 6: 'c5' };
/** Headquarters, task force and feint/dummy: figures 1-7, 1-13 and 1-14. */
const STAFF = '86-1.png';
const TASK_FORCE = '89-1.png';
const DUMMY = '89-3.png';
const HQ_TF = { 1: [DUMMY], 2: [STAFF], 3: [DUMMY, STAFF], 4: [TASK_FORCE], 5: [DUMMY, TASK_FORCE], 6: [TASK_FORCE, STAFF], 7: [DUMMY, TASK_FORCE, STAFF] }; // prettier-ignore

/** What to draw: { key, group, name, page (printed), files, set, sidc, modifiers }. Files are in out/figures or out/modifiers. */
function wanted(codeList, pictures) {
  const value = (field, code) => codeList.sidcFields[field].values.find((v) => v.code === String(code)).name;
  const list = [];
  const add = (key, group, name, page, files, set, sidc, modifiers = {}, folder = 'figures') =>
    list.push({ key, group, name, page, files, set: String(set), sidc, modifiers, folder });

  for (let identity = 0; identity <= 6; identity++)
    for (const [set, name] of Object.entries(SETS))
      add(`frame/${identity}/${set}`, '1 Frames', `${value('standardIdentity', identity)}: ${name}`, 6, [`identity${identity}-${set}.png`], set, { standardIdentity: `${identity}` }); // prettier-ignore
  // Table 1-1 has no column of its own for civilian organizations: they have the frame of a land unit (3.3).
  for (let identity = 0; identity <= 6; identity++)
    add(`frame/${identity}/11`, '1 Frames', `${value('standardIdentity', identity)}: Civilian organization`, 6, [`identity${identity}-10.png`], 11, { standardIdentity: `${identity}` }); // prettier-ignore
  for (const [set, name] of Object.entries(SETS))
    add(`status/1/${set}`, '2 Status', `${value('status', 1)}: ${name}`, 7, [`status1-${set}.png`], set, { status: '1' });
  for (const [set, column] of Object.entries(CONDITION))
    for (const [status, row, alternate] of [[2, 4, 4], [3, 5, 5], [4, 6, 6], [5, null, 7]]) {
      const files = [...(row ? [`83-r${row}c${column}.png`] : []), `84-r${alternate}c${column}.png`];
      add(`status/${status}/${set}`, '2 Status', `${value('status', status)}: ${SETS[set]}`, 49, files, set, { status: `${status}` }); // prettier-ignore
    }
  add('context/3/20', '2 Status', value('context', 3), 51, ['85-2.png'], 20, { context: '3', standardIdentity: '6' });
  add('context/4/20', '2 Status', value('context', 4), 51, ['85-4.png'], 20, { context: '4', standardIdentity: '4' });

  for (const [code, files] of Object.entries(HQ_TF))
    add(`staff/${code}/10`, '3 Headquarters, task force, feint', value('hqTfDummy', code), 52, files, 10, { hqTfDummy: code }); // prettier-ignore
  add('staff/2/20', '3 Headquarters, task force, feint', `${value('hqTfDummy', 2)}: ${SETS[20]}`, 52, ['86-2.png'], 20, { hqTfDummy: '2' }); // prettier-ignore

  for (const v of codeList.sidcFields.amplifier.values) {
    if (v.kind === 'echelon') {
      const row = ECHELON_ROW[v.code];
      add(`echelon/${v.code}`, '4 Echelon', v.name, row ? 57 : 56, [row ? `91-r${row}c3.png` : '90-4.png'], 10, { amplifier: v.code }); // prettier-ignore
    } else if (v.kind === 'mobility') {
      const [page, row] = MOBILITY[v.code].split('-');
      for (const [identity, column] of Object.entries(MOBILITY_COLUMN))
        add(`mobility/${v.code}/${identity}`, '5 Mobility', `${v.name}: ${value('standardIdentity', identity)}`, page - 34, [`${page}-${row}${column}.png`], 10, { amplifier: v.code, standardIdentity: identity }); // prettier-ignore
    } else if (v.kind === 'leadership') {
      add(`leadership/${v.code}`, '6 Other amplifiers', v.name, 66, ['100-1.png'], 27, { amplifier: v.code });
    }
  }
  for (const [text, row] of [['+', 2], ['-', 3], ['±', 4]])
    add(`reinforced/${text}`, '6 Other amplifiers', `Reinforced or reduced (field F): ${text}`, 58, [`92-r${row}c6.png`], 10, { amplifier: '16' }, { F: text }); // prettier-ignore
  add('direction/Q', '6 Other amplifiers', 'Direction of movement (field Q)', 54, ['88-1.png'], 10, {}, { Q: '060' });

  for (const s of codeList.symbolSets)
    for (const sector of [1, 2])
      for (const m of s[`sector${sector}`]?.modifiers ?? []) {
        const picture = pictures[`${s.code}-${sector}-${m.code}`];
        // Those of the control measures are placeholders (stage 4.2a).
        if (m.code === '00' || s.code === '25') continue;
        add(`modifier/${s.code}/${sector}/${m.code}`, `7 Modifiers, ${s.code} sector ${sector}`, `${m.code} ${m.name}`, picture?.page, picture ? [picture.file] : [], s.code, { [`sector${sector}`]: m.code }, {}, 'modifiers'); // prettier-ignore
      }
  for (const sector of [1, 2])
    for (const m of codeList.commonModifiers[`sector${sector}`].modifiers) {
      const picture = pictures[`common-${sector}-${m.code}`];
      const sidc = { [`sector${sector}`]: m.code.slice(1), [`commonSector${sector}`]: m.code[0] };
      add(`modifier/common/${sector}/${m.code}`, `7 Modifiers, common sector ${sector}`, `${m.code} ${m.name}`, picture?.page, picture ? [picture.file] : [], 10, sidc, {}, 'modifiers'); // prettier-ignore
    }
  return list;
}

/** The items for the review page. Empty, with a hint, while the pictures of the standard are missing. */
export async function amplifierItems() {
  const index = path.join(here, 'out/modifiers.json');
  if (!fs.existsSync(index)) {
    console.log('No pictures of frames and modifiers yet: run extract_modifiers.py (README.md).');
    return [];
  }
  const codeList = read('data/app6e-v1/codelist.json');
  const found = read('data/app6e-v1/symbol-review.json').amplifiers;
  const { modifiers: own, targetSigns } = read('data/app6e-v1/own-modifiers.json');
  const list = wanted(codeList, JSON.parse(fs.readFileSync(index, 'utf8')));
  const keys = new Set(list.map((w) => w.key));
  const unknown = Object.keys({ ...found.different, ...found.small }).filter((k) => !keys.has(k));
  if (unknown.length) throw new Error(`symbol-review.json names what does not exist: ${unknown.join(' ')}`);
  const vite = await createServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  try {
    const { plainSidc } = await vite.ssrLoadModule('/src/symbols/sidc.ts');
    const { milsymbolRenderer } = await vite.ssrLoadModule('/src/symbols/milsymbolRenderer.ts');
    const { SymbolGraphic } = await vite.ssrLoadModule('/src/canvas/SymbolShape.tsx');
    return list.map((w) => {
      // Our correction, shown before it is approved; the verdict is about the correction itself.
      const sign = own[w.key.replace(/^modifier\//, '')];
      const target = targetSigns[TARGET_SIGNS[w.key]];
      const correction = sign ?? target ?? (CIVILIAN_FRAMES.includes(w.key) ? CIVILIANS : undefined);
      const approved = sign ? { ownModifiers: [w.sidc.sector1 ? 'sector1' : 'sector2'] } : { standardCivilians: true, targetSigns: true };
      const picture = milsymbolRenderer.draw({ sidc: { ...plainSidc(w.set, '000000'), ...w.sidc }, modifiers: w.modifiers }, approved);
      const b = picture.bounds;
      const svg = renderToStaticMarkup(createElement(SymbolGraphic, { drawing: { state: 'drawn', issues: [], ...picture } }));
      return {
        key: w.key,
        set: w.set,
        setName: 'Frames and amplifiers',
        code: w.key,
        name: w.name,
        page: w.page ?? null,
        files: w.files,
        folder: w.folder,
        type: `~${w.group}`,
        typeName: w.group.slice(2),
        amplifier: drawingId(correction ?? svg),
        ...(correction
          ? { corrected94: true, note: `Corrected. The library: ${found.different[w.key]} Ours is used in the app once you mark it “same”.` }
          : noteOf(found, w.key)),
        viewBox: `${b.x - picture.anchor.x} ${b.y - picture.anchor.y} ${b.w} ${b.h}`,
        svg,
        difference: null,
      };
    });
  } finally {
    await vite.close();
  }
}

/** What was found for a key: `different` is for the owner to judge, `small` is only told. */
export const noteOf = ({ different, small }, key) =>
  different[key] ? { note: different[key], judge: true } : small[key] ? { note: small[key] } : {};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const begin = process.argv.slice(2);
  const items = (await amplifierItems()).filter((i) => !begin.length || begin.some((b) => i.key.startsWith(b)));
  await contactSheets(
    items.map((i) => ({ ...i, label: `${i.key} ${i.name}` })),
    'amplifiers',
    { perPage: 48, columns: 6, height: 110 },
  );
}
