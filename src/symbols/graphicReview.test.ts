// The comparison of lines and areas with the standard (decision 47; plan 5, stage 5.5).
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import drawingReview from '../../data/app6e-v1/drawing-review.json';
import found from '../../data/app6e-v1/graphic-review.json';
import { loadCodeList, type CodeList } from './codelist';
import { createGraphicEngine, type GraphicEngine, type GraphicToDraw } from './graphicEngine';
import { angleOf, dot, minus, pt, right, type Pt } from './graphicGeometry';
import { loadGraphicLibrary } from './graphicLibrary';
import { drawingText, reviewGraphic, withWaitingDrawings } from './graphicReview';
import { graphicsData } from './graphics';
import type { SvgPart } from './svgParts';

let list: CodeList;
let engine: GraphicEngine;
let app: GraphicEngine;
beforeAll(async () => {
  const context = { measureText: (text: string) => ({ width: text.length * 7 }) };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  list = await loadCodeList();
  const library = await loadGraphicLibrary();
  engine = createGraphicEngine(withWaitingDrawings(list), library);
  app = createGraphicEngine(list, library);
}, 60_000);
afterAll(() => {
  vi.unstubAllGlobals();
});

const corrected = Object.keys(found.corrected);
const verdicts: Record<string, { verdict: string; drawing: string } | undefined> =
  (drawingReview as { graphics?: Record<string, { verdict: string; drawing: string }> }).graphics ?? {};

/** An example without texts, in drawing units from its first point (a text is 10 high). */
const bare = (code: string, points: Pt[], modifiers = {}): GraphicToDraw => ({
  ...reviewGraphic(code, 10),
  points,
  modifiers,
});
const drawn = (config: GraphicToDraw) => {
  const d = engine.drawing(config);
  if (d.state !== 'drawn') throw new Error(d.reason);
  return d;
};
interface Path {
  lines: Pt[][];
  filled: boolean;
  dashed: boolean;
}
const pathsOf = (config: GraphicToDraw): Path[] =>
  drawn(config).parts.flatMap((p: SvgPart) =>
    p.tag === 'path'
      ? [
          {
            lines: (p.attrs.d as string)
              .split('M')
              .slice(1)
              .map((l) =>
                l
                  .replace('Z', '')
                  .split('L')
                  .map((xy) => xy.split(',').map(Number) as [number, number])
                  .map(([x, y]) => pt(x, y)),
              ),
            filled: p.attrs.fill !== 'none',
            dashed: !!p.attrs.strokeDasharray,
          },
        ]
      : [],
  );
const allPoints = (paths: Path[]) => paths.flatMap((p) => p.lines.flat());
const text = (config: GraphicToDraw, content: string): Pt => {
  const find = (parts: readonly SvgPart[], at: Pt): Pt | undefined => {
    for (const p of parts) {
      if (p.tag === 'text' && p.text === content) return at;
      if (p.tag !== 'g') continue;
      const m = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(p.attrs.transform ?? '');
      const hit = find(p.children, m ? pt(Number(m[1]), Number(m[2])) : at);
      if (hit) return hit;
    }
    return undefined;
  };
  const at = find(drawn(config).parts, pt(0, 0));
  if (!at) throw new Error(`no text ${content}`);
  return at;
};

describe('the findings', () => {
  it('are about lines and areas that were compared', () => {
    for (const code of [...corrected, ...Object.keys(found.notes), ...found.common]) {
      expect(graphicsData.graphics[code], code).toBeDefined();
      expect(
        found.compared.some((group) => code.startsWith(group)),
        code,
      ).toBe(true);
    }
    expect(corrected.filter((code) => code in found.notes)).toEqual([]);
  });

  it('a corrected drawing is used only once it is approved (decision 35)', () => {
    for (const code of corrected) {
      const approved = verdicts[`25:${code}`]?.verdict === 'same';
      expect(app.drawing(reviewGraphic(code)).state, code).toBe(approved ? 'drawn' : 'placeholder');
      expect(engine.drawing(reviewGraphic(code)).state, code).toBe('drawn');
    }
  });

  it('a verdict is about the drawing as it is now', () => {
    // When this fails, the drawing changed after it was judged: judge it again (npm run compare).
    const stale = Object.entries(verdicts).filter(([key, v]) => {
      const now = JSON.stringify(drawingText(engine.drawing(reviewGraphic(key.slice(3)))));
      return v?.drawing !== createHash('sha256').update(now).digest('hex').slice(0, 12);
    });
    expect(stale.map(([key]) => key)).toEqual([]);
  });
});

describe('what was corrected after the templates', () => {
  it('Fix has one jag in the middle, of a fixed size, and an open arrowhead', () => {
    for (const length of [100, 300]) {
      const paths = pathsOf(bare('270503', [pt(length, 0), pt(0, 0)]));
      expect(paths.some((p) => p.filled)).toBe(false);
      expect(paths[0]!.lines[0]).toHaveLength(7);
      expect(Math.max(...paths[0]!.lines[0]!.map((p) => Math.abs(p.y)))).toBeCloseTo(10, 1);
    }
  });

  it('a mine cluster has its half circle on the right of points 1 to 2', () => {
    const ys = allPoints(pathsOf(bare('290400', [pt(100, 0), pt(0, 0)]))).map((p) => p.y);
    expect(Math.min(...ys)).toBeLessThan(-49);
    expect(Math.max(...ys)).toBeLessThan(1);
  });

  it('Turn is a quarter circle that bends to the side of point 3', () => {
    for (const side of [20, -20]) {
      const path = pathsOf(bare('270504', [pt(100, 0), pt(0, 0), pt(50, side)]))[0]!.lines[0]!;
      const far = path.map((p) => p.y).sort((p, q) => Math.abs(q) - Math.abs(p))[0]!;
      expect(far).toBeCloseTo(Math.sign(side) * 50 * (Math.SQRT2 - 1), 0);
    }
  });

  it('a complete roadblock is two crossing lanes of the same size', () => {
    const lines = pathsOf(bare('271204', [pt(0, 0), pt(100, 0), pt(50, 10)])).flatMap((p) => p.lines);
    expect(lines).toHaveLength(4);
    for (const [a, b] of lines) expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeCloseTo(100, 1);
  });

  it('the zigzag of a difficult ford sticks out on both sides, whichever side point 3 is on', () => {
    for (const y of [40, -40]) {
      const paths = pathsOf(bare('271600', [pt(0, 0), pt(100, 0), pt(50, y)]));
      const zigzag = paths.find((p) => !p.dashed)!;
      const ys = zigzag.lines.flat().map((p) => p.y);
      expect(Math.min(...ys)).toBeLessThan(Math.min(0, y) - 5);
      expect(Math.max(...ys)).toBeGreaterThan(Math.max(0, y) + 5);
    }
  });

  it('two-way traffic: the nearest arrow goes back, the other one forward', () => {
    const heads = pathsOf(bare('330302', [pt(0, 0), pt(200, 0)])).filter((p) => p.filled);
    expect(heads).toHaveLength(2);
    const [near, far] = heads.map((h) => h.lines[0]![0]!).sort((p, q) => q.y - p.y) as [Pt, Pt];
    expect(near.y).toBeGreaterThan(far.y);
    expect(near.x).toBeLessThan(100);
    expect(far.x).toBeGreaterThan(100);
  });

  it('Advance to Contact: both zigzag arrows point forward, one on each side', () => {
    const tips = (points: Pt[]) =>
      pathsOf(bare('342900', points))
        .filter((p) => p.filled)
        .map((p) => p.lines[0]![0]!);
    const found2 = tips([pt(200, 0), pt(0, 0), pt(170, 25)]);
    expect(found2).toHaveLength(2);
    for (const p of found2) expect(p.x).toBeGreaterThan(0);
    expect(Math.sign(found2[0]!.y)).toBe(-Math.sign(found2[1]!.y));
  });

  it('circle tasks: an opening of 30 degrees after the start, and the letter where the template has it', () => {
    const [centre, start] = [pt(0, 0), pt(-60, 0)];
    for (const [code, letter, at] of [
      ['342100', 'S', 180],
      ['341500', 'I', 180],
      ['342600', 'C/K', 180],
      ['343200', 'C', 228],
      ['343400', 'D', 228],
    ] as const) {
      const config = bare(code, [centre, start]);
      const u = minus(text(config, letter), centre);
      const turn = ((angleOf(u) - Math.PI) * 180) / Math.PI;
      expect(((turn % 360) + 360) % 360, code).toBeCloseTo(at, 0);
      // Nothing of the circle in the opening, below the start on the left.
      const opening = allPoints(pathsOf(config)).filter((p) => {
        const d = (((((angleOf(p) - Math.PI) * 180) / Math.PI) % 360) + 360) % 360;
        return Math.abs(Math.hypot(p.x, p.y) - 60) < 0.5 && d > 331 && d < 355;
      });
      expect(opening, code).toEqual([]);
    }
  });
});

describe('texts', () => {
  it('an arrow has its name at the rear and the period in front of it, where there is room', () => {
    const modifiers = { T: 'White', W: '240400ZMAY2026', W1: '250300ZMAY2026' };
    const long = bare('151403', [pt(400, 0), pt(0, 0), pt(370, 40)], modifiers);
    expect(text(long, 'WHITE').x).toBeLessThan(text(long, '250300ZMAY2026').x - 50);
    // One below the other when the arrow is short.
    const short = bare('151403', [pt(150, 0), pt(0, 0), pt(120, 40)], modifiers);
    expect(text(short, 'WHITE')).toEqual(text(short, '250300ZMAY2026'));
  });

  it('the letters of Infiltrate and Exfiltrate stand on their line', () => {
    const points = [pt(0, 0), pt(120, 30), pt(240, 60)];
    for (const [code, letters] of [
      ['343700', 'EX'],
      ['343800', 'IN'],
    ] as const) {
      const config = bare(code, points);
      const at = text(config, letters);
      // The line is cut there: it has a piece on both sides at that height.
      const near = pathsOf(config)
        .flatMap((p) => p.lines)
        .filter((l) => l.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 20));
      expect(near.length, code).toBeGreaterThanOrEqual(2);
      const [a, b] = near.map(
        (l) =>
          [...l].sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y))[0]!,
      );
      const side = dot(minus(at, a!), right(minus(b!, a!))) / Math.hypot(b!.x - a!.x, b!.y - a!.y);
      expect(Math.abs(side), code).toBeLessThan(2);
    }
  });

  it('a name along a vertical line reads upward, whichever way the line was drawn', () => {
    for (const points of [
      [pt(0, 0), pt(0, 100), pt(30, 0), pt(30, 100)],
      [pt(0, 100), pt(0, 0), pt(30, 100), pt(30, 0)],
    ]) {
      const group = drawn(bare('271100', points, { T: 'Sword' })).parts.find((p) => p.tag === 'g');
      expect(group?.attrs.transform).toMatch(/rotate\(-90\)/);
    }
  });
});
