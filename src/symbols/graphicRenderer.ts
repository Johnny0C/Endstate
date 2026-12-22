// A line or area as plain SVG data (plan 5, stage 5.2): its lines (graphicShapes.ts), its texts with the
// gaps they need (graphicLabels.ts), its hatching, and the standard's colours. Everything is a
// vector. mil-sym-ts gives only numbers (polylines), and a few small pictures that go through the
// allow-list of svgParts.ts. Its colours, texts and fills are not used.
import type { Sidc } from '../model/schema';
import type { CodeList } from './codelist';
import {
  corners,
  cutOut,
  hatch,
  boundsOf,
  minus,
  type Bounds,
  type Line,
  type Pt,
  type TurnedBox,
} from './graphicGeometry';
import { filledIn, placeLabels, type Figure } from './graphicLabels';
import type { loadGraphicLibrary } from './graphicLibrary';
import { laidAround, laidOn, smoothPieces, smoothRing, stretched } from './graphicCurve';
import { canBeSmooth, canBeTactical, canTextTop, graphicOf, pointRule } from './graphics';
import { hatchingOf, isDecoratedArea, LINE_WIDTH, outlineOf, shapesOf, type LibraryShapes, type Shape } from './graphicShapes';
import { UNITS_PER_LABEL } from './graphicUnits';
import { parseSvg, type SvgPart } from './svgParts';
import { textWidth } from './textWidth';
import { modifierOf } from './validate';

export type GraphicLibrary = Awaited<ReturnType<typeof loadGraphicLibrary>>;

/** Black for a friend, red for an enemy; obstacles green for everyone (8.1.4, p. 393). */
const BLACK = '#000000';
const RED = '#FF0000';
const GREEN = '#00FF00';
function graphicColor(entity: string, standardIdentity: string): string {
  if (graphicOf(entity)?.green) return GREEN;
  // Suspect (5) and hostile (6), as the library of the single symbols does.
  return standardIdentity === '5' || standardIdentity === '6' ? RED : BLACK;
}

// The library works on a map. We give it a map at the equator so small that it is flat, on which a
// pixel is always the same step, and labels of 12 pixels (its own font size) for our 10 units.
const PX_PER_UNIT = 12 / UNITS_PER_LABEL;
const DEGREES_PER_PX = 1e-5;

/** The library's lines for a graphic, as numbers. Throws when it gives none, or something unusable. */
function libraryShapes({ MilStdSymbol, Point2D, clsRenderer }: GraphicLibrary): LibraryShapes {
  const k = PX_PER_UNIT * DEGREES_PER_PX;
  const converter = {
    GeoToPixels: (p: InstanceType<typeof Point2D>) =>
      new Point2D(p.getX() / DEGREES_PER_PX, -p.getY() / DEGREES_PER_PX),
    PixelsToGeo: (p: InstanceType<typeof Point2D>) =>
      new Point2D(p.getX() * DEGREES_PER_PX, -p.getY() * DEGREES_PER_PX),
  };
  return (entity, points, planned) => {
    const code = `1403${'25'}${planned ? 1 : 0}000${entity}${'0'.repeat(14)}`;
    const symbol = new MilStdSymbol(
      code,
      '',
      points.map((p) => new Point2D(p.x * k, -p.y * k)),
      new Map(),
    );
    symbol.setUseDashArray(true);
    symbol.setUseFillPattern(true);
    // No clip area: nothing is cut off at the edge of a map.
    clsRenderer.renderWithPolylines(symbol, converter, null as never);
    const shapes = symbol.getSymbolShapes().map((shape): Shape => {
      const lines = shape
        .getPolylines()
        .map((line) => line.map((p) => ({ x: p.getX() / PX_PER_UNIT, y: p.getY() / PX_PER_UNIT })));
      const dashes = shape.getStroke()?.getDashArray();
      return {
        lines: lines.filter((l) => l.length > 1),
        dashed: !!dashes && dashes.length > 0,
        ...(shape.getFillColor() ? { fill: 'ink' } : {}),
        ...(shape.getLineColor() ? {} : { stroke: null }),
      };
    });
    const used = shapes.filter((s) => s.lines.length > 0);
    if (!used.length) throw new Error(`The library draws nothing for 25:${entity}`);
    for (const s of used)
      for (const l of s.lines)
        for (const p of l)
          if (!Number.isFinite(p.x + p.y)) throw new Error(`Unusable drawing of 25:${entity}`);
    return used;
  };
}

/** A small picture of the library, scaled and centred on 0, 0. Throws on anything unexpected in it. */
function figure(
  library: GraphicLibrary,
  id: string,
  scale: number,
  keep = (p: SvgPart) => p.tag !== 'text',
): Figure {
  const info = library.SVGLookup.getInstance().getSVGLInfo(id, 14);
  if (!info) throw new Error(`The library has no picture ${id}`);
  const box = info.getBbox();
  const [x, y, w, h] = [box.getX(), box.getY(), box.getWidth(), box.getHeight()];
  const { parts } = parseSvg(`<svg viewBox="${x} ${y} ${w} ${h}">${info.getSVG()}</svg>`);
  const filter = (list: SvgPart[]): SvgPart[] =>
    list.filter(keep).map((p) => (p.tag === 'g' ? { ...p, children: filter(p.children) } : p));
  const transform = `scale(${scale}) translate(${-(x + w / 2)} ${-(y + h / 2)})`;
  return { parts: [{ tag: 'g', attrs: { transform }, children: filter(parts) }], w: w * scale, h: h * scale };
}

/** The modifier in sector 1: the mine types, or what can drive through an area. */
export function sector1Figure(library: GraphicLibrary, sidc: Sidc): Figure | undefined {
  if (sidc.sector1 === '00') return undefined;
  const mines = sidc.entity.startsWith('27') || sidc.entity.startsWith('29');
  return figure(library, `25${sidc.sector1}1`, mines ? 0.25 : 0.36);
}

const CBRN: Readonly<Record<string, string>> = { '2717': 'B', '2718': 'C', '2719': 'N', '2720': 'R' };
/** The triangle in a contaminated area, with its letter, and T for toxic industrial material. */
function cbrnFigure(library: GraphicLibrary, entity: string): Figure | undefined {
  const letter = CBRN[entity.slice(0, 4)];
  if (!letter) return undefined;
  const scale = 0.4;
  const { parts, w, h } = figure(library, '25281400', scale);
  const text = (s: string, y: number): SvgPart => ({
    tag: 'text',
    attrs: {
      x: '0',
      y: String(n(y)),
      textAnchor: 'middle',
      fontSize: String(28 * scale),
      fontWeight: 'bold',
      fill: BLACK,
    },
    text: s,
  });
  const triangle: SvgPart = {
    tag: 'path',
    attrs: { d: `M${-w / 2},${-h / 2}H${w / 2}L0,${h / 2}Z`, fill: '#FFFFFF' },
  };
  return {
    parts: [
      triangle,
      ...parts,
      text(letter, -h * 0.26),
      ...(entity.endsWith('01') ? [text('T', h * 0.36)] : []),
    ],
    w,
    h,
  };
}

export interface GraphicPicture {
  /** In drawing units (a label is 10 high), with the first point at 0, 0. */
  parts: SvgPart[];
  bounds: Bounds;
  /** What the pointer can rest on: the lines, and the boxes of the texts and pictures. */
  touch: { lines: readonly Line[]; boxes: readonly TurnedBox[] };
}

const n = (v: number) => Math.round(v * 1000) / 1000;
const pathOf = (line: Line, closed: boolean) =>
  `M${line.map((p) => `${n(p.x)},${n(p.y)}`).join('L')}${closed ? 'Z' : ''}`;

/**
 * Draws a line or area. `points` are in drawing units. Throws when it cannot be drawn completely; the
 * number of points must already fit the draw rule.
 */
export function drawGraphic(
  list: CodeList,
  library: GraphicLibrary,
  config: {
    sidc: Sidc;
    modifiers: Readonly<Record<string, string>>;
    points: readonly Pt[];
    tactical?: boolean | undefined;
    smooth?: boolean | undefined;
    textTop?: boolean | undefined;
  },
): GraphicPicture {
  const { sidc, modifiers } = config;
  const { entity } = sidc;
  const given = config.points.map((p) => minus(p, config.points[0] as Pt));
  const smooth = !!config.smooth && canBeSmooth(entity);
  const ring = pointRule(entity)?.more === 'corner' || !!pointRule(entity)?.halves;
  const curve = smooth ? smoothPieces(entity, given) : undefined;
  const points = curve && ring ? smoothRing(curve) : given;
  const graphic = graphicOf(entity);
  const planned = sidc.status === '1';
  const color = graphicColor(entity, sidc.standardIdentity);

  // The text that a shape makes room for: in the stars of a decision line, or at the rear of an arrow.
  const roomFor = graphic?.labels?.find((l) => l.at === 'endsBeside' || l.at === 'rearInside');
  const labelWidth = Math.max(
    0,
    ...(roomFor?.text ?? []).map((t) => textWidth(filledIn(t, modifiers) ?? '', UNITS_PER_LABEL, false)),
  );
  const draw = (p: Line) => shapesOf(entity, p, planned, labelWidth, libraryShapes(library));
  let shapes: Shape[];
  if (curve && !ring) {
    const straight = stretched(entity, given, curve);
    shapes = laidOn(entity, curve, straight, draw(straight));
  } else if (curve && isDecoratedArea(entity)) shapes = laidAround(given, curve, draw(given));
  else shapes = draw(points);
  const labels = placeLabels({
    entity,
    points,
    pieces: ring ? undefined : curve,
    shapes,
    sidc,
    modifiers,
    color,
    tactical: !!config.tactical && canBeTactical(entity),
    textTop: !!config.textTop && canTextTop(entity),
    figure: () => sector1Figure(library, sidc),
    sector2Name: modifierOf(list, sidc, 'sector2')?.modifier.name,
  });
  const outline = outlineOf(entity, points, shapes);
  const cbrn = cbrnFigure(library, entity);
  const gaps: TurnedBox[] = labels.map((l) => l.box);
  if (cbrn) {
    const { x, y, w, h } = boundsOf(outline);
    const at = { x: x + w / 2, y: y + h / 2 };
    labels.push({
      parts: [{ tag: 'g', attrs: { transform: `translate(${n(at.x)} ${n(at.y)})` }, children: cbrn.parts }],
      box: { ...at, w: cbrn.w, h: cbrn.h, angle: 0 },
      onLine: false,
    });
  }

  const parts: SvgPart[] = [];
  const cut = (lines: readonly Line[], boxes: readonly TurnedBox[]) =>
    boxes.reduce<readonly Line[]>((rest, box) => rest.flatMap((l) => cutOut(l, box)), lines);

  const pattern = hatchingOf(entity);
  if (pattern) {
    const lines = [
      ...hatch([outline], pattern.gap, 1),
      ...(pattern.cross ? hatch([outline], pattern.gap, -1) : []),
    ];
    parts.push({
      tag: 'path',
      attrs: {
        d: cut(lines, gaps)
          .map((l) => pathOf(l, false))
          .join(''),
        fill: 'none',
        stroke: pattern.stroke ?? color,
        strokeWidth: String(n(LINE_WIDTH * 0.6)),
      },
    });
  }

  const onLine = labels.filter((l) => l.onLine).map((l) => l.box);
  const extent: Pt[] = labels.flatMap((l) => corners(l.box));
  const half = LINE_WIDTH / 2;
  for (const shape of shapes) {
    const closed = shape.closed ?? false;
    const ink = (c: string) => (c === 'ink' ? color : c);
    for (const l of shape.lines)
      for (const p of l) extent.push({ x: p.x - half, y: p.y - half }, { x: p.x + half, y: p.y + half });
    if (shape.fill) {
      parts.push({
        tag: 'path',
        attrs: {
          d: shape.lines.map((l) => pathOf(l, true)).join(''),
          fill: ink(shape.fill),
          ...(shape.fillOpacity ? { fillOpacity: String(shape.fillOpacity) } : {}),
        },
      });
    }
    if (shape.stroke === null) continue;
    const d = shape.lines.flatMap((l) => {
      const whole = closed ? [...l, l[0] as Pt] : l;
      const pieces = cut([whole], onLine);
      if (closed && pieces[0] === whole) return [pathOf(l, true)];
      // A ring that is cut elsewhere stays in one piece where it began.
      const [first, last] = [pieces[0], pieces.at(-1)];
      if (closed && first && last && first !== last && first[0] === whole[0] && last.at(-1) === whole[0])
        return [[...last, ...first.slice(1)], ...pieces.slice(1, -1)].map((piece) => pathOf(piece, false));
      return pieces.map((piece) => pathOf(piece, false));
    });
    if (!d.length) continue;
    parts.push({
      tag: 'path',
      attrs: {
        d: d.join(''),
        fill: 'none',
        stroke: ink(shape.stroke ?? color),
        strokeWidth: String(n(shape.width ?? LINE_WIDTH)),
        ...((shape.dashed ?? (planned || graphic?.dashed === 'all')) ? { strokeDasharray: '6,4' } : {}),
      },
    });
  }
  parts.push(...labels.flatMap((l) => l.parts));
  const touch = {
    lines: shapes.flatMap((s) => (s.closed ? s.lines.map((l) => [...l, l[0] as Pt]) : s.lines)),
    boxes: labels.map((l) => l.box),
  };
  return { parts, bounds: boundsOf(extent), touch };
}
