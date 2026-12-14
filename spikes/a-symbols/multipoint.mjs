// Quick check: can mil-sym-ts render multipoint control measures to SVG without a map?
import fs from 'node:fs';
import * as R from '@armyc2.c5isr.renderer/mil-sym-ts';
const { WebRenderer, Modifiers } = R;
const cases = [['25', '110100', 'Boundary', '0.001,0.010 0.020,0.012 0.040,0.009'],
               ['25', '140300', 'Phase line', '0.001,0.020 0.040,0.021'],
               ['25', '150200', 'Assembly area', '0.010,0.030 0.020,0.034 0.025,0.028 0.012,0.026']];
fs.mkdirSync('out', { recursive: true });
for (const [ss, e, label, pts] of cases) {
  const code = `1403${ss}0000${e}`.padEnd(30, '0');
  const mods = new Map([[Modifiers.T_UNIQUE_DESIGNATION_1, 'PL BLUE']]);
  const out = WebRenderer.RenderSymbol2D('id', label, '', code, pts, 1000, 1000, '0,0,0.05,0.05', mods, new Map(), WebRenderer.OUTPUT_FORMAT_GEOSVG);
  fs.writeFileSync(`out/mp-${e}.txt`, out);
  console.log(label, code, '->', out.length, 'chars:', out.slice(0, 260).replace(/\s+/g, ' '));
}
