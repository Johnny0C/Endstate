// The lines and areas beside the standard's template and example (decision 47), for the review page and for
// graphics.mjs. There is no score: the shapes stretch, so a person looks. What was found is in
// data/app6e-v1/graphic-review.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { drawingId } from './review.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const markup = (parts) =>
  parts
    .map((p) => {
      const attrs = Object.entries(p.attrs)
        .map(([k, v]) => ` ${kebab(k)}="${escape(String(v))}"`)
        .join('');
      if (p.tag === 'g') return `<g${attrs}>${markup(p.children)}</g>`;
      return p.tag === 'text' ? `<text${attrs}>${escape(p.text)}</text>` : `<${p.tag}${attrs}/>`;
    })
    .join('');

/** Runs `use` with the app's own modules and an engine that also draws what still waits for approval. */
export async function withGraphics(use) {
  const vite = await createServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const before = globalThis.document;
  // The library measures its own texts, which we do not use, on a canvas that Node does not have.
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ measureText: (t) => ({ width: t.length * 7 }) }) }),
  };
  try {
    const load = (file) => vite.ssrLoadModule(`/src/symbols/${file}.ts`);
    const { loadCodeList } = await load('codelist');
    const { createGraphicEngine } = await load('graphicEngine');
    const { loadGraphicLibrary } = await load('graphicLibrary');
    const { mmPerUnit } = await load('graphicUnits');
    const review = await load('graphicReview');
    const { graphicsData, canBeSmooth } = await load('graphics');
    const list = await loadCodeList();
    const engine = createGraphicEngine(review.withWaitingDrawings(list), await loadGraphicLibrary());
    /** The SVG content of a graphic, with its points as pink numbers. */
    const draw = (config) => {
      const drawing = engine.drawing(config);
      const [o] = config.points;
      const ours =
        drawing.state === 'drawn'
          ? `<g transform="translate(${o.x} ${o.y}) scale(${mmPerUnit(config)})">${markup(drawing.parts)}</g>`
          : `<text x="5" y="35" font-size="5">placeholder: ${drawing.reason}</text>`;
      const dots = config.points.map(
        (p, i) =>
          `<circle cx="${p.x}" cy="${p.y}" r=".8"/><text x="${p.x + 1}" y="${p.y - 1}" font-size="3.5">${i + 1}</text>`,
      );
      const b = drawing.bounds;
      const k = mmPerUnit(config);
      const [x, y] = [Math.min(0, o.x + b.x * k) - 4, Math.min(0, o.y + b.y * k) - 4];
      const [w, h] = [Math.max(100, o.x + (b.x + b.w) * k) + 4 - x, Math.max(70, o.y + (b.y + b.h) * k) + 4 - y];
      return { drawing, svg: `${ours}<g fill="#f0f">${dots.join('')}</g>`, viewBox: `${x} ${y} ${w} ${h}` };
    };
    return await use({ list, graphics: graphicsData.graphics, canBeSmooth, ...review, draw });
  } finally {
    await vite.close();
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  }
}

export async function lineItems() {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const icons = read('tools/app6_compare/out/icons.json');
  const found = read('data/app6e-v1/graphic-review.json');
  return withGraphics(({ list, graphics, reviewGraphic, drawingText, draw }) => {
    const set = list.data.symbolSets.find((s) => s.code === '25');
    return Object.entries(graphics)
      .filter(([code]) => found.compared.some((group) => code.startsWith(group)))
      .flatMap(([code, { page }]) => {
        const { drawing, svg, viewBox } = draw(reviewGraphic(code));
        if (drawing.state !== 'drawn') return [];
        const corrected = found.corrected[code];
        return {
          key: `25:${code}`,
          set: '25',
          setName: set.name,
          code,
          name: set.entities.find((e) => e.code === code).name,
          page,
          files: icons[`25:${code}`]?.files ?? [],
          graphic: drawingId(drawingText(drawing)),
          note: corrected ? `Corrected: ${corrected} Used in the app once you mark it “same”.` : found.notes[code],
          corrected: !!corrected,
          common: found.common.includes(code),
          viewBox,
          svg: `<g font-family="Arial">${svg}</g>`,
          difference: null,
        };
      });
  });
}
