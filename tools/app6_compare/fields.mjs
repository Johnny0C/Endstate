// The single control measures with all their text fields filled in (decision 33), for the review page: is
// each text in the place that the standard's template gives it? Made anew each time the page is started.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { drawingId } from './review.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Texts like those in the standard's examples. */
const SAMPLE = {
  AP: 'AB1234', AP1: '-01', C: '3', G: 'BOM', H: 'WEAPONS', H1: 'MED', Q: '090', T: '7', T1: '2BDE',
  V: 'IED', W: '080700ZMAY2026', W1: '120700ZMAY2026', X: '900FT AGL', Y: '31UFS10211948',
};
/** The text in field H where the template gives it little room or another use. */
const H = { 182600: '19', 212800: 'AB', 270701: '+S' };
for (let c = 213500; c <= 213515; c++) H[c] = 'HOT';

export async function fieldItems() {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const icons = read('tools/app6_compare/out/icons.json');
  const codeList = read('data/app6e-v1/codelist.json');
  const vite = await createServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  try {
    const load = (p) => vite.ssrLoadModule(p);
    const { indexCodeList } = await load('/src/symbols/codelist.ts');
    const { plainSidc } = await load('/src/symbols/sidc.ts');
    const { pointFieldData, pointFieldIds, pointSlots } = await load('/src/symbols/pointFields.ts');
    const { createSymbolEngine } = await load('/src/symbols/engine.ts');
    const { milsymbolRenderer, ownRenderer } = await load('/src/symbols/milsymbolRenderer.ts');
    const { SymbolGraphic, drawingBounds } = await load('/src/canvas/SymbolShape.tsx');
    const list = indexCodeList(codeList);
    const engine = createSymbolEngine(list, [milsymbolRenderer, ownRenderer]);
    const set = codeList.symbolSets.find((s) => s.code === '25');
    return Object.entries(pointFieldData.points).flatMap(([code, { page }]) => {
      const modifiers = Object.fromEntries(pointFieldIds(code).map((id) => [id, (id === 'H' && H[code]) || SAMPLE[id]]));
      // Hostile, so that field N shows as well.
      const hostile = pointSlots(code).some((s) => s.field === 'N');
      const sidc = { ...plainSidc('25', code), standardIdentity: hostile ? '6' : '3' };
      const drawing = engine.drawing({ sidc, modifiers });
      if (drawing.state !== 'drawn') return [];
      const b = drawingBounds(drawing);
      return {
        key: `25:${code}+fields`,
        set: '25',
        setName: set.name,
        code,
        name: set.entities.find((e) => e.code === code).name,
        page,
        files: icons[`25:${code}`]?.files ?? [],
        fields: drawingId(pointSlots(code)),
        issues: drawing.issues.map((i) => i.field),
        viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`,
        svg: renderToStaticMarkup(createElement(SymbolGraphic, { drawing })),
        difference: null,
      };
    });
  } finally {
    await vite.close();
  }
}
