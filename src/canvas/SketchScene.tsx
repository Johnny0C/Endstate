// A sketch's content as SVG in mm (plan 3, stage 3.1, choice 1): the one renderer used in the
// full-size view, in frames on the sheet and for the whole-page sketch. Draw order, colours, dashes,
// arrowheads and text layout come from render.ts. Symbols are in
// SymbolShape.tsx, lines and areas of the standard in GraphicShape.tsx.
import { memo, useContext } from 'react';
import type { Sketch, SketchObject } from '../model/schema';
import { arcDirection, arcOf, arcPath, arcPoint } from './arc';
import { ExportMode } from './exportMode';
import { GraphicShape } from './GraphicShape';
import { measureText, useFontsVersion } from './measure';
import { arrowHead, arrowLength, drawOrder, layoutText, shaftPoints, splitColor, strokeAttrs } from './render';
import { SymbolShape } from './SymbolShape';
import { turnAttr } from './turn';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
type Point = { x: number; y: number };

const pts = (points: readonly Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

function fillAttrs(fill: { color: string } | undefined) {
  if (!fill) return { fill: 'none' };
  const { color, opacity } = splitColor(fill.color);
  return { fill: color, fillOpacity: opacity === 1 ? undefined : opacity };
}

/** A line or polyline with optional arrowheads (master prompt §6.1 "Arrows"). */
function Line({ o }: { o: Extract<Drawing, { shape: 'line' | 'polyline' }> }) {
  const w = o.stroke.widthMm;
  const arc = o.shape === 'line' ? arcOf(o.points[0], o.points[1], o.bend) : undefined;
  const shaft = arc ? [] : shaftPoints(o.points, o.startArrow, o.endArrow, w);
  const n = o.points.length;
  const heads: { kind: 'open' | 'filled'; tri: [Point, Point, Point] }[] = [];
  const add = (kind: 'none' | 'open' | 'filled' | undefined, from?: Point, tip?: Point) => {
    if (!kind || kind === 'none' || !from || !tip) return;
    const tri = arrowHead(from, tip, w);
    if (tri) heads.push({ kind, tri });
  };
  if (arc) {
    // A head points along the arc at its end: seen from a step back along the tangent there.
    const back = (at: number, sign: 1 | -1): Point => {
      const [p, d] = [arcPoint(arc, at), arcDirection(arc, at)];
      return { x: p.x - d.x * sign, y: p.y - d.y * sign };
    };
    add(o.endArrow, back(1, 1), o.points[1]);
    add(o.startArrow, back(0, -1), o.points[0]);
  } else {
    add(o.endArrow, o.points[n - 2], o.points[n - 1]);
    add(o.startArrow, o.points[1], o.points[0]);
  }
  // The line stops short of a filled head, so its end never shows past the point.
  let bent = '';
  if (arc) {
    const pull = (arrowLength(w) * 0.6) / (arc.r * Math.abs(arc.sweep));
    const [from, to] = [o.startArrow === 'filled' ? pull : 0, o.endArrow === 'filled' ? 1 - pull : 1];
    bent = arcPath(arc, ...(from < to ? [from, to] : [0, 1]));
  }
  const stroke = strokeAttrs(o.stroke);
  const { color, opacity } = splitColor(o.stroke.color);
  return (
    <g data-object-id={o.id} data-shape={o.shape}>
      {arc ? (
        <path d={bent} fill="none" {...stroke} />
      ) : (
        <polyline points={pts(shaft)} fill="none" {...stroke} />
      )}
      {heads.map(({ kind, tri }, i) =>
        kind === 'filled' ? (
          <polygon
            key={i}
            points={pts(tri)}
            fill={color}
            fillOpacity={opacity === 1 ? undefined : opacity}
            stroke="none"
          />
        ) : (
          <polyline
            key={i}
            points={pts([tri[1], tri[0], tri[2]])}
            fill="none"
            {...stroke}
            strokeDasharray={undefined}
          />
        ),
      )}
    </g>
  );
}

/** Underline below the baseline, and its thickness, in em (about where the bundled fonts put it). */
const UNDERLINE_OFFSET = 0.1;
const UNDERLINE_WIDTH = 0.06;

function Text({ o }: { o: Extract<Drawing, { shape: 'text' }> }) {
  const layout = layoutText(o.text, o.font, o.box?.w, measureText);
  const { color, opacity } = splitColor(o.color);
  // In exports underlines are lines: svg2pdf.js leaves text-decoration out (spike b, problem 2).
  const exporting = useContext(ExportMode);
  const drawnUnderline = exporting && o.font.underline;
  const underlines = drawnUnderline
    ? layout.lines.flatMap((line, i) => {
        const w = measureText(line, o.font);
        if (!line.trim() || !(w > 0)) return [];
        const x0 = o.x + layout.anchorX - (layout.anchor === 'middle' ? w / 2 : layout.anchor === 'end' ? w : 0);
        const y = o.y + layout.firstBaseline + i * layout.lineHeightMm + UNDERLINE_OFFSET * layout.sizeMm;
        return [{ x0, x1: x0 + w, y }];
      })
    : [];
  return (
    <g data-object-id={o.id} data-shape="text" transform={turnAttr(o.rotation, o.x, o.y)}>
      {o.box && (o.box.fill || o.box.stroke) && (
        <rect
          x={o.x}
          y={o.y}
          width={layout.w}
          height={layout.h}
          {...fillAttrs(o.box.fill)}
          {...(o.box.stroke ? strokeAttrs(o.box.stroke) : { stroke: 'none' })}
        />
      )}
      <text
        x={o.x + layout.anchorX}
        y={o.y + layout.firstBaseline}
        fontFamily={`"${o.font.family}", sans-serif`}
        fontSize={layout.sizeMm}
        fontWeight={o.font.bold ? 700 : 400}
        fontStyle={o.font.italic ? 'italic' : undefined}
        textDecoration={o.font.underline && !drawnUnderline ? 'underline' : undefined}
        textAnchor={layout.anchor}
        fill={color}
        fillOpacity={opacity === 1 ? undefined : opacity}
        style={{ whiteSpace: 'pre' }}
      >
        {layout.lines.map((line, i) => (
          <tspan key={i} x={o.x + layout.anchorX} dy={i === 0 ? 0 : layout.lineHeightMm}>
            {line || ' '}
          </tspan>
        ))}
      </text>
      {underlines.map((u, i) => (
        <line
          key={i}
          x1={u.x0}
          y1={u.y}
          x2={u.x1}
          y2={u.y}
          stroke={color}
          strokeOpacity={opacity === 1 ? undefined : opacity}
          strokeWidth={UNDERLINE_WIDTH * layout.sizeMm}
        />
      ))}
    </g>
  );
}

export function DrawingShape({ o }: { o: Drawing }) {
  switch (o.shape) {
    case 'line':
    case 'polyline':
      return <Line o={o} />;
    case 'freehand':
      return (
        <polyline
          data-object-id={o.id}
          data-shape="freehand"
          points={pts(o.points)}
          fill="none"
          {...strokeAttrs({ ...o.stroke, cap: o.stroke.cap ?? 'round' })}
        />
      );
    case 'polygon':
      return (
        <polygon
          data-object-id={o.id}
          data-shape="polygon"
          points={pts(o.points)}
          {...fillAttrs(o.fill)}
          {...(o.stroke ? strokeAttrs(o.stroke) : { stroke: 'none' })}
        />
      );
    case 'rect':
      return (
        <rect
          data-object-id={o.id}
          data-shape="rect"
          x={o.x}
          y={o.y}
          width={o.w}
          height={o.h}
          rx={o.cornerMm}
          transform={turnAttr(o.rotation, o.x + o.w / 2, o.y + o.h / 2)}
          {...fillAttrs(o.fill)}
          {...(o.stroke ? strokeAttrs(o.stroke) : { stroke: 'none' })}
        />
      );
    case 'ellipse':
      return (
        <ellipse
          data-object-id={o.id}
          data-shape="ellipse"
          cx={o.cx}
          cy={o.cy}
          rx={o.rx}
          ry={o.ry}
          transform={turnAttr(o.rotation, o.cx, o.cy)}
          {...fillAttrs(o.fill)}
          {...(o.stroke ? strokeAttrs(o.stroke) : { stroke: 'none' })}
        />
      );
    case 'text':
      return <Text o={o} />;
  }
}

/**
 * One object. Memoised by the object itself: Immer keeps unchanged objects identical, so a resize redraws only what changed.
 */
const SceneObject = memo(function SceneObject({ o }: { o: SketchObject }) {
  if (o.kind === 'drawing') return <DrawingShape o={o} />;
  return o.kind === 'symbol' ? <SymbolShape o={o} /> : <GraphicShape o={o} />;
});

/**
 * The sketch's objects, as SVG elements in the sketch's mm. Put it inside an `<svg>` whose viewBox
 * is the sketch's page. Memoised: a sketch that did not change keeps its rendering (Immer keeps
 * unchanged sketches identical).
 *
 * `omit` is the text being edited in place, which the text editor shows instead. `without` and
 * `only` split the scene while objects are dragged (the drag layer, see SketchSvg).
 */
export const SketchScene = memo(function SketchScene({
  sketch,
  omit,
  without,
  only,
}: {
  sketch: Sketch;
  omit?: string | undefined;
  without?: ReadonlySet<string> | undefined;
  only?: ReadonlySet<string> | undefined;
}) {
  useFontsVersion();
  return (
    <>
      {drawOrder(sketch).map((group) => (
        <g
          key={group.key}
          data-layer-id={group.key}
          opacity={group.opacity === 1 ? undefined : group.opacity}
        >
          {group.objects.map((o) =>
            o.id === omit || without?.has(o.id) || (only && !only.has(o.id)) ? null : (
              <SceneObject key={o.id} o={o} />
            ),
          )}
        </g>
      ))}
    </>
  );
});

/**
 * A sketch as a complete SVG: its page in mm, scaled to fill the element, content clipped.
 *
 * `lifted` objects are being dragged (plan choice 3, the drag layer): they move to an SVG of their
 * own on top, which SelectionEditor moves with a transform on the GPU, so a drag renders nothing again. They show above the other objects during the drag and go back to their
 * place in the z-order on drop. (Lifting them inside the one SVG kept the order visible, but made the
 * browser split and redraw everything above them in every frame: stage 3.7, PHASE3_REPORT.md.)
 */
export function SketchSvg({
  sketch,
  className,
  lifted,
  omit,
}: {
  sketch: Sketch;
  className?: string;
  lifted?: ReadonlySet<string> | undefined;
  omit?: string | undefined;
}) {
  const viewBox = `0 0 ${sketch.widthMm} ${sketch.heightMm}`;
  return (
    <>
      <svg className={className} viewBox={viewBox} preserveAspectRatio="none" overflow="hidden" aria-hidden>
        <SketchScene sketch={sketch} omit={omit} without={lifted} />
      </svg>
      {lifted && (
        <div className="sketch-drag-layer" data-testid="drag-layer" aria-hidden>
          <svg viewBox={viewBox} preserveAspectRatio="none" overflow="visible">
            <SketchScene sketch={sketch} only={lifted} />
          </svg>
        </div>
      )}
    </>
  );
}
