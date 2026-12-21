// Pairs of pictures, the standard's and ours, on contact sheets for a person to look at.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** `items`: { label, folder, files, svg, viewBox }. Writes out/graphics/<name>-<n>.png, `perPage` on a page. */
export async function contactSheets(items, name, { perPage = 20, columns = 4, height = 180 } = {}) {
  const dir = path.join(out, 'graphics');
  fs.mkdirSync(dir, { recursive: true });
  const picture = (folder, f) =>
    `<img src="data:image/png;base64,${fs.readFileSync(path.join(out, folder, f)).toString('base64')}">`;
  const cells = items.map(
    (i) => `<div class="c"><b>${escape(i.label)}</b><div class="r">${
      i.files.length ? i.files.map((f) => picture(i.folder, f)).join('') : '<i>no picture</i>'
    }<svg viewBox="${i.viewBox}">${i.svg}</svg></div></div>`,
  );
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1560, height: 1050 } });
    for (let i = 0; i * perPage < cells.length; i++) {
      await page.setContent(`<style>body{margin:4px;font:12px Arial}.g{display:grid;grid-template-columns:repeat(${columns},1fr);gap:4px}
        .c{border:1px solid #999;overflow:hidden}.r{display:flex;align-items:center;justify-content:space-around}b{white-space:nowrap}
        img,svg,i{flex:1;min-width:0;height:${height}px;object-fit:contain}</style>
        <div class="g">${cells.slice(i * perPage, (i + 1) * perPage).join('')}</div>`);
      await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
      await page.screenshot({ path: path.join(dir, `${name}-${i + 1}.png`), fullPage: true });
    }
    console.log(`${cells.length} pairs in ${Math.ceil(cells.length / perPage)} pictures: ${path.relative(process.cwd(), dir)}`);
  } finally {
    await browser.close();
  }
}
