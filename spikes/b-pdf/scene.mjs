// Builds the test scene as an SVG string in millimetres for a page of w x h mm.
// - A 10 mm grid and a 100 mm ruler at TRUE scale (to check that printed size = real size).
// - A content block (text, drawing styles, APP-6 symbols, multipoint graphics) scaled down only
//   when the page is too small for it.
import ms from 'milsymbol';
import * as R from '@armyc2.c5isr.renderer/mil-sym-ts';

const { WebRenderer, Modifiers } = R;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// milsymbol single-point symbol, placed with its anchor at (x, y), `size` mm across the frame.
function symbol(sidc, x, y, sizeMm, mods = {}) {
  const s = new ms.Symbol(sidc, { size: 100, fontfamily: 'Arimo', ...mods });
  const { width, height } = s.getSize();
  const a = s.getAnchor();
  const k = sizeMm / 100; // milsymbol "size" (100 px) is mapped to sizeMm
  // Keep milsymbol's own viewBox (its origin is not 0,0); only place and size the element in mm.
  return s.asSVG().replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/,
    `<svg$1 x="${x - a.x * k}" y="${y - a.y * k}" width="${width * k}" height="${height * k}"`);
}

// mil-sym-ts multipoint graphic. Paper mm are mapped to a tiny pseudo-geographic area near 0,0
// (lon = x / 1e4, lat = -y / 1e4); 1000 px across 300 mm sets line and label size. The renderer returns GeoSVG with its geographic corners,
// which we map back to mm.
function multipoint(sidc, pointsMm, label) {
  const S = 1e4;
  const pts = pointsMm.map(([x, y]) => `${x / S},${-y / S}`).join(' ');
  const mods = new Map([[Modifiers.T_UNIQUE_DESIGNATION_1, label]]);
  const attrs = new Map([['fontFamily', 'Arimo']]);
  const bbox = `0,${-300 / S},${300 / S},0`;
  const out = WebRenderer.RenderSymbol2D('id', label, '', sidc, pts, 1000, 1000, bbox, mods, attrs, WebRenderer.OUTPUT_FORMAT_GEOSVG);
  if (out.startsWith('{')) throw new Error(`mil-sym-ts: ${out}`);
  const num = (tag) => out.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))[1].trim().split(/\s+/).map(Number);
  const [tlLon, tlLat] = num('geoTL');
  const [brLon, brLat] = num('geoBR');
  const x = tlLon * S, y = -tlLat * S, w = (brLon - tlLon) * S, h = (tlLat - brLat) * S;
  const pw = Number(out.match(/width="([\d.]+)px"/)[1]), ph = Number(out.match(/height="([\d.]+)px"/)[1]);
  const inner = out.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<metadata>[\s\S]*?<\/metadata>/, '');
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${pw} ${ph}" preserveAspectRatio="none">${inner}</svg>`;
}

const CONTENT_W = 190, CONTENT_H = 130;

function content() {
  const t = [];
  t.push(`<rect x="0" y="0" width="${CONTENT_W}" height="${CONTENT_H}" fill="#ffffff" stroke="#1f4e79" stroke-width="0.5"/>`);
  t.push(`<text x="5" y="10" font-family="Roboto" font-weight="bold" font-size="6">Roboto Bold: NATO Operational Sketch</text>`);
  t.push(`<text x="5" y="18" font-family="Open Sans" font-size="5">Open Sans regular: Opdracht · Rol · Effect · Endstate</text>`);
  t.push(`<text x="5" y="25" font-family="Arimo" font-style="italic" font-size="4.5">Arimo italic (Arial substitute): 14-12-2026 1700</text>`);
  t.push(`<text x="5" y="32" font-family="Arimo" font-size="4.5" text-decoration="underline">Arimo underlined (text-decoration)</text>`);
  // svg2pdf ignores text-decoration, so an exporter would draw the underline as a line:
  t.push(`<text x="100" y="32" font-family="Arimo" font-size="4.5">Arimo underlined (drawn line)</text><line x1="100" y1="33" x2="157" y2="33" stroke="#000" stroke-width="0.3"/>`);
  // Drawing styles
  t.push(`<line x1="5" y1="40" x2="60" y2="40" stroke="#c00000" stroke-width="0.8"/>`);
  t.push(`<line x1="5" y1="45" x2="60" y2="45" stroke="#c00000" stroke-width="0.8" stroke-dasharray="4 2"/>`);
  t.push(`<line x1="5" y1="50" x2="60" y2="50" stroke="#c00000" stroke-width="0.8" stroke-dasharray="0.8 1.6" stroke-linecap="round"/>`);
  t.push(`<line x1="5" y1="55" x2="60" y2="55" stroke="#0070c0" stroke-width="2" stroke-opacity="0.4"/>`);
  t.push(`<polygon points="70,36 100,38 95,58 72,55" fill="#00b050" fill-opacity="0.35" stroke="#00602b" stroke-width="0.6"/>`);
  t.push(`<ellipse cx="120" cy="47" rx="14" ry="8" fill="none" stroke="#7030a0" stroke-width="0.6" stroke-dasharray="3 1.5"/>`);
  t.push(`<path d="M140,55 L175,40" stroke="#000" stroke-width="0.6" fill="none"/><polygon points="175,40 170,40.5 172.5,44" fill="#000"/>`);
  // APP-6(E) Ver 1 single-point symbols (milsymbol), version 14
  t.push(symbol('140310001612110000000000000000', 20, 82, 12, { uniqueDesignation: '1', higherFormation: '11', staffComments: '' }));
  t.push(symbol('140610001512050000000000000000', 55, 82, 12, { uniqueDesignation: 'A' }));
  t.push(symbol('140315000012010000000000000000', 90, 82, 10));
  t.push(symbol('140320000011200000000000000000', 120, 82, 10));
  // Multipoint graphics (mil-sym-ts)
  t.push(multipoint('140325000011010000000000000000', [[10, 100], [60, 105], [110, 98], [180, 104]], 'BDE'));
  t.push(multipoint('140325000014030000000000000000', [[10, 120], [180, 118]], 'BLUE'));
  t.push(multipoint('140325000015020000000000000000', [[140, 70], [175, 68], [182, 88], [150, 92]], 'ALPHA'));
  return t.join('\n');
}

export function sceneSvg(w, h, label) {
  const g = [];
  // True-scale 10 mm grid over the whole page.
  for (let x = 0; x <= w; x += 10) g.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#d9e2ec" stroke-width="0.15"/>`);
  for (let y = 0; y <= h; y += 10) g.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#d9e2ec" stroke-width="0.15"/>`);
  g.push(`<rect x="0.25" y="0.25" width="${w - 0.5}" height="${h - 0.5}" fill="none" stroke="#000" stroke-width="0.5"/>`);
  // True-scale ruler: 100 mm (or 50 / 10 mm when the page is narrower).
  const len = [100, 50, 10].find((l) => l + 10 <= w) ?? 10;
  const ry = h - 8;
  g.push(`<line x1="5" y1="${ry}" x2="${5 + len}" y2="${ry}" stroke="#000" stroke-width="0.3"/>`);
  for (let i = 0; i <= len; i += 10) g.push(`<line x1="${5 + i}" y1="${ry - 2}" x2="${5 + i}" y2="${ry}" stroke="#000" stroke-width="0.3"/>`);
  g.push(`<text x="5" y="${ry + 4}" font-family="Arimo" font-size="3">${len} mm ruler, page ${esc(label)} = ${w} x ${h} mm</text>`);
  // Content block, centred, scaled down only if needed (never up).
  const k = Math.min(1, (w - 10) / CONTENT_W, (h - 22) / CONTENT_H);
  const cx = (w - CONTENT_W * k) / 2;
  g.push(`<g transform="translate(${cx} 5) scale(${k})">${content()}</g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${g.join('\n')}</svg>`;
}
