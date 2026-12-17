// Pictures of our lines and areas next to the standard's template and example (Phase 5). It judges nothing: a
// person looks at them. Needs out/icons from extract_icons.py. Writes out/graphics/<name>-<n>.png (git-ignored).
//
//   node tools/app6_compare/graphics.mjs [--enemy] [--planned] [--empty] [--smooth] [code ...]
//
// The pink numbers are the points. Without codes it draws all 302, 33 on a page.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (flag) => args.includes(`--${flag}`);
const wanted = args.filter((a) => /^\d{6}$/.test(a));
const outDir = path.join(here, 'out/graphics');
fs.mkdirSync(outDir, { recursive: true });

const TEXTS = {
  T: 'Raven', T1: '2 BDE', T2: 'II CORPS', H: 'INFO', V: 'M1A2', W: '240400ZMAY2026', W1: '250300ZMAY2026',
  X: '500FTAGL', X1: '3000FTAGL', X2: 'GL', X3: 'GL', AM: '1200', AM1: '2800', AM2: '3400', AM3: '5000',
  AP: 'AB1234', Y: '32UMB12341234',
}; // prettier-ignore
/** With --smooth: more bends than the usual example points have. */
const CURVY = Object.fromEntries(
  Object.entries({
    axis: [[94, 12], [72, 38], [40, 30], [8, 58], [94, 38]],
    arrowLine: [[94, 12], [72, 38], [40, 30], [8, 58]],
  }).map(([rule, points]) => [rule, points.map(([x, y]) => ({ x, y }))]),
); // prettier-ignore
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const markup = (parts) =>
  parts
    .map((p) => {
      const attrs = Object.entries(p.attrs)
        .map(([k, v]) => ` ${kebab(k)}="${v}"`)
        .join('');
      if (p.tag === 'g') return `<g${attrs}>${markup(p.children)}</g>`;
      return p.tag === 'text' ? `<text${attrs}>${escape(p.text)}</text>` : `<${p.tag}${attrs}/>`;
    })
    .join('');
const picture = (code, i) => {
  const file = path.join(here, `out/icons/25-${code}-${i}.png`);
  return fs.existsSync(file)
    ? `<img src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">`
    : '<i>no picture</i>';
};

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
// The library measures its own texts, which we do not use, on a canvas that Node does not have.
globalThis.document = {
  createElement: () => ({ getContext: () => ({ measureText: (t) => ({ width: t.length * 7 }) }) }),
};
let browser;
try {
  const load = (file) => server.ssrLoadModule(`/src/symbols/${file}.ts`);
  const { loadCodeList } = await load('codelist');
  const { createGraphicEngine } = await load('graphicEngine');
  const { loadGraphicLibrary } = await load('graphicLibrary');
  const { mmPerUnit } = await load('graphicUnits');
  const { samplePoints } = await load('graphicSamples');
  const { graphicsData, graphicFieldIds, takesEchelon, takesModifier, canBeSmooth } = await load('graphics');
  const { plainSidc } = await load('sidc');
  const engine = createGraphicEngine(await loadCodeList(), await loadGraphicLibrary());

  const cell = (code) => {
    const full = !has('empty');
    const points = (has('smooth') && CURVY[graphicsData.graphics[code].rule]) || samplePoints(code);
    const drawing = engine.drawing({
      sidc: {
        ...plainSidc('25', code),
        ...(has('enemy') ? { standardIdentity: '6' } : {}),
        ...(has('planned') ? { status: '1' } : {}),
        ...(takesEchelon(code) ? { amplifier: '18' } : {}),
        ...(full && takesModifier(code, 'sector1') ? { sector1: code.startsWith('15') ? '04' : '16' } : {}),
        ...(full && takesModifier(code, 'sector2') ? { sector2: '03' } : {}),
      },
      modifiers: full ? Object.fromEntries(graphicFieldIds(code).map((id) => [id, TEXTS[id] ?? id])) : {},
      points,
      smooth: has('smooth'),
    });
    const ours =
      drawing.state === 'drawn'
        ? `<g transform="translate(${points[0].x} ${points[0].y}) scale(${mmPerUnit({})})">${markup(drawing.parts)}</g>`
        : `<text x="5" y="35" font-size="5">placeholder: ${drawing.reason}</text>`;
    const dots = points.map(
      (p, i) =>
        `<circle cx="${p.x}" cy="${p.y}" r=".8"/><text x="${p.x + 1}" y="${p.y - 1}" font-size="3.5">${i + 1}</text>`,
    );
    return `<div class="c"><b>${code}</b><div class="r">${picture(code, 1)}${picture(code, 2)}
      <svg viewBox="-12 -12 124 94" font-family="Arial">${ours}<g fill="#f0f">${dots.join('')}</g></svg></div></div>`;
  };

  const all = Object.keys(graphicsData.graphics);
  const codes = wanted.length ? wanted : has('smooth') ? all.filter(canBeSmooth) : all;
  const name = ['graphics', ...['enemy', 'planned', 'empty', 'smooth'].filter(has)].join('-');
  browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1590, height: 500 } });
  for (let i = 0; i * 33 < codes.length; i++) {
    await page.setContent(`<style>body{margin:4px;font:12px Arial}.g{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px}
      .c{border:1px solid #999}.r{display:flex;align-items:center}img,i{width:${wanted.length ? 50 : 150}px;max-height:150px;object-fit:contain}
      svg{width:${wanted.length ? 420 : 215}px;height:${wanted.length ? 320 : 165}px}</style><div class="g">${codes.slice(i * 33, i * 33 + 33).map(cell).join('')}</div>`);
    await page.screenshot({ path: path.join(outDir, `${name}-${i + 1}.png`), fullPage: true });
  }
  console.log(`${codes.length} graphics in ${path.relative(process.cwd(), outDir)}`);
} finally {
  await browser?.close();
  await server.close();
}
