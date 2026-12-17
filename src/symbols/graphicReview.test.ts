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
      const given = verdicts[`25:${code}`];
      const approved = given?.verdict === 'same' && given.drawing !== (found.redrawn as Record<string, string>)[code];
      expect(app.drawing(reviewGraphic(code)).state, code).toBe(approved ? 'drawn' : 'placeholder');
      expect(engine.drawing(reviewGraphic(code)).state, code).toBe('drawn');
    }
  });

  it('a verdict is about the drawing as it is now', () => {
    // When this fails, the drawing changed after it was judged: judge it again (npm run compare).
    // The verdicts that `redrawn` names are about the version before, and the code list leaves them out.
    const redrawn: Record<string, string | undefined> = found.redrawn;
    const stale = Object.entries(verdicts).filter(([key, v]) => {
      if (v && v.drawing === redrawn[key.slice(3)]) return false;
      const now = JSON.stringify(drawingText(engine.drawing(reviewGraphic(key.slice(3)))));
      return v?.drawing !== createHash('sha256').update(now).digest('hex').slice(0, 12);
    });
    expect(stale.map(([key]) => key)).toEqual([]);
  });
});

describe('what was corrected after the templates', () => {
  it('Fix has one jag in the middle, almost half as long as the arrow, and an open arrowhead', () => {
    for (const [length, height] of [[100, 17], [200, 34], [600, 40]] as const) { // prettier-ignore
      const paths = pathsOf(bare('270503', [pt(length, 0), pt(0, 0)]));
      expect(paths.some((p) => p.filled)).toBe(false);
      expect(paths[0]!.lines[0]).toHaveLength(7);
      expect(Math.max(...paths[0]!.lines[0]!.map((p) => Math.abs(p.y)))).toBeCloseTo(height, 1);
    }
  });

  it('battlements stand outside the area, whichever way round it was drawn', () => {
    const corners = [pt(0, 0), pt(200, 0), pt(200, 100), pt(0, 100)];
    for (const points of [corners, [...corners].reverse()]) {
      const o = points[0]!;
      const line = pathsOf(bare('151000', points))[0]!.lines[0]!.map((p) => pt(p.x + o.x, p.y + o.y));
      expect(line.some((p) => p.x > 0.01 && p.x < 199.9 && p.y > 0.01 && p.y < 99.9)).toBe(false);
      for (const [far, side] of [[-9, Math.min(...line.map((p) => p.y))], [209, Math.max(...line.map((p) => p.x))]]) // prettier-ignore
        expect(side).toBeCloseTo(far!, 1);
    }
  });

  it('the tooth of an abatis keeps its size', () => {
    for (const length of [100, 300])
      expect(pathsOf(bare('280100', [pt(0, 0), pt(length, 0)]))[0]!.lines[0]).toEqual([
        pt(0, 0),
        pt(9, -20),
        pt(18, 0),
        pt(length, 0),
      ]);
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

describe('what was drawn after the templates in stage 5.6', () => {
  it('a fortified position has its legs on the right of points 1 to 2, at right angles', () => {
    for (const x of [100, -100]) {
      const [line] = pathsOf(bare('291000', [pt(0, 0), pt(x, 0)]))[0]!.lines;
      expect(line).toEqual([pt(0, x * 0.3), pt(0, 0), pt(x, 0), pt(x, x * 0.3)]);
    }
  });

  it('a probable line of deployment is dashed, a named area of interest line is not', () => {
    for (const [code, dashed] of [['141200', true], ['142000', false]] as const) // prettier-ignore
      expect(pathsOf(bare(code, [pt(0, 0), pt(200, 0)])).map((p) => p.dashed)).toEqual([dashed]);
  });

  it('an avenue of approach has its information outside the arrow, above it, also when smooth', () => {
    const config = bare('152300', [pt(200, 0), pt(100, 0), pt(0, 0), pt(170, 30)], { H: 'WADIS', T: '3' });
    for (const smooth of [false, true]) {
      const all = { ...config, smooth };
      const top = Math.min(...allPoints(pathsOf(all)).filter((p) => p.x < -60).map((p) => p.y));
      expect(text(all, 'WADIS').y).toBeLessThan(top - 5);
      expect(Math.abs(text(all, 'AA 3').y)).toBeLessThan(1);
    }
  });

  it('the legs of Navigational lean over the line, on both sides, and keep their size', () => {
    for (const length of [100, 300]) {
      const line = pathsOf(bare('218400', [pt(0, 0), pt(length, 0)]))[0]!.lines[0]!;
      expect(line).toEqual([pt(24, -20), pt(0, 0), pt(length, 0), pt(length - 24, 20)]);
    }
  });

  it('a range fan has its azimuths outside both edges, whichever way it points', () => {
    const fan = [pt(0, 0), pt(0, -300), pt(-100, -100), pt(100, -100), pt(-150, -200), pt(150, -200)];
    const modifiers = { AN: 'A', AN1: 'B', AN2: 'C', AN3: 'D', AN4: 'E' };
    for (const k of [1, -1]) {
      const config = bare(
        '242200',
        fan.map((p) => pt(p.x * k, p.y * k)),
        modifiers,
      );
      expect(text(config, 'A').x * k).toBeLessThan(-45);
      expect(text(config, 'B').x * k).toBeGreaterThan(45);
      expect(text(config, 'D').x * k).toBeGreaterThan(text(config, 'B').x * k);
      // The third part is not there.
      expect(() => text(config, 'E')).toThrow();
    }
  });
});

describe('texts', () => {
  it('names on a steep boundary stand level beside the echelon, on a flatter one along it (decision 56)', () => {
    const modifiers = { T: 'WEST', T1: 'EAST' };
    const turned = (config: GraphicToDraw) =>
      drawn(config).parts.some((p) => p.tag === 'g' && /rotate\((?!0\))/.test(p.attrs.transform ?? ''));
    for (const points of [
      [pt(0, 0), pt(10, 200)],
      [pt(10, 200), pt(0, 0)],
      [pt(0, 0), pt(100, 175)],
    ]) {
      const config = bare('110100', points, modifiers);
      const [west, east] = [text(config, 'WEST'), text(config, 'EAST')];
      expect(west.x).toBeLessThan(east.x - 30);
      expect(west.y).toBeCloseTo(east.y, 1);
      expect(turned(config)).toBe(false);
      expect(text({ ...config, smooth: true }, 'WEST').y).toBeCloseTo(west.y, 1);
    }
    const flat = bare('110100', [pt(0, 0), pt(100, 160)], modifiers);
    expect(turned(flat)).toBe(true);
    // Any other line keeps its texts along it.
    expect(turned(bare('141200', [pt(0, 0), pt(0, 200)]))).toBe(true);
  });

  it('the letter and the information of a bearing line are level', () => {
    const config = bare('220102', [pt(0, 0), pt(100, -100)], { H: 'MSL' });
    expect(JSON.stringify(drawn(config).parts)).not.toMatch(/rotate/);
    const at = text(config, 'MSL');
    expect(at.x).toBeGreaterThan(-at.y + 5);
  });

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
