// Making an export picture (Phase 8, stage 8.1): the sheet or one sketch as a standalone SVG in mm.
// 1. Load what drawing needs: the symbol and graphic engines, and the fonts (so text is measured
//    with the real font, as on screen).
// 2. Draw the picture with React into a hidden element, in export mode (no editor marks).
// 3. Serialize it, without the app's data attributes, and embed the fonts it uses, so it looks the
//    same in any program. Text stays text.
// Nothing leaves the computer: the fonts are the app's own files (precached for offline use).
import type { ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ExportMode } from '../canvas/exportMode';
import { fontBox, measureText } from '../canvas/measure';
import { pageSizeMm } from '../model/paper';
import { fitToPaper } from './fit';
import type { Project, Sketch } from '../model/schema';
import { fileNameFor } from '../storage/projectFile';
import { loadGraphicEngine } from '../symbols/useGraphicEngine';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { FONT_FACES, UNICODE_RANGE, type FontFace } from './fontFiles';
import { layoutSheetPicture, layoutSketchPage } from './pictureLayout';
import { SheetPicture, SketchPicture } from './SheetPicture';

/** What is exported: the planning sheet (or blank canvas page), or one sketch on its own. */
/** A sketch is at 1:1 on a page of its own size, or with `fit` on the project's paper (stage 8.5). */
export type ExportTarget = { kind: 'sheet' } | { kind: 'sketch'; sketchId: string; fit?: boolean };

/** The sketches a target draws. */
export function sketchesOf(project: Project, target: ExportTarget): Sketch[] {
  if (target.kind === 'sketch') return project.sketches.filter((s) => s.id === target.sketchId);
  const shown = new Set([
    ...project.sheet.frames.map((f) => f.sketchId),
    ...(project.sheet.pageSketch ? [project.sheet.pageSketch.sketchId] : []),
  ]);
  return project.sketches.filter((s) => shown.has(s.id));
}

/** Loads the engines and fonts that drawing `sketches` (and the sheet's own text) needs. */
export async function prepare(sketches: readonly Sketch[]): Promise<void> {
  const objects = sketches.flatMap((s) => s.objects);
  const loads: Promise<unknown>[] = [];
  if (objects.some((o) => o.kind === 'symbol')) loads.push(loadSymbolEngine());
  if (objects.some((o) => o.kind === 'tacticalGraphic')) loads.push(loadGraphicEngine());
  if (typeof document !== 'undefined' && document.fonts) {
    const fonts = new Set(['400 12px "Roboto"', '700 12px "Roboto"', '400 12px "Arimo"', '700 12px "Arimo"']);
    for (const o of objects) {
      if (o.kind === 'drawing' && o.shape === 'text') {
        fonts.add(`${o.font.italic ? 'italic ' : ''}${o.font.bold ? 700 : 400} 12px "${o.font.family}"`);
      }
    }
    for (const f of fonts) loads.push(document.fonts.load(f).catch(() => []));
  }
  await Promise.all(loads);
  if (typeof document !== 'undefined' && document.fonts) await document.fonts.ready;
}

/** Draws `element` in export mode into a hidden element, and gives back its <svg>, detached. */
function drawSvg(element: ReactElement): SVGSVGElement {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.overflow = 'hidden';
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<ExportMode.Provider value>{element}</ExportMode.Provider>));
    const svg = host.querySelector('svg');
    if (!svg) throw new Error('nothing was drawn');
    return svg.cloneNode(true) as SVGSVGElement;
  } finally {
    root.unmount();
    host.remove();
  }
}

/** Takes out the app's own attributes (object ids, test ids, states): they mean nothing elsewhere. */
function clean(svg: SVGSVGElement): void {
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const name of el.getAttributeNames()) {
      if (name.startsWith('data-') || name.startsWith('aria-')) el.removeAttribute(name);
    }
  }
}

/** The value of a font attribute on `el` or the nearest element above it that has one. */
function inherited(el: Element, attr: 'font-family' | 'font-weight' | 'font-style'): string | undefined {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const v = e.getAttribute(attr);
    if (v) return v;
  }
  return undefined;
}

/** The font faces the picture's text uses, as "family|weight|style". */
export function usedFaces(svg: Element): Set<string> {
  const faces = new Set<string>();
  for (const el of svg.querySelectorAll('text, tspan')) {
    if (!el.textContent?.trim()) continue;
    const family = (inherited(el, 'font-family') ?? 'Roboto')
      .split(',')[0]
      ?.trim()
      .replace(/^["']|["']$/g, '');
    const w = inherited(el, 'font-weight') ?? '400';
    const weight = w === 'bold' || w === 'bolder' || Number(w) >= 600 ? 700 : 400;
    const style = /italic|oblique/.test(inherited(el, 'font-style') ?? '') ? 'italic' : 'normal';
    faces.add(`${family}|${weight}|${style}`);
  }
  return faces;
}

const fontData = new Map<string, Promise<string>>();

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A font file as base64, fetched from the app's own files (precached, so offline too). */
function loadFont(url: string): Promise<string> {
  let data = fontData.get(url);
  if (!data) {
    data = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`font ${url}: ${r.status}`);
      return base64(new Uint8Array(await r.arrayBuffer()));
    });
    data.catch(() => fontData.delete(url));
    fontData.set(url, data);
  }
  return data;
}

/** @font-face rules for the faces used, with the font files embedded. */
async function fontCss(faces: ReadonlySet<string>): Promise<string> {
  const wanted = FONT_FACES.filter((f) => faces.has(`${f.family}|${f.weight}|${f.style}`));
  const rules = await Promise.all(
    wanted.map(async (f: FontFace) => {
      const data = await loadFont(f.url);
      return (
        `@font-face{font-family:'${f.family}';font-weight:${f.weight};font-style:${f.style};` +
        `src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${UNICODE_RANGE[f.subset]}}`
      );
    }),
  );
  return rules.join('\n');
}

export interface SvgOptions {
  /** Embed the fonts (default). Tests leave them out: there is no file server. */
  embedFonts?: boolean;
}

/**
 * The export picture of `target` as a detached <svg> element, without fonts: what the SVG and the PDF
 * export both start from. Whitespace in text is kept (xml:space), as on screen.
 */
export async function pictureSvg(project: Project, target: ExportTarget): Promise<SVGSVGElement> {
  const sketches = sketchesOf(project, target);
  await prepare(sketches);
  let element: ReactElement;
  if (target.kind === 'sheet') {
    element = <SheetPicture project={project} layout={layoutSheetPicture(project, measureText, fontBox)} />;
  } else {
    const sketch = sketches[0];
    if (!sketch) throw new Error('the sketch is not in this project');
    const layout = layoutSketchPage(project, sketch, target.fit === true, measureText, fontBox);
    element = <SketchPicture sketch={sketch} layout={layout} />;
  }
  const svg = drawSvg(element);
  clean(svg);
  svg.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  return svg;
}

/** Puts the fonts that `svg` uses into it, as a <style> with @font-face rules and the files as data. */
export async function embedFonts(svg: SVGSVGElement): Promise<void> {
  const css = await fontCss(usedFaces(svg));
  if (!css) return;
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = css;
  svg.insertBefore(style, svg.firstChild);
}

/** The page size of a picture in mm: the paper for the sheet, the sketch's own page for a sketch. */
export function pageOf(project: Project, target: ExportTarget): { w: number; h: number } {
  if (target.kind === 'sketch') {
    const sketch = project.sketches.find((s) => s.id === target.sketchId);
    if (sketch) {
      const own = { w: sketch.widthMm, h: sketch.heightMm };
      return target.fit ? fitToPaper(own, pageSizeMm(project.paper)).page : own;
    }
  }
  return pageSizeMm(project.paper);
}

/** The export picture of `target` as an SVG document. */
export async function exportSvg(
  project: Project,
  target: ExportTarget,
  options: SvgOptions = {},
): Promise<string> {
  const svg = await pictureSvg(project, target);
  if (options.embedFonts !== false) await embedFonts(svg);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}\n`;
}

/** "Brug Noord 19-12-2026.svg", or for one sketch "Brug Noord - Schets 1 19-12-2026.svg". */
export function exportFileName(
  project: Project,
  target: ExportTarget,
  extension: string,
  now = new Date(),
): string {
  const sketch =
    target.kind === 'sketch' ? project.sketches.find((s) => s.id === target.sketchId) : undefined;
  return fileNameFor(sketch ? `${project.title} - ${sketch.name}` : project.title, now, extension);
}
