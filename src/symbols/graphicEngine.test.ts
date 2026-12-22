// Drawing lines and areas (plan 5, stage 5.2): every code draws or gives the placeholder, through its
// points, in the standard's colours, with the texts of its template.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Sidc } from '../model/schema';
import { loadCodeList, type CodeList } from './codelist';
import {
  createGraphicEngine,
  type GraphicDrawing,
  type GraphicEngine,
  type GraphicToDraw,
} from './graphicEngine';
import { cutOut, hatch, labelPoint, pt, rounded, type Pt } from './graphicGeometry';
import { filledIn } from './graphicLabels';
import { loadGraphicLibrary } from './graphicLibrary';
import type { GraphicLibrary } from './graphicRenderer';
import { withWaitingDrawings } from './graphicReview';
import { samplePoints } from './graphicSamples';
import { canBeSmooth, canTextTop, graphicFieldIds, graphicOf, graphicsData, pointRole, pointRule, type PointRole } from './graphics';
import { mmPerUnit } from './graphicUnits';
import { plainSidc } from './sidc';
import type { SvgPart } from './svgParts';

const codes = Object.keys(graphicsData.graphics);

let list: CodeList;
let library: GraphicLibrary;
let engine: GraphicEngine;
const fetched = vi.fn(() => Promise.reject(new Error('no network')));
beforeAll(async () => {
  vi.stubGlobal('fetch', fetched);
  // The library measures its own texts, which we do not use, on a canvas that Node does not have.
  const context = { measureText: (text: string) => ({ width: text.length * 8 }) };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  // With the drawings that wait for the owner's approval.
  list = withWaitingDrawings(await loadCodeList());
  library = await loadGraphicLibrary();
  engine = createGraphicEngine(list, library);
}, 60_000);
afterAll(() => {
  vi.unstubAllGlobals();
});

const VALUES: Record<string, string> = {
  T: 'Raven', T1: '2 BDE', T2: 'II CORPS', H: 'INFO', V: 'M1A2', W: '240400ZMAY2026', W1: '250300ZMAY2026',
  X: '500FTAGL', X1: '3000FTAGL', AP: 'AB1234', Y: '32UMB12341234',
}; // prettier-ignore
const graphic = (
  entity: string,
  modifiers: Record<string, string> = {},
  sidc: Partial<Sidc> = {},
  points: Pt[] = samplePoints(entity),
): GraphicToDraw => ({
  sidc: {
    ...plainSidc('25', entity),
    ...(graphicOf(entity)?.needsEchelon ? { amplifier: '15' } : {}),
    ...sidc,
  },
  modifiers,
  points,
});
const filled = (entity: string) =>
  Object.fromEntries(graphicFieldIds(entity).flatMap((id) => (VALUES[id] ? [[id, VALUES[id]]] : [])));
const draw = (...args: Parameters<typeof graphic>) => {
  const drawing = engine.drawing(graphic(...args));
  if (drawing.state !== 'drawn') throw new Error(`${args[0]}: ${drawing.reason}`);
  return drawing;
};
const flat = (parts: readonly SvgPart[]): SvgPart[] =>
  parts.flatMap((p) => (p.tag === 'g' ? [p, ...flat(p.children)] : [p]));
const textsOf = (d: GraphicDrawing) =>
  d.state === 'drawn' ? flat(d.parts).flatMap((p) => (p.tag === 'text' ? [p.text] : [])) : [];
const colorsOf = (d: GraphicDrawing) =>
  new Set(
    d.state === 'drawn'
      ? flat(d.parts).flatMap((p) => [p.attrs.stroke, p.attrs.fill].filter((c) => c && c !== 'none'))
      : [],
  );
/** The polylines of the graphic's own lines, in mm from its first point. */
const linesOf = (d: GraphicDrawing): Pt[][] =>
  d.state === 'drawn'
    ? d.parts.flatMap((p) =>
        p.tag === 'path'
          ? (p.attrs.d as string)
              .split('M')
              .slice(1)
              .map((line) => {
                const points = line
                  .replace('Z', '')
                  .split('L')
                  .map((xy) => xy.split(',').map(Number) as [number, number])
                  .map(([x, y]) => pt(x * 0.3, y * 0.3));
                return line.endsWith('Z') ? [...points, points[0] as Pt] : points;
              })
          : [],
      )
    : [];
const toLine = (p: Pt, line: Pt[]) =>
  Math.min(
    ...line.slice(1).map((b, i) => {
      const a = line[i] as Pt;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    }),
  );

describe('every line and area', () => {
  it('is drawn, without network', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const status of ['0', '1'])
      for (const modifiers of [false, true]) {
        const missing = codes.filter(
          (c) => engine.drawing(graphic(c, modifiers ? filled(c) : {}, { status })).state !== 'drawn',
        );
        expect(missing).toEqual([]);
      }
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('goes through its points, to within 0.1 mm', () => {
    // These points are not on a line: a centre, a distance, a side, or the place of a letter.
    const beside: ReadonlySet<PointRole> = new Set<PointRole>([
      'centre', 'width', 'arcSide', 'arrowheadBack', 'rear', 'radius', 'innerCorner', 'openingEnd',
      'arcMiddle', 'innerCircle', 'outerCircle', 'sectorRight',
    ]); // prettier-ignore
    // The points are the centre line of these shapes.
    const around = new Set(['lane', 'corridor', 'axis']);
    // Marks without a line (wire, pylons, waves), and texts that stand on the outline.
    const interrupted = new Set(['140100', '282003', '290301', '240501', '240503', '242400', '242500']);
    const misses: string[] = [];
    for (const code of codes) {
      const rule = pointRule(code)!;
      // Coordinates that no rounding can hide behind.
      const points = samplePoints(code).map((p, i) => pt(p.x + 0.137 * (i + 1), p.y - 0.211 * (i + 2)));
      const lines = linesOf(draw(code, {}, {}, points));
      points.forEach((p, i) => {
        const role = pointRole(rule, i, points.length)!;
        const at = pt(p.x - points[0]!.x, p.y - points[0]!.y);
        const d = Math.min(...lines.map((l) => toLine(at, l)));
        const centreLine = around.has(graphicOf(code)!.rule) && role !== 'arrowTip';
        if (d > 0.1 && !beside.has(role) && !centreLine && !interrupted.has(code))
          misses.push(`${code} ${role} ${d.toFixed(2)}`);
      });
    }
    expect(misses).toEqual([]);
  });

  it('lies within the box it reports', () => {
    for (const code of codes) {
      const d = draw(code, filled(code));
      const k = 0.3;
      for (const p of linesOf(d).flat()) {
        expect(p.x).toBeGreaterThanOrEqual(d.bounds.x * k - 0.01);
        expect(p.x).toBeLessThanOrEqual((d.bounds.x + d.bounds.w) * k + 0.01);
        expect(p.y).toBeGreaterThanOrEqual(d.bounds.y * k - 0.01);
        expect(p.y).toBeLessThanOrEqual((d.bounds.y + d.bounds.h) * k + 0.01);
      }
    }
  });

  it('is dashed when planned', () => {
    const solid = codes.filter(
      (c) => !flat(draw(c, {}, { status: '1' }).parts).some((p) => p.attrs.strokeDasharray),
    );
    expect(solid).toEqual([]);
    expect(flat(draw('140300').parts).some((p) => p.attrs.strokeDasharray)).toBe(false);
    // In the template too (8.1.5: "certain control measures ... are drawn in the present status with dashed lines").
    for (const code of codes.filter((c) => graphicOf(c)?.dashed))
      expect(
        flat(draw(code).parts).some((p) => p.attrs.strokeDasharray),
        code,
      ).toBe(true);
  });

  it('never has a text upside down', () => {
    const turn = (points: Pt[]) => points.map((p) => pt(100 - p.x, 70 - p.y));
    for (const code of codes)
      for (const points of [samplePoints(code), turn(samplePoints(code))])
        for (const part of draw(code, filled(code), {}, points).parts) {
          const angle = Number(/rotate\((-?[\d.]+)\)/.exec(part.attrs.transform ?? '')?.[1] ?? 0);
          expect(Math.abs(angle), code).toBeLessThanOrEqual(90.001);
        }
  });
});

describe('colours (8.1.4)', () => {
  it('a friend is black, an enemy red, an obstacle always green', () => {
    expect([...colorsOf(draw('140300', { T: 'A' }))]).toEqual(['#000000']);
    expect([...colorsOf(draw('140300', { T: 'A' }, { standardIdentity: '6' }))]).toEqual(['#FF0000']);
    for (const standardIdentity of ['3', '6'])
      expect([...colorsOf(draw('270100', { T: 'A' }, { standardIdentity }))]).toEqual(['#00FF00']);
    // The examples print the texts of some obstacles in black.
    expect([...colorsOf(draw('290100', { T: 'A' }))].sort()).toEqual(['#000000', '#00FF00']);
    expect(colorsOf(draw('271800')).has('#FFE600')).toBe(true);
  });

  it('writes ENY on an enemy graphic where the template has field N', () => {
    const texts = (entity: string, standardIdentity: string) =>
      textsOf(draw(entity, {}, { standardIdentity }));
    expect(texts('151404', '6')).toEqual(['ENY', 'ENY']);
    expect(texts('110100', '6')).toEqual(['ENY', 'ENY']);
    expect(texts('151404', '3')).toEqual([]);
    expect(texts('140300', '6')).toEqual(['PL', 'PL']);
  });
});

describe('texts', () => {
  it('fills in a line of a template, and leaves out what says nothing', () => {
    expect(filledIn('NAI {T}', { T: 'two' })).toBe('NAI TWO');
    expect(filledIn('NAI {T}', {})).toBe('NAI');
    expect(filledIn('JTAA - {T}', {})).toBe('JTAA');
    expect(filledIn('FSCL {T2} ({AS})', { T2: '2 ABB (DEU)' })).toBe('FSCL 2 ABB (DEU)');
    expect(filledIn('MIN ALT: {X}', {})).toBeUndefined();
    expect(filledIn('MAX RG(1) {AM1}', {})).toBeUndefined();
    expect(filledIn('Grids {H}', {})).toBeUndefined();
    expect(filledIn('{W} - {W1}', { W: 'A' })).toBe('A');
    expect(filledIn('{W} - {W1}', { W1: 'B' })).toBe('- B');
    expect(filledIn('{T}', {})).toBeUndefined();
    expect(filledIn('FLOT', {})).toBe('FLOT');
  });

  it('a hostile text stays a text', () => {
    const T = '<b onclick="x">&amp;</b>';
    expect(textsOf(draw('120200', { T }))).toEqual([`NAI ${T.toUpperCase()}`]);
  });

  it('a period takes two lines, with the dash only when both ends are there', () => {
    const [W, W1] = ['240400ZMAY2026', '250300ZMAY2026'];
    expect(textsOf(draw('241001', { W, W1 }))).toEqual(['FSA', `${W} -`, W1]);
    expect(textsOf(draw('241001', { W }))).toEqual(['FSA', W]);
    expect(textsOf(draw('240201', { W }))).toEqual(['FFA', W]);
  });

  it('interrupts a line where a text stands on it, and nowhere else', () => {
    const ring = (T?: string) => linesOf(draw('272200', T ? { H: T } : {})).length;
    const line = [pt(0, 0), pt(60, 0)];
    expect(linesOf(draw('220100', {}, {}, line))).toHaveLength(2);
    expect(linesOf(draw('140300', { T: 'A' }, {}, line))).toHaveLength(1);
    expect(linesOf(draw('272200'))[0]).toHaveLength(7);
    expect(ring('30 CGH')).toBe(1);
    expect(linesOf(draw('272200', { H: '30 CGH' }))[0]![0]).not.toEqual(linesOf(draw('272200'))[0]![0]);
  });

  it('a boundary has its echelon and names on every piece', () => {
    const texts = textsOf(draw('110100', { T: '1 BDE', T1: '2 BDE' }, { amplifier: '18' }));
    expect(texts.filter((x) => x === '1 BDE')).toHaveLength(3);
    const cross = (amplifier: string) => JSON.stringify(draw('110100', {}, { amplifier }).parts);
    const all = ['11', '12', '13', '14', '15', '16', '17', '18', '21', '22', '23', '24', '25', '26'].map(
      cross,
    );
    expect(new Set(all).size).toBe(14);
  });
});

describe('the engine', () => {
  it('gives the placeholder for a wrong number of points, another kind of code and an unknown one', () => {
    const reason = (g: GraphicToDraw) => {
      const d = engine.drawing(g);
      return d.state === 'placeholder' && [d.reason, d.issues.length > 0];
    };
    expect(reason(graphic('151401', {}, {}, samplePoints('151401').slice(0, 2)))).toEqual([
      'graphic.placeholder.points',
      true,
    ]);
    expect(reason(graphic('130300', {}, {}, [pt(0, 0), pt(9, 9)]))).toEqual([
      'graphic.placeholder.notGraphic',
      true,
    ]);
    expect(reason(graphic('999999', {}, {}, [pt(0, 0), pt(9, 9)]))).toEqual([
      'symbol.placeholder.unknown',
      true,
    ]);
    // A drawing that waits for approval.
    const waiting = createGraphicEngine(
      {
        ...list,
        entity: (set, code) => ({
          ...list.entity(set, code)!,
          render: { engine: 'placeholder', reason: 'own-drawing-waiting' },
        }),
      },
      library,
    ).drawing(graphic('291000'));
    expect(waiting).toMatchObject({ state: 'placeholder', reason: 'symbol.placeholder.entity', issues: [] });
    // "Dismounted": the library has no picture of it.
    expect(reason(graphic('151100', {}, { sector1: '51' }))).toEqual(['symbol.placeholder.modifier', false]);
  });

  it('draws what breaks another rule, and reports it', () => {
    const d = engine.drawing(graphic('140300', { H: 'X' }));
    expect([d.state, d.issues.map((i) => i.message)]).toEqual(['drawn', ['symbol.invalid.textField']]);
  });

  it('keeps the drawing of a graphic that is moved, and makes a new one for another size', () => {
    const at = (dx: number) =>
      graphic(
        '290100',
        {},
        {},
        samplePoints('290100').map((p) => pt(p.x + dx, p.y)),
      );
    expect(engine.drawing(at(33.3))).toBe(engine.drawing(at(0)));
    expect(engine.drawing({ ...at(0), labelMm: 5 })).not.toBe(engine.drawing(at(0)));
    expect(mmPerUnit({})).toBe(0.3);
  });

  it('never fails on points that are all in one place', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const code of codes) {
      const d = engine.drawing(
        graphic(
          code,
          {},
          {},
          samplePoints(code).map(() => pt(5, 5)),
        ),
      );
      expect(Object.values(d.bounds).every(Number.isFinite), code).toBe(true);
      expect(JSON.stringify(d), code).not.toMatch(/NaN|Infinity/);
    }
    errors.mockRestore();
  });
});

describe('the geometry', () => {
  it('cuts a line at a turned box', () => {
    const line = [pt(0, 0), pt(10, 0), pt(10, 10)];
    expect(cutOut(line, { x: 5, y: 0, w: 2, h: 2, angle: 0 })).toEqual([
      [pt(0, 0), pt(4, 0)],
      [pt(6, 0), pt(10, 0), pt(10, 10)],
    ]);
    const far = { x: 5, y: 5, w: 2, h: 2, angle: 0 };
    expect(cutOut(line, far)[0]).toBe(line);
    expect(cutOut([pt(0, 0), pt(1, 0)], { x: 0, y: 0, w: 9, h: 9, angle: 1 })).toEqual([]);
  });

  it('hatches inside an area only, also a hollow one', () => {
    const l = [pt(0, 0), pt(30, 0), pt(30, 10), pt(10, 10), pt(10, 30), pt(0, 30)];
    const lines = hatch([l], 2, 1);
    expect(lines.length).toBeGreaterThan(8);
    for (const [a, b] of lines as [Pt, Pt][]) {
      const m = pt((a.x + b.x) / 2, (a.y + b.y) / 2);
      expect(m.x <= 10.001 || m.y <= 10.001).toBe(true);
      expect(a.x + a.y).toBeCloseTo(b.x + b.y);
    }
  });

  it('puts a label inside a hollow area', () => {
    const l = [pt(0, 0), pt(60, 0), pt(60, 6), pt(6, 6), pt(6, 60), pt(0, 60)];
    const p = labelPoint(l);
    expect(p.x <= 6 || p.y <= 6).toBe(true);
    expect(labelPoint([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)])).toEqual(pt(5, 5));
  });

  it('rounds a coarse curve without moving its points or its straight parts', () => {
    const arc = Array.from({ length: 13 }, (_, i) => pt(20 * Math.cos(i / 4), 20 * Math.sin(i / 4)));
    const smooth = rounded(arc);
    expect(smooth.length).toBe(49);
    for (const p of smooth) expect(Math.hypot(p.x, p.y)).toBeCloseTo(20, 1);
    const corner = [pt(0, 0), pt(10, 0), pt(10, 10)];
    expect(rounded(corner)).toEqual(corner);
  });
});

describe('names, and the tactical assembly area (decision 53)', () => {
  it('writes the name in an assembly area, as AA or as TAA', () => {
    expect(textsOf(draw('150200', { T: 'Raven' }))).toEqual(['AA', 'RAVEN']);
    const tactical = engine.drawing({ ...graphic('150200', { T: 'Raven' }), tactical: true });
    expect(textsOf(tactical)).toEqual(['TAA', 'RAVEN']);
    // Also without a name, and only for the assembly area.
    expect(textsOf(engine.drawing({ ...graphic('150200'), tactical: true }))).toContain('TAA');
    expect(textsOf(engine.drawing({ ...graphic('140300'), tactical: true }))).toEqual(['PL', 'PL']);
  });
});

describe('text at the top of an area (owner, 2026-12-22)', () => {
  const topCodes = codes.filter(canTextTop);
  /** The highest and lowest edge of the texts. */
  const span = (d: GraphicDrawing) => {
    if (d.state !== 'drawn') throw new Error('not drawn');
    const ys = d.touch.boxes.flatMap((b) => [b.y - b.h / 2, b.y + b.h / 2]);
    return { top: Math.min(...ys), bottom: Math.max(...ys), boxes: d.touch.boxes };
  };

  it('is offered for the areas with their text in the middle only', () => {
    expect(topCodes.length).toBe(65);
    for (const code of ['120100', '150200', '151700', '151600', '151100']) expect(canTextTop(code)).toBe(true);
    for (const code of ['140300', '151401', '110100']) expect(canTextTop(code)).toBe(false);
    // Elsewhere the switch changes nothing.
    expect(textsOf(engine.drawing({ ...graphic('140300'), textTop: true }))).toEqual(textsOf(draw('140300')));
  });

  it('moves the text up as one block, inside the shape, centred as before', () => {
    let moved = 0;
    for (const code of topCodes) {
      const mods = graphicFieldIds(code).includes('T') ? { T: 'Raven' } : {};
      const middle = draw(code, mods);
      const top = engine.drawing({ ...graphic(code, mods), textTop: true });
      expect(textsOf(top), code).toEqual(textsOf(middle));
      const a = span(middle);
      const b = span(top);
      if (!a.boxes.length) continue;
      // Never lower than in the middle, the block keeps its height and its place from left to right.
      expect(b.top, code).toBeLessThanOrEqual(a.top + 1e-6);
      expect(b.bottom - b.top, code).toBeCloseTo(a.bottom - a.top, 3);
      for (const [i, box] of b.boxes.entries()) expect(box.x, code).toBeCloseTo((a.boxes[i] as typeof box).x, 3);
      // Below the highest edge of the drawing.
      if (top.state === 'drawn') expect(b.top, code).toBeGreaterThanOrEqual(top.bounds.y - 1e-6);
      if (b.top < a.top - 1) moved++;
    }
    expect(moved).toBeGreaterThan(55);
  });

  it('stands just below the top of a rectangle', () => {
    const square = [pt(0, 0), pt(100, 0), pt(100, 100), pt(0, 100)];
    const b = span(engine.drawing({ ...graphic('120100', { T: 'Raven' }, {}, square), textTop: true }));
    expect(b.top).toBeGreaterThan(0);
    expect(b.top).toBeLessThan(3);
  });
});

describe('smooth lines and areas (decisions 48 and 51)', () => {
  const smoothCodes = codes.filter(canBeSmooth);
  const smooth = (code: string, points?: Pt[], modifiers = {}) => {
    const d = engine.drawing({ ...graphic(code, modifiers, {}, points), smooth: true });
    if (d.state !== 'drawn') throw new Error(code);
    return d;
  };
  /** Four bends behind a wide arrowhead. */
  const axis = [pt(94, 12), pt(72, 38), pt(40, 30), pt(8, 58), pt(94, 38)];

  it('is offered where the shape is free, and changes nothing elsewhere', () => {
    expect(smoothCodes.length).toBeGreaterThan(150);
    for (const code of ['140300', '150200', '151403', '290202', '342900', '152300']) expect(canBeSmooth(code)).toBe(true);
    // Fixed shapes, and the wire between pylons.
    for (const code of ['240804', '152000', '170100', '282003']) expect(canBeSmooth(code)).toBe(false);
    expect(linesOf(smooth('240804'))).toEqual(linesOf(draw('240804')));
  });

  it('every one still goes through the points and lies within its box', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const interrupted = new Set(['140100', '290301', '240501', '240503', '242400', '242500']);
    const misses: string[] = [];
    for (const code of smoothCodes) {
      const isAxis = graphicOf(code)!.rule === 'axis';
      const points = isAxis ? axis : samplePoints(code);
      const d = smooth(code, points);
      expect(JSON.stringify(d), code).not.toMatch(/NaN|Infinity/);
      const lines = linesOf(d);
      const o = points[0]!;
      (isAxis ? points.slice(0, 1) : points).forEach((p, i) => {
        const far = Math.min(...lines.map((l) => toLine(pt(p.x - o.x, p.y - o.y), l)));
        if (far > 0.1 && !interrupted.has(code)) misses.push(`${code} ${i} ${far.toFixed(2)}`);
      });
      const b = d.bounds;
      for (const p of lines.flat())
        expect(
          p.x >= b.x * 0.3 - 0.01 && p.x <= (b.x + b.w) * 0.3 + 0.01 && p.y >= b.y * 0.3 - 0.01,
          code,
        ).toBe(true);
    }
    expect(misses).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('a line has no corners any more; two points stay a straight line', () => {
    const turns = (l: Pt[]) =>
      l.slice(2).map((c, i) => {
        const [a, b] = [l[i]!, l[i + 1]!];
        const t = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
        return Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
      });
    expect(Math.max(...turns(linesOf(draw('140300'))[0]!))).toBeGreaterThan(1);
    expect(Math.max(...turns(linesOf(smooth('140300'))[0]!))).toBeLessThan(0.3);
    const two = [pt(0, 0), pt(40, 10)];
    for (const p of linesOf(smooth('140300', two)).flat()) expect(p.y * 4).toBeCloseTo(p.x, 2);
  });

  it('writes the texts as often as on the straight one, however many points the curve has', () => {
    for (const code of smoothCodes) {
      const points = graphicOf(code)!.rule === 'axis' ? axis : samplePoints(code);
      const straight = textsOf(draw(code, filled(code), {}, points)).sort();
      expect(textsOf(smooth(code, points, filled(code))).sort(), code).toEqual(straight);
    }
  });

  it('keeps the arrowhead: its back corner is the point of the user', () => {
    const o = axis[0]!;
    for (const code of ['151401', '151402', '151403', '151404', '342900']) {
      const at = pt(axis[4]!.x - o.x, axis[4]!.y - o.y);
      const far = (d: GraphicDrawing) => Math.min(...linesOf(d).map((l) => toLine(at, l)));
      // The library itself misses the corner of some by a little.
      expect(far(smooth(code, axis)), code).toBeLessThan(far(draw(code, {}, {}, axis)) + 0.1);
    }
  });

  it('keeps the marks on a smooth area: as many teeth as with straight sides', () => {
    const ends = (d: GraphicDrawing) => linesOf(d).length;
    expect(ends(smooth('270801'))).toBe(ends(draw('270801')));
    expect(ends(smooth('151203'))).toBe(ends(draw('151203')));
  });
});
