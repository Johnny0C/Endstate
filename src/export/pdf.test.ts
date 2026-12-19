// PDF export (Phase 8, stage 8.2): exact page sizes, fonts, and the pages of a choice. Drawing the
// pages (svg2pdf.js in a browser) is checked by the e2e suite.
import { describe, expect, it, vi } from 'vitest';
import { pageSizeMm } from '../model/paper';
import { richProject } from '../test/fixtures';
import { addPdfPage, mapFontFamilies, pdfFace, startPdf } from './pdf';
import { targetsOf } from './PictureExportDialog';

// In Node svg2pdf.js resolves to its UMD build, which wants a global jsPDF; nothing is drawn here.
vi.mock('svg2pdf.js', () => ({ svg2pdf: vi.fn() }));

const PT = 72 / 25.4;

/** Every page's MediaBox from the PDF's text, in pt. */
function mediaBoxes(pdf: string): [number, number][] {
  return [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe('PDF pages', () => {
  it('have the exact size and orientation of every ISO size and custom sizes, up to 5080 mm', () => {
    const sizes = [
      pageSizeMm({ kind: 'iso', size: 'A4', orientation: 'portrait' }),
      pageSizeMm({ kind: 'iso', size: 'A4', orientation: 'landscape' }),
      pageSizeMm({ kind: 'iso', size: 'A3', orientation: 'portrait' }),
      pageSizeMm({ kind: 'iso', size: 'A3', orientation: 'landscape' }),
      pageSizeMm({ kind: 'iso', size: 'A0', orientation: 'portrait' }),
      pageSizeMm({ kind: 'iso', size: 'A6', orientation: 'landscape' }),
      { w: 1500, h: 600 },
      { w: 120, h: 80 },
      { w: 10, h: 10 },
      { w: 5080, h: 5080 },
    ];
    const doc = startPdf(sizes[0]!);
    for (const s of sizes.slice(1)) addPdfPage(doc, s);
    const boxes = mediaBoxes(doc.output());
    expect(boxes).toHaveLength(sizes.length);
    sizes.forEach((s, i) => {
      expect(Math.abs(boxes[i]![0] - s.w * PT)).toBeLessThan(0.01);
      expect(Math.abs(boxes[i]![1] - s.h * PT)).toBeLessThan(0.01);
    });
  });
});

describe('PDF fonts', () => {
  it('maps the faces of the picture to the bundled TrueType fonts; Arial is Arimo', () => {
    expect(pdfFace('Roboto|400|normal')).toEqual({ family: 'Roboto', style: 'normal' });
    expect(pdfFace('Open Sans|700|italic')).toEqual({ family: 'Open Sans', style: 'bolditalic' });
    expect(pdfFace('arimo|700|normal')).toEqual({ family: 'Arimo', style: 'bold' });
    expect(pdfFace('Arial|400|italic')).toEqual({ family: 'Arimo', style: 'italic' });
    expect(pdfFace('Comic Sans|400|normal')).toBeUndefined();
  });

  it('rewrites Arial in the picture, which a PDF would not embed', () => {
    const svg = new (class {
      attrs = new Map<string, string>([['font-family', 'Arial, sans-serif']]);
      child = { attrs: new Map<string, string>([['font-family', '"Arial"']]) };
      getAttribute(n: string) {
        return this.attrs.get(n) ?? null;
      }
      setAttribute(n: string, v: string) {
        this.attrs.set(n, v);
      }
      querySelectorAll() {
        const c = this.child;
        return [
          {
            getAttribute: (n: string) => c.attrs.get(n) ?? null,
            setAttribute: (n: string, v: string) => c.attrs.set(n, v),
          },
        ];
      }
    })();
    mapFontFamilies(svg as unknown as Element);
    expect(svg.attrs.get('font-family')).toBe('Arimo, sans-serif');
    expect(svg.child.attrs.get('font-family')).toBe('Arimo');
  });
});

describe('the pages of a choice', () => {
  it('is the sheet, one sketch, or the sheet followed by every sketch', () => {
    const p = richProject();
    const [a, b] = p.sketches;
    expect(targetsOf(p, 'sheet', a!.id)).toEqual([{ kind: 'sheet' }]);
    expect(targetsOf(p, 'sketch', a!.id)).toEqual([{ kind: 'sketch', sketchId: a!.id }]);
    expect(targetsOf(p, 'project', undefined)).toEqual([
      { kind: 'sheet' },
      { kind: 'sketch', sketchId: a!.id },
      { kind: 'sketch', sketchId: b!.id },
    ]);
  });

  it('fits sketch pages to the paper when asked, never the sheet (stage 8.5)', () => {
    const p = richProject();
    const [a, b] = p.sketches;
    expect(targetsOf(p, 'sketch', a!.id, true)).toEqual([{ kind: 'sketch', sketchId: a!.id, fit: true }]);
    expect(targetsOf(p, 'project', undefined, true)).toEqual([
      { kind: 'sheet' },
      { kind: 'sketch', sketchId: a!.id, fit: true },
      { kind: 'sketch', sketchId: b!.id, fit: true },
    ]);
  });
});
