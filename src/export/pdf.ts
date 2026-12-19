// PDF export (Phase 8, stage 8.2): the same pictures as the SVG export, turned into vector PDF pages
// by svg2pdf.js and jsPDF (spike b). Every page has its own exact size in mm and its orientation.
// Loaded only when a PDF is made (a chunk of its own), and precached, so it works offline.
// - Fonts: jsPDF needs TrueType, so the PDF uses the TTF files of the same fonts (the same widths as
//   the woff2 files on screen, checked 2026-12-19). Only the faces a page uses are loaded; jsPDF embeds
//   the characters used.
// - "Arial" (from the libraries) becomes Arimo: svg2pdf.js would map it to Helvetica, which is not
//   embedded (spike b, problem 1). Underlines are lines already (SketchScene in export mode).
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import arimo400i from '@expo-google-fonts/arimo/400Regular_Italic/Arimo_400Regular_Italic.ttf?url';
import arimo400 from '@expo-google-fonts/arimo/400Regular/Arimo_400Regular.ttf?url';
import arimo700i from '@expo-google-fonts/arimo/700Bold_Italic/Arimo_700Bold_Italic.ttf?url';
import arimo700 from '@expo-google-fonts/arimo/700Bold/Arimo_700Bold.ttf?url';
import openSans400i from '@expo-google-fonts/open-sans/400Regular_Italic/OpenSans_400Regular_Italic.ttf?url';
import openSans400 from '@expo-google-fonts/open-sans/400Regular/OpenSans_400Regular.ttf?url';
import openSans700i from '@expo-google-fonts/open-sans/700Bold_Italic/OpenSans_700Bold_Italic.ttf?url';
import openSans700 from '@expo-google-fonts/open-sans/700Bold/OpenSans_700Bold.ttf?url';
import roboto400i from '@expo-google-fonts/roboto/400Regular_Italic/Roboto_400Regular_Italic.ttf?url';
import roboto400 from '@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf?url';
import roboto700i from '@expo-google-fonts/roboto/700Bold_Italic/Roboto_700Bold_Italic.ttf?url';
import roboto700 from '@expo-google-fonts/roboto/700Bold/Roboto_700Bold.ttf?url';
import { APP_NAME } from '../i18n/en';
import type { Project } from '../model/schema';
import { pictureSvg, usedFaces, type ExportTarget } from './svgExport';

/** jsPDF's names for a face. */
type PdfStyle = 'normal' | 'bold' | 'italic' | 'bolditalic';

const TTF: Record<string, Record<PdfStyle, string>> = {
  Roboto: { normal: roboto400, bold: roboto700, italic: roboto400i, bolditalic: roboto700i },
  'Open Sans': { normal: openSans400, bold: openSans700, italic: openSans400i, bolditalic: openSans700i },
  Arimo: { normal: arimo400, bold: arimo700, italic: arimo400i, bolditalic: arimo700i },
};

/** A face from usedFaces() ("Arimo|700|italic") as jsPDF's family and style. */
export function pdfFace(face: string): { family: string; style: PdfStyle } | undefined {
  const [name = '', weight, style] = face.split('|');
  const family = /^arial$/i.test(name)
    ? 'Arimo'
    : Object.keys(TTF).find((f) => f.toLowerCase() === name.toLowerCase());
  if (!family) return undefined;
  const bold = weight === '700';
  const italic = style === 'italic';
  return { family, style: bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal' };
}

/** Font names the PDF cannot embed, rewritten to the bundled stand-in (Arial is not redistributable). */
export function mapFontFamilies(svg: Element): void {
  for (const el of [svg, ...svg.querySelectorAll('[font-family]')]) {
    const v = el.getAttribute('font-family');
    if (v && /\barial\b/i.test(v))
      el.setAttribute('font-family', v.replace(/["']?\barial\b["']?/gi, 'Arimo'));
  }
}

const ttfData = new Map<string, Promise<string>>();

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A TTF file as base64, from the app's own files (precached, so offline too). */
function loadTtf(url: string): Promise<string> {
  let data = ttfData.get(url);
  if (!data) {
    data = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`font ${url}: ${r.status}`);
      return base64(new Uint8Array(await r.arrayBuffer()));
    });
    data.catch(() => ttfData.delete(url));
    ttfData.set(url, data);
  }
  return data;
}

/** The size of a picture, from its width and height in mm. */
function sizeOf(svg: SVGSVGElement): { w: number; h: number } {
  const mm = (v: string | null) => Number(/^([\d.]+)mm$/.exec(v ?? '')?.[1]);
  const w = mm(svg.getAttribute('width'));
  const h = mm(svg.getAttribute('height'));
  if (!(w > 0) || !(h > 0)) throw new Error('the picture has no size in mm');
  return { w, h };
}

const orientation = (p: { w: number; h: number }) => (p.w > p.h ? 'landscape' : 'portrait');

/** A new PDF whose first page has this size in mm. */
export function startPdf(size: { w: number; h: number }): jsPDF {
  return new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation: orientation(size), compress: true });
}

/** Another page, with its own size in mm. */
export function addPdfPage(doc: jsPDF, size: { w: number; h: number }): void {
  doc.addPage([size.w, size.h], orientation(size));
}

/** A PDF with one page per target, each at its own size. */
export async function exportPdf(
  project: Project,
  targets: readonly ExportTarget[],
): Promise<Uint8Array<ArrayBuffer>> {
  const pictures: SVGSVGElement[] = [];
  for (const target of targets) {
    const svg = await pictureSvg(project, target);
    mapFontFamilies(svg);
    pictures.push(svg);
  }
  const first = pictures[0];
  if (!first) throw new Error('nothing to export');
  const firstSize = sizeOf(first);
  const doc = startPdf(firstSize);
  doc.setProperties({ title: project.title, creator: APP_NAME });

  // Only the faces the pages use.
  const faces = new Map<string, { family: string; style: PdfStyle }>();
  for (const svg of pictures) {
    for (const f of usedFaces(svg)) {
      const face = pdfFace(f);
      if (face) faces.set(`${face.family}|${face.style}`, face);
    }
  }
  await Promise.all(
    [...faces.values()].map(async ({ family, style }) => {
      const url = TTF[family]?.[style];
      if (!url) return;
      const file = `${family.replace(/ /g, '')}-${style}.ttf`;
      doc.addFileToVFS(file, await loadTtf(url));
      doc.addFont(file, family, style);
    }),
  );

  // svg2pdf.js reads styles from the document, so each picture is put into a hidden element while it is drawn.
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.overflow = 'hidden';
  document.body.append(host);
  try {
    for (const [i, svg] of pictures.entries()) {
      const size = sizeOf(svg);
      if (i > 0) addPdfPage(doc, size);
      host.replaceChildren(svg);
      await svg2pdf(svg, doc, { x: 0, y: 0, width: size.w, height: size.h });
    }
  } finally {
    host.remove();
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
