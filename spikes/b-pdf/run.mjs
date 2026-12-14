// Spike (b): vector PDF export at true paper size, ISO 216 A-series and custom sizes.
// Builds the SVG scene in Node, converts it to PDF with jsPDF + svg2pdf.js inside Microsoft Edge
// (driven by playwright-core, no browser download), and writes out/*.pdf plus out/manifest.json.
// Run: npm run pdf   then   npm run verify
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { sceneSvg } from './scene.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });
const nm = (p) => path.join(here, 'node_modules', p);
const font = (p) => fs.readFileSync(nm(p)).toString('base64');

// ISO 216 A-series, portrait sizes in mm.
const ISO_A = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148] };
const jobs = [];
for (const [name, [w, h]] of Object.entries(ISO_A)) {
  jobs.push({ file: `${name}-portrait`, pages: [{ w, h, label: `${name} portrait` }] });
  jobs.push({ file: `${name}-landscape`, pages: [{ w: h, h: w, label: `${name} landscape` }] });
}
// Custom sizes, including edge cases. PDF readers commonly limit a page to 200 x 200 inches (5080 mm)
// and at least 3 pt (about 1.06 mm), so 5080 is tested as the largest and 6000 as beyond it.
for (const [w, h] of [[100, 100], [500, 250], [1000, 707], [25.4, 12.7], [1189, 5000], [5080, 5080], [6000, 1000]]) {
  jobs.push({ file: `custom-${w}x${h}`, pages: [{ w, h, label: `custom` }], custom: true });
}
// One multi-page document with mixed sizes (e.g. planning sheet A3 landscape + sketches A4).
jobs.push({ file: 'mixed-document', pages: [{ w: 420, h: 297, label: 'A3 landscape' }, { w: 210, h: 297, label: 'A4 portrait' }, { w: 500, h: 250, label: 'custom' }] });

// milsymbol and mil-sym-ts ask for Arial, which is not redistributable, and svg2pdf maps "arial"
// to the non-embedded standard Helvetica regardless of registered fonts. The exporter therefore
// rewrites Arial to Arimo (metric-compatible, bundled) before conversion.
const normaliseFonts = (svg) => svg.replace(/font-family="\s*arial\s*"/gi, 'font-family="Arimo"');
for (const j of jobs) for (const p of j.pages) p.svg = normaliseFonts(sceneSvg(p.w, p.h, p.label));

const fonts = [
  ['Roboto', 'normal', '@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf'],
  ['Roboto', 'bold', '@expo-google-fonts/roboto/700Bold/Roboto_700Bold.ttf'],
  ['Open Sans', 'normal', '@expo-google-fonts/open-sans/400Regular/OpenSans_400Regular.ttf'],
  ['Arimo', 'normal', '@expo-google-fonts/arimo/400Regular/Arimo_400Regular.ttf'],
  ['Arimo', 'bold', '@expo-google-fonts/arimo/700Bold/Arimo_700Bold.ttf'],
  ['Arimo', 'italic', '@expo-google-fonts/arimo/400Regular_Italic/Arimo_400Regular_Italic.ttf'],
].map(([family, style, file]) => ({ family, style, file: path.basename(file), data: font(file) }));

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('  [browser]', m.text()); });
await page.setContent('<!DOCTYPE html><html><body></body></html>');
await page.addScriptTag({ path: nm('jspdf/dist/jspdf.umd.min.js') });
await page.addScriptTag({ path: nm('svg2pdf.js/dist/svg2pdf.umd.min.js') });

const manifest = [];
for (const job of jobs) {
  const t0 = Date.now();
  const res = await page.evaluate(async ({ job, fonts }) => {
    const { jsPDF } = window.jspdf;
    const first = job.pages[0];
    const fmt = (p) => [p.w, p.h];
    const ori = (p) => (p.w > p.h ? 'landscape' : 'portrait');
    const warnings = [];
    const origWarn = console.warn;
    console.warn = (...a) => { warnings.push(a.join(' ')); };
    try {
      const doc = new jsPDF({ unit: 'mm', format: fmt(first), orientation: ori(first), compress: true });
      for (const f of fonts) {
        doc.addFileToVFS(f.file, f.data);
        doc.addFont(f.file, f.family, f.style);
      }
      for (let i = 0; i < job.pages.length; i++) {
        const p = job.pages[i];
        if (i > 0) doc.addPage(fmt(p), ori(p));
        const host = document.createElement('div');
        host.innerHTML = p.svg;
        document.body.appendChild(host);
        await doc.svg(host.firstElementChild, { x: 0, y: 0, width: p.w, height: p.h });
        host.remove();
      }
      const buf = doc.output('arraybuffer');
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { ok: true, b64: btoa(bin), warnings };
    } catch (e) {
      return { ok: false, error: String(e), warnings };
    } finally {
      console.warn = origWarn;
    }
  }, { job: { ...job }, fonts });
  const ms = Date.now() - t0;
  const entry = { file: `${job.file}.pdf`, custom: !!job.custom, pages: job.pages.map(({ w, h, label }) => ({ w, h, label })), ok: res.ok, error: res.error, warnings: [...new Set(res.warnings)], ms };
  if (res.ok) {
    fs.writeFileSync(path.join(out, entry.file), Buffer.from(res.b64, 'base64'));
    entry.bytes = fs.statSync(path.join(out, entry.file)).size;
  }
  manifest.push(entry);
  console.log(`${entry.ok ? 'ok  ' : 'FAIL'} ${entry.file.padEnd(28)} ${String(ms).padStart(5)} ms ${entry.bytes ?? ''} ${entry.error ?? ''} ${entry.warnings.length ? 'warnings: ' + entry.warnings.slice(0, 3).join(' | ') : ''}`);
}
await browser.close();
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
