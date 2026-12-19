// Performance check in the real app (plan 3, stage 3.7; target from spike d: 2,000 objects at about
// 60 fps). Builds the app, fills a sketch through the browser's database, and drives Microsoft Edge
// with real mouse and wheel input while the page records its frame times.
//   npm run perf            2,000 and 5,000 objects
//   npm run perf -- 10000   another size
//   PERF_KIND=symbols       only APP-6 symbols, 12 kinds in 4 identities (stage 4.3)
//   PERF_KIND=graphics      only lines and areas of the standard, 10 kinds, each with its own points (stage 5.7)
//   PERF_KIND=mix           drawings, symbols, and lines and areas, a third each (stage 5.7)
//   PERF_ONLY=export        only the export timings (stage 8.6), without the gestures
//   PERF_ONLY=file          only the project file timings (stage 9.1): export, open, import
//   --browser=chrome|firefox another browser than Edge (stage 9.2; also BROWSER=)
// After the gestures on the sheet, each size is exported as PDF, SVG, PNG and JPG (150 dpi): time from
// pressing Export to the download, and the file size (stage 8.6). The files are kept in out/.
// Then the project file (stage 9.1): its export time and size, opening the project from the list, and
// importing the file, each until every object is on the page.
// Prints one line per scenario; details go to out/perf.json (git-ignored). Headless Edge may draw
// without the graphics card, so read the numbers as conservative. Not part of `npm run e2e`:
// timings depend on the computer, so they are judged by a person, not by pass/fail.
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright-core';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4174;
const base = `http://localhost:${PORT}/`;
const sizes = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map(Number)
  .filter(Boolean);
const results = [];
const BROWSER = process.argv.find((a) => a.startsWith('--browser='))?.slice(10) ?? process.env.BROWSER ?? 'msedge';
if (!['msedge', 'chrome', 'firefox'].includes(BROWSER)) throw new Error(`BROWSER=${BROWSER}?`);
const ONLY_FILE = process.env.PERF_ONLY === 'file';
// Both leave out the gestures.
const ONLY_EXPORT = process.env.PERF_ONLY === 'export' || ONLY_FILE;
const KIND = process.env.PERF_KIND ?? (process.env.PERF_SYMBOLS ? 'symbols' : 'drawings');
if (!['drawings', 'symbols', 'graphics', 'mix'].includes(KIND)) throw new Error(`PERF_KIND=${KIND}?`);

if (!process.env.PERF_NO_BUILD) execSync('npx vite build', { cwd: repo, stdio: 'pipe' });
const server = spawn(
  process.execPath,
  [path.join(repo, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'],
  { cwd: repo, stdio: 'ignore' },
);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'endstate-perf-'));
let ctx;

/** Creates a project through the dialog and returns its address. */
async function newProject(page, title, { blank, paper, orientation }) {
  await page.goto(base);
  await page.getByRole('button', { name: 'New project' }).click();
  const dlg = page.locator('dialog[open]');
  await dlg.getByLabel('Title').fill(title);
  if (blank) await dlg.getByText('Blank canvas', { exact: true }).click();
  await dlg.getByLabel('Paper').selectOption(paper);
  await dlg.getByText(orientation, { exact: true }).click();
  await dlg.getByRole('button', { name: 'Create' }).click();
  await page.waitForSelector('.project-page', { timeout: 8000 });
  return page.url();
}

/**
 * Writes `n` mixed objects into every given sketch, spread over 10 layers: boxes and ellipses, filled
 * areas, dashed polylines, freehand lines of 40 points, arrows and text.
 */
const fill = (page, projectId, sketchIds, n) =>
  page.evaluate(
    async ([pid, ids, count, kinds]) => {
      const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('endstate-db');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      const ask = (req) =>
        new Promise((ok, fail) => {
          req.onsuccess = () => ok(req.result);
          req.onerror = () => fail(req.error);
        });
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const project = await ask(db.transaction('projects').objectStore('projects').get(pid));
      const rows = [];
      for (const sketch of project.sketches.filter((s) => ids.includes(s.id))) {
        const layers = Array.from({ length: 10 }, (_, i) => ({
          kind: 'layer',
          id: crypto.randomUUID(),
          name: `Layer ${i + 1}`,
          visible: true,
          locked: false,
          opacity: 1,
          objectIds: [],
        }));
        const objects = [];
        for (let i = 0; i < count; i++) {
          const layer = layers[i % 10];
          const id = crypto.randomUUID();
          layer.objectIds.push(id);
          const x = rnd() * (sketch.widthMm - 35);
          const y = rnd() * (sketch.heightMm - 25);
          const p = (dx, dy) => ({ x: x + dx, y: y + dy });
          const color = ['#000000', '#0070C0', '#D00000', '#008A3E'][i % 4];
          const stroke = { color, widthMm: 0.5, dash: 'solid' };
          const o = { id, layerId: layer.id, hidden: false, locked: false, kind: 'drawing' };
          const shapes = [
            { shape: 'rect', x, y, w: 18, h: 11, rotation: 0, stroke },
            {
              shape: 'ellipse',
              cx: x + 9,
              cy: y + 6,
              rx: 9,
              ry: 6,
              rotation: 0,
              stroke,
              fill: { color: `${color}40` },
            },
            {
              shape: 'polygon',
              points: [p(0, 0), p(25, 4), p(20, 20), p(3, 15)],
              stroke,
              fill: { color: `${color}40` },
            },
            {
              shape: 'polyline',
              points: [p(0, 0), p(10, 8), p(20, 3), p(30, 12)],
              stroke: { ...stroke, dash: 'dashed' },
            },
            {
              shape: 'freehand',
              points: Array.from({ length: 40 }, (_, k) => p(k * 0.7, 6 + 5 * Math.sin(k / 4))),
              stroke,
            },
            { shape: 'line', points: [p(0, 0), p(22, 12)], stroke, endArrow: 'filled' },
            {
              shape: 'text',
              x,
              y,
              rotation: 0,
              text: `Eenheid ${i}`,
              color,
              font: {
                family: 'Arimo',
                sizePt: 10,
                bold: false,
                italic: false,
                underline: false,
                align: 'left',
              },
            },
          ];
          const kind = kinds === 'mix' ? ['drawings', 'symbols', 'graphics'][Math.floor(i / 10) % 3] : kinds;
          if (kind === 'graphics') {
            // Boundary, phase line, assembly area, axis (smooth), obstacle belt and line, ditch, CBRN area,
            // fire support line, area of operations. Own points for each, so that no drawing is reused.
            const j = () => rnd() * 4;
            const line = [p(j(), 12 + j()), p(10 + j(), j()), p(22 + j(), 12 + j()), p(30 + j(), 4 + j())];
            const area = [
              p(j(), 3 + j()),
              p(15 + j(), j()),
              p(30 + j(), 4 + j()),
              p(26 + j(), 18 + j()),
              p(5 + j(), 16 + j()),
            ];
            const axis = [p(30, 5 + j()), p(15 + j(), 12 + j()), p(0, 10 + j()), p(25, 14 + j())];
            const [entity, points, text] = [
              ['110100', line, { T: '1', T1: '2' }],
              ['140300', line, { T: `${i % 50}` }],
              ['150200', area, { T: `${i % 50}` }],
              ['151404', axis, { T: `${i % 50}` }],
              ['270100', area, {}],
              ['290100', line, {}],
              ['290201', line, {}],
              ['271701', area, {}],
              ['260100', line, { T2: `${i % 50}` }],
              ['120100', area, { T: `${i % 50}` }],
            ][(i + Math.floor(i / 10)) % 10];
            const sidc = {
              version: '14',
              context: '0',
              standardIdentity: '36'[i % 2],
              symbolSet: '25',
              status: `${Math.floor(i / 2) % 2}`,
              hqTfDummy: '0',
              amplifier: entity === '110100' ? '16' : '00',
              entity,
              sector1: '00',
              sector2: '00',
              commonSector1: '0',
              commonSector2: '0',
            };
            objects.push({
              ...o,
              kind: 'tacticalGraphic',
              sidc,
              points,
              modifiers: text,
              ...(entity === '151404' ? { smooth: true } : {}),
            });
            continue;
          }
          if (kind === 'symbols') {
            const entity = ['121100', '120500', '130300', '140700', '150600', '160600'][i % 6];
            const sidc = {
              version: '14',
              context: '0',
              standardIdentity: '3641'[i % 4],
              symbolSet: '10',
              status: '0',
              hqTfDummy: '0',
              amplifier: i % 12 < 6 ? '00' : '15',
              entity,
              sector1: '00',
              sector2: '00',
              commonSector1: '0',
              commonSector2: '0',
            };
            const modifiers = { T: `${i % 50}` };
            objects.push({ ...o, kind: 'symbol', sidc, x: x + 15, y: y + 10, sizeMm: 10, modifiers });
            continue;
          }
          objects.push({ ...o, ...shapes[i % shapes.length] });
        }
        sketch.layerTree = layers;
        rows.push({ id: sketch.id, projectId: pid, objects });
      }
      const tx = db.transaction(['projects', 'sketches'], 'readwrite');
      tx.objectStore('projects').put(project);
      for (const row of rows) tx.objectStore('sketches').put(row);
      await new Promise((ok, fail) => {
        tx.oncomplete = ok;
        tx.onerror = () => fail(tx.error);
      });
      db.close();
    },
    [projectId, sketchIds, n, KIND],
  );

/** Runs `gesture` while the page records its frames: average fps and the slowest frame. */
async function frames(page, gesture) {
  await page.evaluate(() => {
    const rec = (window.__rec = { t: [], on: true });
    const tick = (t) => {
      rec.t.push(t);
      if (rec.on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await gesture();
  const t = await page.evaluate(() => {
    window.__rec.on = false;
    return window.__rec.t;
  });
  const gaps = t.slice(1).map((x, i) => x - t[i]);
  const fps = gaps.length ? Math.round(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)) : 0;
  return { fps, worstMs: Math.round(Math.max(0, ...gaps)) };
}

/** How long one action takes until the next frame is on screen. */
async function settle(page, action) {
  const t0 = Date.now();
  await action();
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  return { ms: Date.now() - t0 };
}

const line = (what, name, r) => {
  results.push({ what, name, ...r });
  const parts = Object.entries(r).map(([k, v]) => `${k}=${v}`);
  console.log(`${what.padEnd(24)} ${name.padEnd(32)} ${parts.join('  ')}`);
};

/** Exports the open sheet through the dialog: seconds until the download, and its size in kB. */
async function exportTiming(page, format) {
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByTestId('menu-export-picture').click();
  await page.getByTestId('picture-format').selectOption(format);
  await page.getByTestId('picture-sheet').check();
  if (format === 'png' || format === 'jpg') await page.getByTestId('picture-dpi').selectOption('150');
  const start = Date.now();
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 300_000 }),
    page.getByTestId('picture-submit').click(),
  ]);
  const kept = path.join(repo, `out/perf-export-${KIND}.${format}`);
  await file.saveAs(kept);
  const size = fs.statSync(kept).size;
  return { seconds: ((Date.now() - start) / 1000).toFixed(1), kB: Math.round(size / 1024) };
}

/** Exports the open project as a project file: seconds until the download, and its size in kB. */
async function projectFileTiming(page, n) {
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByTestId('menu-export').click();
  const start = Date.now();
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 300_000 }),
    page.getByTestId('export-submit').click(),
  ]);
  const kept = path.join(repo, `out/perf-project-${KIND}-${n}.endstate`);
  await file.saveAs(kept);
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  await page.keyboard.press('Escape');
  return { seconds, kB: Math.round(fs.statSync(kept).size / 1024), path: kept };
}

/** Waits until the sheet shows all `n` objects. */
const allOnPage = (page, n) =>
  page.waitForFunction(
    (count) => document.querySelectorAll('[data-testid="paper"] [data-object-id]').length >= count,
    n,
    { timeout: 300_000 },
  );

/** Drags from a to b and back in small steps, as a hand would. */
async function dragPath(page, a, d, steps = 60) {
  for (let i = 1; i <= steps; i++) {
    const k = Math.sin((i / steps) * Math.PI);
    await page.mouse.move(a.x + d.x * k + i * 0.2, a.y + d.y * k);
  }
}

const centre = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** A point where the first selected object, or the lowest object in the z-order, can be pressed. */
const reach = (page, which) =>
  page.evaluate((w) => {
    const editor = document.querySelector('[data-testid="selection-editor"]');
    const selected = new Set(editor.dataset.selectedIds.split(' '));
    for (const el of document.querySelectorAll('[data-hit-id]')) {
      if (w === 'selected' && !selected.has(el.dataset.hitId)) continue;
      const r = el.getBoundingClientRect();
      for (let i = 0; i < 100; i++) {
        const p = { x: r.left + (r.width * (i % 10)) / 9, y: r.top + (r.height * Math.floor(i / 10)) / 9 };
        if (document.elementFromPoint(p.x, p.y)?.closest('[data-hit-id]') === el) return p;
      }
    }
    throw new Error(`no ${w} object can be reached`);
  }, which);

/** Pan, zoom and (with the Select tool in the sketch) clicking, selecting, dragging and resizing. */
async function scenarios(page, what) {
  const canvas = await centre(page.getByTestId('canvas'));
  const count = async () =>
    Number(await page.getByTestId('selection-editor').getAttribute('data-selected-count'));
  const body = () => page.evaluate(() => document.activeElement?.blur?.());

  line(
    what,
    'wheel zoom',
    await frames(page, async () => {
      await page.mouse.move(canvas.x, canvas.y);
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, i < 25 ? -60 : 60);
        await page.waitForTimeout(12);
      }
    }),
  );
  await page.waitForTimeout(800);
  line(
    what,
    'pan (zoomed in)',
    await frames(page, async () => {
      await page.mouse.down({ button: 'middle' });
      await dragPath(page, canvas, { x: 250, y: 120 });
      await page.mouse.up({ button: 'middle' });
    }),
  );
  await page.getByLabel('Zoom').selectOption('fit');
  await page.waitForTimeout(500);

  // An object near the middle of the view, by a point on its outline.
  const spot = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="selection-editor"]').getBoundingClientRect();
    const view = document.querySelector('[data-testid="canvas"]').getBoundingClientRect();
    const cx = (Math.max(svg.left, view.left) + Math.min(svg.right, view.right)) / 2;
    const cy = (Math.max(svg.top, view.top) + Math.min(svg.bottom, view.bottom)) / 2;
    for (let r = 0; r < 200; r += 3) {
      for (let a = 0; a < 6.28; a += 0.5) {
        const p = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
        if (document.elementFromPoint(p.x, p.y)?.closest('[data-hit-id]')) return p;
      }
    }
    return null;
  });
  line(what, 'click selects', await settle(page, () => page.mouse.click(spot.x, spot.y)));
  if ((await count()) !== 1) throw new Error('the click selected nothing');
  const dragSelection = (name) =>
    frames(page, async () => {
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down();
      await dragPath(page, spot, { x: 90, y: 50 });
    }).then(async (r) => {
      const drop = await settle(page, () => page.mouse.up());
      line(what, name, { ...r, dropMs: drop.ms });
    });
  await dragSelection('drag 1 object');
  await page.keyboard.press('Control+z');

  // Selecting many: all, then a drag and a resize of everything.
  await body();
  line(what, 'Ctrl+A selects all', await settle(page, () => page.keyboard.press('Control+a')));
  const all = await count();
  await dragSelection(`drag all (${all})`);
  line(what, 'undo', await settle(page, () => page.keyboard.press('Control+z')));
  await body();
  await page.keyboard.press('Control+a');
  const handle = await centre(page.locator('[data-handle="se"]'));
  line(
    what,
    `resize all (${all})`,
    await frames(page, async () => {
      await page.mouse.move(handle.x, handle.y);
      await page.mouse.down();
      await dragPath(page, handle, { x: -120, y: -60 }, 30);
      await page.mouse.up();
    }),
  );
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');

  // Marquee over the middle.
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.press('Escape');
  const paper = await page.getByTestId('selection-editor').boundingBox();
  // From the first empty spot near the top-left corner, so that it does not grab an object.
  const from = await page.evaluate(({ x, y }) => {
    for (let d = 2; d < 200; d += 2) {
      if (!document.elementFromPoint(x + d, y + 2)?.closest('[data-hit-id]')) return { x: x + d, y: y + 2 };
    }
    throw new Error('no empty paper to start the marquee on');
  }, paper);
  line(
    what,
    'marquee',
    await frames(page, async () => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + paper.width * 0.35, from.y + paper.height * 0.35, { steps: 40 });
      await page.mouse.up();
    }),
  );
  const some = await count();
  if (some < 2) throw new Error(`the marquee selected ${some} objects`);
  // Drag it by an object of the selection.
  Object.assign(spot, await reach(page, 'selected'));
  await dragSelection(`drag ${some} objects`);
  await page.keyboard.press('Control+z');
  const corner = await centre(page.locator('[data-handle="se"]'));
  line(
    what,
    `resize ${some} objects`,
    await frames(page, async () => {
      await page.mouse.move(corner.x, corner.y);
      await page.mouse.down();
      await dragPath(page, corner, { x: 80, y: 40 });
      await page.mouse.up();
    }),
  );
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  // The lowest object that can be reached: everything else lies above it in the z-order.
  Object.assign(spot, await reach(page, 'lowest'));
  await dragSelection('drag 1 object from the bottom');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');

  // Drawing a freehand line over it.
  await page.keyboard.press('p');
  line(
    what,
    'draw freehand',
    await frames(page, async () => {
      await page.mouse.move(canvas.x, canvas.y);
      await page.mouse.down();
      await dragPath(page, canvas, { x: 160, y: 90 });
      await page.mouse.up();
    }),
  );
  await page.keyboard.press('v');
}

try {
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(base).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 200));
  }
  ctx = await (BROWSER === 'firefox' ? firefox : chromium).launchPersistentContext(profile, {
    ...(BROWSER === 'firefox' ? {} : { channel: BROWSER }),
    headless: !process.env.PERF_HEADED,
    viewport: { width: 1600, height: 900 },
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());

  for (const n of sizes.length ? sizes : [2000, 5000]) {
    // One big sketch: an A0 blank canvas, full-size and then in place on the sheet.
    const url = await newProject(page, `Perf ${n}`, { blank: true, paper: 'A0', orientation: 'Landscape' });
    await page.waitForTimeout(800);
    const projectId = await page.locator('.project-page').getAttribute('data-project-id');
    const sketchId = await page.evaluate(
      (pid) =>
        new Promise((ok) => {
          const r = indexedDB.open('endstate-db');
          r.onsuccess = () => {
            const get = r.result.transaction('projects').objectStore('projects').get(pid);
            get.onsuccess = () => {
              r.result.close();
              ok(get.result.sketches[0].id);
            };
          };
        }),
      projectId,
    );
    await page.goto(base);
    await page.waitForSelector('[data-testid="project-list"]');
    await fill(page, projectId, [sketchId], n);
    const full = `${url.replace(/\/$/, '')}/sketch/${sketchId}`;
    line(
      `${n} full-size`,
      'open',
      await settle(page, async () => {
        await page.goto(full);
        await page.waitForSelector('[data-testid="selection-editor"]');
      }),
    );
    await page.waitForTimeout(1000);
    // Everything must really be drawn, or the figures mean nothing.
    const states = await page.evaluate(() => {
      const of = (a) => [...document.querySelectorAll(`[data-${a}]`)].map((e) => e.getAttribute(`data-${a}`));
      const all = [...of('graphic-state'), ...of('symbol-state')];
      return {
        drawn: all.filter((s) => s === 'drawn').length,
        other: all.filter((s) => s !== 'drawn').length,
      };
    });
    const invalid = await page.getByTestId('symbol-invalid').count();
    if (KIND !== 'drawings') line(`${n} full-size`, 'symbols and graphics', { ...states, invalid });
    if (states.other || invalid) throw new Error('not everything was drawn');
    if (!ONLY_EXPORT) {
      await scenarios(page, `${n} full-size`);
      await page.waitForTimeout(1000);
    }

    await page.goto(url);
    await page.waitForSelector('[data-testid="page-sketch"]');
    await page.waitForTimeout(1000);
    if (!ONLY_EXPORT) {
      const c = await centre(page.getByTestId('page-sketch'));
      line(
        `${n} on the sheet`,
        'double-click to edit',
        await settle(page, () => page.mouse.dblclick(c.x, c.y)),
      );
      await scenarios(page, `${n} on the sheet`);
      await page.waitForTimeout(1000);
      await page.keyboard.press('Escape');
    }
    // Export (stage 8.6): the A0 page with all its objects.
    if (!ONLY_FILE) {
      for (const format of ['pdf', 'svg', 'png', 'jpg']) {
        line(`${n} export (A0)`, format.toUpperCase(), await exportTiming(page, format));
      }
    }
    // The project file (stage 9.1).
    const exported = await projectFileTiming(page, n);
    line(`${n} project file`, 'export', { seconds: exported.seconds, kB: exported.kB });
    await page.goto(base);
    await page.waitForSelector('[data-testid="project-list"]');
    line(
      `${n} project file`,
      'open from the list',
      await settle(page, async () => {
        await page.locator(`tr[data-project-id="${projectId}"] .project-list__title a`).click();
        await allOnPage(page, n);
      }),
    );
    await page.goto(base);
    await page.waitForSelector('[data-testid="project-list"]');
    line(
      `${n} project file`,
      'import',
      await settle(page, async () => {
        await page.getByTestId('import-file').setInputFiles(exported.path);
        await page.waitForSelector('.project-page');
        await allOnPage(page, n);
      }),
    );
  }
  // The rest is gestures only.
  if (!ONLY_EXPORT) {
    // Many frames on one sheet (plan risk 2): 20 sketches of 100 objects each.
    const url = await newProject(page, 'Perf frames', { blank: true, paper: 'A0', orientation: 'Landscape' });
    for (let i = 0; i < 20; i++) await page.getByRole('button', { name: '+ New sketch' }).click();
    await page.waitForTimeout(1000);
    const projectId = await page.locator('.project-page').getAttribute('data-project-id');
    const ids = await page
      .locator('[data-frame-id]')
      .evaluateAll((els) => els.map((e) => e.dataset.sketchId));
    await page.goto(base);
    await page.waitForSelector('[data-testid="project-list"]');
    await fill(page, projectId, ids, 100);
    await page.goto(url);
    await page.waitForSelector('[data-frame-id]');
    await page.waitForTimeout(1000);
    const top = await centre(page.locator('[data-frame-id]').last());
    line(
      '20 frames × 100',
      'drag a frame',
      await frames(page, async () => {
        await page.mouse.move(top.x, top.y);
        await page.mouse.down();
        await dragPath(page, top, { x: 150, y: 80 });
        await page.mouse.up();
      }),
    );
    await page.keyboard.press('Escape');
    const last = await centre(page.locator('[data-frame-id]').last());
    line(
      '20 frames × 100',
      'double-click to edit',
      await settle(page, () => page.mouse.dblclick(last.x, last.y)),
    );
    const canvas = await centre(page.getByTestId('canvas'));
    line(
      '20 frames × 100',
      'wheel zoom',
      await frames(page, async () => {
        await page.mouse.move(canvas.x, canvas.y);
        for (let i = 0; i < 40; i++) {
          await page.mouse.wheel(0, i < 25 ? -60 : 60);
          await page.waitForTimeout(12);
        }
      }),
    );
  }
} catch (e) {
  console.error(String(e).split('\n').slice(0, 3).join('\n'));
  process.exitCode = 1;
} finally {
  await ctx?.close();
  server.kill();
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(path.join(repo, 'out'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'out/perf.json'), JSON.stringify(results, null, 1));
}
