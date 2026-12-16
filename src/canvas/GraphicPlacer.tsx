// Placing a line or area on a sketch (plan 5, stage 5.3): a transparent SVG over the sketch's page while
// the 'graphic' tool is picked in the Tactical graphics panel.
// - Each click places the next point of the standard's draw rule; the Tools panel says what it does. The
//   graphic follows the pointer as soon as there are enough points.
// - A graphic with a fixed number of points is placed with its last click. Otherwise Enter or a
//   double-click finishes. Backspace takes back a point, Esc drops the graphic in progress.
// - One graphic is one undo step, on the active layer. The tool stays on for the next one.
// - A hidden or locked active layer refuses; the Tools panel says why.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { pointCountFits, pointRule } from '../symbols/graphics';
import { screenToSketch, type Point } from './geometry';
import { GraphicShape } from './GraphicShape';
import { addObject, drawTarget, graphicObject, type NewGraphic } from './objectOps';
import { addPoint, nextPoint } from './tools';

/** A press this near the last point is the second half of a double-click, not another point. */
const SAME_PX = 4;

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  graphic: NewGraphic;
  activeLayerId: string | undefined;
  /** CSS px per mm. */
  scale: number;
  /** How many points are placed so far. */
  onProgress: (count: number) => void;
}

const isEditable = (t: EventTarget | null) =>
  !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

export function GraphicPlacer({ sketch, store, graphic, activeLayerId, scale, onProgress }: Props) {
  const [points, setPoints] = useState<Point[]>([]);
  const [at, setAt] = useState<Point | null>(null);
  // The same as `points`, for events that come faster than renders.
  const placed = useRef<Point[]>([]);
  const rule = pointRule(graphic.sidc.entity);
  const target = drawTarget(sketch, activeLayerId);
  const refused = 'refused' in target;
  const minMm = SAME_PX / scale;

  const set = (next: Point[]) => {
    placed.current = next;
    setPoints(next);
    onProgress(next.length);
  };
  // The count in the Tools panel starts again when this editor goes (another tool or sketch).
  const progress = useRef(onProgress);
  useEffect(() => {
    progress.current = onProgress;
  });
  useEffect(
    () => () => {
      // Only this editor\'s own points: another sketch may have started counting.
      if (placed.current.length) progress.current(0);
    },
    [],
  );

  /** Places the graphic when it has enough points. */
  const finish = (all: readonly Point[]): boolean => {
    if (!rule || 'refused' in target || !pointCountFits(rule, all.length)) return false;
    store.commit(addObject(sketch.id, graphicObject(graphic, all, target.layerId)));
    set([]);
    return true;
  };

  const locate = (e: PointerEvent<SVGSVGElement>): Point => {
    const p = screenToSketch(e, e.currentTarget.getBoundingClientRect(), sketch).p;
    return nextPoint(placed.current, p, e.shiftKey);
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !rule || refused) return;
    e.preventDefault();
    const next = addPoint(placed.current, locate(e), minMm);
    if (next.length === placed.current.length) return;
    if (rule.max !== null && next.length >= rule.max && finish(next)) return;
    set(next);
  };

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
      if (!placed.current.length) return;
      if (e.key === 'Escape') set([]);
      else if (e.key === 'Backspace' || e.key === 'Delete') set(placed.current.slice(0, -1));
      // Enter on a button belongs to that button.
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest?.('button, a, summary')) {
        finish(placed.current);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  });

  // What it would be with the next point at the pointer.
  const shown = at ? addPoint(points, at, minMm) : points;
  const drawable = !!rule && pointCountFits(rule, shown.length);
  const r = SAME_PX / scale;
  return (
    <svg
      className={`sketch-page__editor sketch-page__editor--${refused ? 'refused' : 'drawing'}`}
      viewBox={`0 0 ${sketch.widthMm} ${sketch.heightMm}`}
      preserveAspectRatio="none"
      overflow="hidden"
      data-testid="graphic-placer"
      data-points={points.length}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => setAt(refused ? null : locate(e))}
      onPointerLeave={() => setAt(null)}
      onDoubleClick={() => finish(placed.current)}
    >
      <g pointerEvents="none">
        {drawable && shown.length > 0 && (
          <g opacity={0.6} data-testid="graphic-ghost">
            <GraphicShape o={graphicObject(graphic, shown, undefined, 'preview')} />
          </g>
        )}
        {points.length > 0 && !drawable && shown.length > 1 && (
          <polyline
            className="sketch-graphic__guide"
            points={shown.map((p) => `${p.x},${p.y}`).join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {points.map((p, i) => (
          <circle key={i} className="sketch-graphic__placed" cx={p.x} cy={p.y} r={r} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}
