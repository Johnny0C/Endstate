// Pictures of our lines and areas next to the standard's template and example (Phase 5). It judges nothing: a
// person looks at them. Needs out/icons from extract_icons.py. Writes out/graphics/<name>-<n>.png (git-ignored).
//
//   node tools/app6_compare/graphics.mjs [--enemy] [--planned] [--empty] [--smooth] [--top] [--large] [--label=6] [code ...]
//
// The pink numbers are the points. Without codes it draws all 302, 33 on a page; with --large 12 on a page. A code
// may also be a beginning: 34 is all mission tasks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { withGraphics } from './lines.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (flag) => args.includes(`--${flag}`);
const wanted = args.filter((a) => /^\d{2,6}$/.test(a));
const labelMm = Number(args.find((a) => a.startsWith('--label='))?.slice(8) ?? 3);
const outDir = path.join(here, 'out/graphics');
fs.mkdirSync(outDir, { recursive: true });

/** With --smooth: more bends than the usual example points have. */
const CURVY = Object.fromEntries(
  Object.entries({
    axis: [[94, 12], [72, 38], [40, 30], [8, 58], [94, 38]],
    arrowLine: [[94, 12], [72, 38], [40, 30], [8, 58]],
  }).map(([rule, points]) => [rule, points.map(([x, y]) => ({ x, y }))]),
); // prettier-ignore
const picture = (code, i) => {
  const file = path.join(here, `out/icons/25-${code}-${i}.png`);
  return fs.existsSync(file)
    ? `<img src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">`
    : '<i>no picture</i>';
};

const cells = await withGraphics(({ graphics, canBeSmooth, reviewGraphic, draw }) => {
  const all = Object.keys(graphics);
  const codes = wanted.length
    ? all.filter((c) => wanted.some((w) => c.startsWith(w)))
    : has('smooth')
      ? all.filter(canBeSmooth)
      : all;
  return codes.map((code) => {
    const example = reviewGraphic(code, labelMm);
    const { svg } = draw({
      ...example,
      sidc: {
        ...example.sidc,
        ...(has('enemy') ? { standardIdentity: '6' } : {}),
        ...(has('planned') ? { status: '1' } : {}),
        ...(has('empty') ? { sector1: '00', sector2: '00' } : {}),
      },
      ...(has('empty') ? { modifiers: {} } : {}),
      points: (has('smooth') && CURVY[graphics[code].rule]) || example.points,
      smooth: has('smooth'),
      textTop: has('top'),
    });
    return `<div class="c"><b>${code}</b><div class="r">${picture(code, 1)}${picture(code, 2)}
      <svg viewBox="-12 -12 124 94" font-family="Arial">${svg}</svg></div></div>`;
  });
});

const large = has('large');
const perPage = large ? 12 : 33;
const [pictures, width, height] = large ? [250, 262, 200] : wanted.length ? [50, 420, 320] : [150, 215, 165];
const name = ['graphics', ...['enemy', 'planned', 'empty', 'smooth', 'top'].filter(has)].join('-');
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1590, height: 500 } });
  for (let i = 0; i * perPage < cells.length; i++) {
    await page.setContent(`<style>body{margin:4px;font:12px Arial}
      .g{display:grid;grid-template-columns:${large ? '1fr 1fr' : '1fr 1fr 1fr'};gap:4px}
      .c{border:1px solid #999}.r{display:flex;align-items:center}
      img,i{width:${pictures}px;max-height:${height}px;object-fit:contain}
      svg{width:${width}px;height:${height}px}</style>
      <div class="g">${cells.slice(i * perPage, (i + 1) * perPage).join('')}</div>`);
    await page.screenshot({ path: path.join(outDir, `${name}-${i + 1}.png`), fullPage: true });
  }
  console.log(`${cells.length} graphics in ${path.relative(process.cwd(), outDir)}`);
} finally {
  await browser.close();
}
