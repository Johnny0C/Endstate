// @vitest-environment jsdom
// The SVG export (Phase 8, stage 8.1): a standalone picture in mm, drawn as on screen, without what
// only helps while editing. The layout itself is tested in pictureLayout.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Project } from '../model/schema';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { richProject } from '../test/fixtures';
import { exportFileName, exportSvg, usedFaces } from './svgExport';

beforeAll(() => loadSymbolEngine());

/** The rich project without its line (the graphic library needs a real canvas) and with a symbol
 * that breaks a rule: infantry may not be turned (decision 31). */
function project(): Project {
  const p = richProject();
  const sketch = p.sketches[0]!;
  sketch.objects = sketch.objects
    .filter((o) => o.kind !== 'tacticalGraphic')
    .map((o) => (o.kind === 'symbol' ? { ...o, rotation: 45 } : o));
  return p;
}

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;

describe('exportSvg', () => {
  it('makes a standalone SVG of the sheet at the paper size in mm', async () => {
    const svg = await exportSvg(project(), { kind: 'sheet' }, { embedFonts: false });
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg')).toBe(true);
    const root = parse(svg);
    expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
    expect(root.getAttribute('width')).toBe('420mm');
    expect(root.getAttribute('height')).toBe('297mm');
    expect(root.getAttribute('viewBox')).toBe('0 0 420 297');
    expect(svg).toContain('Beveilig brug X.');
  });

  it('draws the symbols, but not the mark on one that breaks a rule, and no app attributes', async () => {
    const svg = await exportSvg(project(), { kind: 'sheet' }, { embedFonts: false });
    expect(svg).toContain('translate(40 30) scale(');
    expect(svg).not.toContain('#D97706');
    expect(svg).not.toMatch(/\sdata-[a-z-]+=/);
    expect(svg).not.toMatch(/\saria-[a-z-]+=/);
  });

  it('leaves out hidden objects and hidden layers', async () => {
    const p = project();
    let svg = await exportSvg(p, { kind: 'sheet' }, { embedFonts: false });
    expect(svg).not.toContain('Linie'); // a hidden text
    const layer = p.sketches[0]!.layerTree[0];
    if (layer?.kind === 'folder') layer.visible = false;
    svg = await exportSvg(p, { kind: 'sheet' }, { embedFonts: false });
    expect(svg).not.toContain('translate(40 30) scale(');
  });

  it('exports one sketch on a page of its own size', async () => {
    const p = project();
    const sketch = p.sketches[0]!;
    const root = parse(await exportSvg(p, { kind: 'sketch', sketchId: sketch.id }, { embedFonts: false }));
    expect(root.getAttribute('width')).toBe('120mm');
    expect(root.getAttribute('height')).toBe('80mm');
    expect(root.querySelector('title')?.textContent).toBe('Initial situation');
  });

  it('finds the font faces the text uses', () => {
    const root = parse(
      '<svg xmlns="http://www.w3.org/2000/svg"><g font-family="&quot;Arimo&quot;, sans-serif" font-weight="bold">' +
        '<text>A</text><text font-style="italic">B</text></g><text font-family="Roboto">C<tspan font-weight="700">D</tspan></text>' +
        '<text font-family="Open Sans"> </text></svg>',
    );
    expect([...usedFaces(root)].sort()).toEqual([
      'Arimo|700|italic',
      'Arimo|700|normal',
      'Roboto|400|normal',
      'Roboto|700|normal',
    ]);
  });

  it('names the file after the project, or the project and the sketch', () => {
    const p = project();
    const now = new Date('2026-12-19T10:00:00Z');
    expect(exportFileName(p, { kind: 'sheet' }, '.svg', now)).toBe('Oefening Noord 19-12-2026.svg');
    expect(exportFileName(p, { kind: 'sketch', sketchId: p.sketches[0]!.id }, '.svg', now)).toBe(
      'Oefening Noord - Initial situation 19-12-2026.svg',
    );
  });
});
