// Compares the app's own symbol drawings with the standard's pictures (decision 28) and writes
// out/data.json for the review page. It also measures where the standard prints each land icon, and
// writes data/app6e-v1/icon-fit.json, with which the app corrects size and place (decision 36).
// Run by serve.mjs; needs out/icons.json from extract_icons.py.
//
// The score only sorts the pairs, worst first. It judges nothing: that is for a person.
// - Land symbols: the standard prints the icon in a blue octagon. The icons are scaled
//   to the same size and only their shape is scored; the octagon gives the difference in size and
//   place, which the page shows. Our frame is left out, as the standard does not print it.
// - Control measures: the printed template or example also has field letters, arrows and sample text. Our
//   drawing is tried at many sizes and places over each, and only the area under it is compared.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fitOf, frameDependent, otherProportions, serialiseFits, shapeOf } from './fit.mjs';
import { drawingId } from './review.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
export const out = path.join(here, 'out');

/** In the page: scores one pair. `box` is our drawing's box in drawing units. Returns 0 (same) to 1. */
function scorer() {
  const N = 96; // working resolution
  const load = (src) =>
    new Promise((ok, fail) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => fail(new Error(`image ${src.slice(0, 60)}`));
      im.src = src;
    });
  const pixels = (im, w, h, sx, sy, sw, sh) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(im, sx, sy, sw, sh, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  const isBlue = (d, i) => d[i + 2] > 130 && d[i + 2] - d[i] > 60 && d[i + 2] - d[i + 1] > 50;
  const DARK = 150;
  /** Anything that is not near white: control measures also have yellow and light blue lines. */
  const ANY = 235;
  const inkOf = (d, w, h, skipBlue, limit) => {
    const ink = new Uint8Array(w * h);
    for (let i = 0; i < ink.length; i++) {
      const k = i * 4;
      const light = Math.min(255, 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]);
      ink[i] = light < limit && !(skipBlue && isBlue(d, k)) ? 1 : 0;
    }
    return ink;
  };
  /** Distance to the nearest ink, in pixels (two passes, close enough to exact). */
  const distances = (ink, w, h) => {
    const d = new Float32Array(w * h).fill(1e6);
    for (let i = 0; i < d.length; i++) if (ink[i]) d[i] = 0;
    const relax = (i, j, cost) => {
      if (d[j] + cost < d[i]) d[i] = d[j] + cost;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (x) relax(i, i - 1, 1);
        if (y) relax(i, i - w, 1);
        if (x && y) relax(i, i - w - 1, 1.414);
        if (x < w - 1 && y) relax(i, i - w + 1, 1.414);
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (x < w - 1) relax(i, i + 1, 1);
        if (y < h - 1) relax(i, i + w, 1);
        if (x < w - 1 && y < h - 1) relax(i, i + w + 1, 1.414);
        if (x && y < h - 1) relax(i, i + w - 1, 1.414);
      }
    return d;
  };
  /** Share of the ink that lies within `tol` pixels of the other's ink. */
  const covered = (ink, dist, tol) => {
    let n = 0;
    let hit = 0;
    for (let i = 0; i < ink.length; i++) if (ink[i]) (n++, (hit += dist[i] <= tol ? 1 : 0));
    return n ? hit / n : 0;
  };

  const octagon = async (svg, theirs) => {
    const im = await load(theirs);
    const d = pixels(im, im.width, im.height, 0, 0, im.width, im.height);
    let [x0, y0, x1, y1, count] = [1e9, 1e9, -1, -1, 0];
    for (let y = 0; y < im.height; y++)
      for (let x = 0; x < im.width; x++)
        if (isBlue(d, (y * im.width + x) * 4)) {
          count++;
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    if (count < 100 || Math.abs(w / h - 1) > 0.06) return undefined;
    // Our 100 units (L) against the octagon's height. Both windows are twice as large as that.
    const W = 400;
    const a = inkOf(pixels(im, W, W, x0 - w / 2, y0 - h / 2, w * 2, h * 2), W, W, true, DARK);
    const b = inkOf(pixels(await load(svg('0 0 200 200', W, W)), W, W, 0, 0, W, W), W, W, false, DARK);
    const [ba, bb] = [inkBox(a, W), inkBox(b, W)];
    if (!ba || !bb) return { difference: 1 };
    // Shape: both icons scaled to the same size, without stretching, and centred.
    const [na, nb] = [fit(a, W, ba), fit(b, W, bb)];
    const tol = 0.045 * N;
    const M = N + 20;
    const difference =
      1 - Math.min(covered(na, distances(nb, M, M), tol), covered(nb, distances(na, M, M), tol));
    const size = Math.max(bb.w, bb.h) / Math.max(ba.w, ba.h);
    const shift = Math.hypot(bb.x + bb.w / 2 - ba.x - ba.w / 2, bb.y + bb.h / 2 - ba.y - ba.h / 2) / (W / 2);
    // The boxes around both icons, in drawing units (two pixels each).
    const units = (b) => ({ x: b.x / 2, y: b.y / 2, w: b.w / 2, h: b.h / 2 });
    return { difference, size, shift, standard: units(ba), ours: units(bb), outside: outside(b, W) };
  };
  /** Share of our ink outside the octagon (with 1.5 units to spare), so possibly over a frame. */
  const outside = (ink, W) => {
    let [n, out] = [0, 0];
    for (let i = 0; i < ink.length; i++)
      if (ink[i]) {
        const [x, y] = [Math.abs((i % W) / 2 - 100), Math.abs(Math.floor(i / W) / 2 - 100)];
        n++;
        if (Math.max(x, y) + Math.min(x, y) * 0.4142 > 51.5) out++;
      }
    return n ? out / n : 0;
  };
  const inkBox = (ink, W) => {
    let [x0, y0, x1, y1] = [W, W, -1, -1];
    for (let i = 0; i < ink.length; i++)
      if (ink[i]) {
        const [x, y] = [i % W, Math.floor(i / W)];
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    return x1 < 0 ? undefined : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };
  /** The ink inside `box`, scaled to N pixels on its longest side and centred, with 10 pixels around. */
  const fit = (ink, W, box) => {
    const M = N + 20;
    const k = Math.max(box.w, box.h) / N;
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    const outInk = new Uint8Array(M * M);
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        const sx = Math.floor(cx + (x + 0.5 - M / 2) * k);
        const sy = Math.floor(cy + (y + 0.5 - M / 2) * k);
        if (sx >= 0 && sy >= 0 && sx < W && sy < W) outInk[y * M + x] = ink[sy * W + sx];
      }
    return outInk;
  };

  const search = async (svg, box, theirs) => {
    const im = await load(theirs);
    const k = N / Math.max(im.width, im.height);
    const [w, h] = [Math.round(im.width * k), Math.round(im.height * k)];
    const a = inkOf(pixels(im, w, h, 0, 0, im.width, im.height), w, h, false, ANY);
    const da = distances(a, w, h);
    const tol = 2;
    let best = 1;
    for (let size = 0.3; size <= 1.001; size += 0.035) {
      const s = Math.min((w * size) / box.w, (h * size) / box.h);
      const [bw, bh] = [Math.max(3, Math.round(box.w * s)), Math.max(3, Math.round(box.h * s))];
      const b = inkOf(
        pixels(await load(svg(`${box.x} ${box.y} ${box.w} ${box.h}`, bw, bh)), bw, bh, 0, 0, bw, bh),
        bw,
        bh,
        false,
        ANY,
      );
      const db = distances(b, bw, bh);
      const points = [];
      for (let i = 0; i < b.length; i++) if (b[i]) points.push([i % bw, Math.floor(i / bw)]);
      if (!points.length) continue;
      for (let oy = 0; oy + bh <= h; oy++)
        for (let ox = 0; ox + bw <= w; ox++) {
          let hit = 0;
          for (let i = 0; i < points.length; i++) {
            const [x, y] = points[i];
            if (da[(oy + y) * w + ox + x] <= tol) hit++;
            else if (i + 1 - hit > best * points.length) break; // cannot beat the best any more
          }
          const ours = hit / points.length;
          if (1 - ours >= best) continue;
          let [n, near] = [0, 0];
          for (let y = 0; y < bh; y++)
            for (let x = 0; x < bw; x++)
              if (a[(oy + y) * w + ox + x]) {
                n++;
                if (db[y * bw + x] <= tol) near++;
              }
          best = Math.min(best, 1 - Math.min(ours, n ? near / n : 0));
        }
    }
    return best;
  };

  window.score = async ({ bare, box, pictures, land, octagonOnly }) => {
    const svg = (viewBox, w, h) =>
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${w}" height="${h}" preserveAspectRatio="none">${bare}</svg>`,
      )}`;
    const first = land ? await octagon(svg, pictures[0]) : undefined;
    if (first !== undefined) return { method: 'octagon', ...first };
    if (octagonOnly) return {};
    let difference = 1;
    for (const p of pictures) difference = Math.min(difference, await search(svg, box, p));
    return { method: 'search', difference };
  };
}

export async function build() {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const icons = read('tools/app6_compare/out/icons.json');
  const codeList = read('data/app6e-v1/codelist.json');
  const own = read('data/app6e-v1/own-drawings.json').drawings;
  const verdicts = read('data/app6e-v1/drawing-review.json').codes;
  const fitFile = path.join(root, 'data/app6e-v1/icon-fit.json');

  // The app's own engine and component, so that what is reviewed is what users see.
  const vite = await createServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.evaluate(scorer);
    const encoded = (f) => `data:image/png;base64,${fs.readFileSync(path.join(out, 'icons', f)).toString('base64')}`;
    const score = ({ set, bare, box, files }, octagonOnly = false) =>
      page.evaluate((x) => window.score(x), { bare, box, pictures: files.map(encoded), land: set !== '25', octagonOnly });

    /** All symbols that have a drawing, made by the renderer that `rendererFor` gives. */
    const collect = async (rendererFor) => {
      const load = (p) => vite.ssrLoadModule(p);
      const { indexCodeList } = await load('/src/symbols/codelist.ts');
      const { plainSidc } = await load('/src/symbols/sidc.ts');
      const { isPlaceable } = await load('/src/symbols/validate.ts');
      const renderers = await load('/src/symbols/milsymbolRenderer.ts');
      const { SymbolGraphic } = await load('/src/canvas/SymbolShape.tsx');
      const list = indexCodeList(codeList);
      const picture = (renderer, set, code, standardIdentity = '3') =>
        renderer.draw({ sidc: { ...plainSidc(set, code), standardIdentity }, modifiers: {} });
      const markup = (p) =>
        renderToStaticMarkup(createElement(SymbolGraphic, { drawing: { state: 'drawn', issues: [], ...p } }));
      const items = [];
      for (const { code: set, name: setName, entities } of list.data.symbolSets) {
        // The frame: what an "Unspecified" symbol of the set consists of. Control measures have none.
        const frame =
          set === '25' ? [] : picture(renderers.uncorrectedRenderer, set, '000000').parts.map(shapeOf);
        for (const e of entities) {
          const key = `${set}:${e.code}`;
          // Codes judged "different" stay on the page, so that the verdict can be changed.
          if (!isPlaceable(e) || e.code === '000000') continue;
          if (!own[key] && e.render.engine !== 'milsymbol' && e.render.reason !== 'drawing-differs') continue;
          const full = picture(rendererFor(renderers, key), set, e.code);
          const bare = { ...full, parts: full.parts.filter((p) => !frame.includes(shapeOf(p))) };
          const b = full.bounds;
          items.push({
            key,
            set,
            setName,
            code: e.code,
            name: e.name,
            page: icons[key]?.page ?? null,
            annexPage: e.page,
            files: icons[key]?.files ?? [],
            ...(own[key] ? { own: drawingId(own[key]) } : {}),
            viewBox: `${b.x - full.anchor.x} ${b.y - full.anchor.y} ${b.w} ${b.h}`,
            svg: markup(full),
            // For the score only: undo the shift to the symbol's point, and use a font that a picture can use.
            bare: markup({ ...bare, anchor: { x: 0, y: 0 } }).replaceAll('&quot;Arimo&quot;, sans-serif', 'Arial'),
            box: b,
          });
        }
      }
      return { items, picture, uncorrected: renderers.uncorrectedRenderer };
    };

    // 1. The library's drawings as they are: where does the standard print the icon?
    const raw = await collect((r) => r.uncorrectedRenderer);
    const fits = {};
    const skipped = [];
    const misshapen = [];
    for (const item of raw.items) {
      if (item.set === '25' || item.own || !item.files.length) continue;
      const result = await score(item, true);
      const fit = fitOf(result, verdicts[item.key]);
      if (result.size && !item.own && otherProportions(result)) misshapen.push(item.key);
      if (!fit) continue;
      if (frameDependent((si, empty) => raw.picture(raw.uncorrected, item.set, empty ? '000000' : item.code, si))) skipped.push(item.key);
      else fits[item.key] = fit;
    }
    fs.writeFileSync(fitFile, serialiseFits(read('data/app6e-v1/icon-fit.json').library, fits));
    console.log(`icons corrected in size or place: ${Object.keys(fits).length}; not corrected, as they follow the frame: ${skipped.join(' ')}`);

    console.log(`other proportions than the standard (on the page in a list of their own): ${misshapen.length}`);

    // 2. What the app draws with those corrections, for the review page.
    vite.moduleGraph.invalidateAll();
    const { items } = await collect((r, key) => (own[key] ? r.ownRenderer : r.milsymbolRenderer));
    for (const item of items) {
      if (item.files.length) {
        const r = await score(item);
        item.method = r.method;
        item.difference = Math.round(r.difference * 1000) / 1000;
        if (r.size) item.size = Math.round(r.size * 100) / 100;
        if (r.shift) item.shift = Math.round(r.shift * 100) / 100;
        // Only worth a word where we changed the icon: many of the library's reach the frame on purpose.
        if (r.outside > 0.002 && (fits[item.key] || item.own)) item.outside = Math.round(r.outside * 1000) / 1000;
      } else {
        item.difference = null;
      }
      if (misshapen.includes(item.key)) item.misshapen = true;
      if (fits[item.key]) item.fit = fits[item.key];
      delete item.bare;
      delete item.box;
    }
    const over = items.filter((i) => i.outside).map((i) => `${i.key} ${i.outside}`);
    console.log(`corrected icons that leave the octagon: ${over.length ? over.join(', ') : 'none'}`);
    fs.writeFileSync(path.join(out, 'data.json'), JSON.stringify(items));
    return items;
  } finally {
    await browser.close();
    await vite.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const items = await build();
  for (const method of ['octagon', 'search', undefined]) {
    const d = items.filter((i) => i.method === method).map((i) => i.difference);
    if (!method) console.log(`no picture: ${d.length}`);
    else {
      const bins = Array(10).fill(0);
      for (const x of d) bins[Math.min(9, Math.floor(x * 10))]++;
      console.log(`${method}: ${d.length} pairs; by difference 0.0, 0.1, ... 0.9: ${bins.join(' ')}`);
    }
  }
}
