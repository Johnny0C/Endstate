// Spike (d) runner: loads bench.html with 2,000 / 5,000 / 10,000 objects in Microsoft Edge and runs the
// scenarios in bench.js. Prints one summary line per scenario; details go to out/results.json.
// Note: headless rendering may use a software rasteriser; treat fps as a conservative figure and
// confirm by opening bench.html by hand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, 'bench.html')).href;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const results = [];
const line = (n, name, r) => {
  results.push({ n, name, ...r });
  const parts = Object.entries(r).map(([k, v]) => `${k}=${v}`).join(' ');
  console.log(`${String(n).padStart(6)}  ${name.padEnd(22)} ${parts}`);
};

for (const n of [2000, 5000, 10000]) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`${url}?n=${n}`);
  await page.waitForFunction(() => window.bench);
  line(n, 'setup', await page.evaluate(() => window.bench.setup));
  line(n, 'pan (fit view)', await page.evaluate(() => window.bench.pan()));
  line(n, 'zoom in/out', await page.evaluate(() => window.bench.zoom()));
  line(n, 'pan (zoomed in x6)', await page.evaluate(() => window.bench.zoomedInPan()));
  line(n, 'pan, GPU gesture', await page.evaluate(() => window.bench.panFast()));
  line(n, 'zoom, GPU gesture', await page.evaluate(() => window.bench.zoomFast()));
  line(n, 'click hit test', await page.evaluate(() => window.bench.hitTest()));
  line(n, 'marquee 10% of page', await page.evaluate(() => window.bench.marquee(0.1)));
  line(n, 'drag selection', await page.evaluate(() => window.bench.drag()));
  line(n, 'drag sel., drag layer', await page.evaluate(() => window.bench.dragFast()));
  line(n, 'marquee 100% of page', await page.evaluate(() => window.bench.marquee(1)));
  line(n, 'drag selection', await page.evaluate(() => window.bench.drag()));
  line(n, 'drag sel., drag layer', await page.evaluate(() => window.bench.dragFast()));
  await page.evaluate(() => window.bench.selectOne());
  line(n, 'drag 1 object', await page.evaluate(() => window.bench.drag()));
  line(n, 'drag 1, drag layer', await page.evaluate(() => window.bench.dragFast()));

  // Real input path once: mouse-drag an object through pointer events and check that it moved.
  const moved = await page.evaluate(() => {
    window.bench.fit();
    const any = document.querySelector('g[data-id] use').closest('g');
    const r = any.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const g = document.elementFromPoint(x, y).closest('g[data-id]'); // topmost object under the cursor
    return { id: g.dataset.id, x, y, before: g.getAttribute('transform') };
  });
  await page.mouse.move(moved.x, moved.y);
  await page.mouse.down();
  await page.mouse.move(moved.x + 80, moved.y + 40, { steps: 10 });
  await page.mouse.up();
  const after = await page.evaluate((id) => document.querySelector(`g[data-id="${id}"]`).getAttribute('transform'), moved.id);
  line(n, 'real mouse drag', { ok: after !== moved.before });
  await page.close();
}
await browser.close();
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(path.join(here, 'out/results.json'), JSON.stringify(results, null, 1));
