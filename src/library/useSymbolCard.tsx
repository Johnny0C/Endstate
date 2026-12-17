// The card over a placed symbol (decision 41), line or area (stage 5.4b): with the Select tool, resting the
// pointer on one shows its name, code and own values, full-size and on the sheet, whether or not the sketch
// is being edited. A line or area is found by its lines and texts, not by the inside of an area.
// Not while drawing, placing or dragging. It is outside the sketch's SVG, so it can never be exported.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { screenToSketch, type Box, type Point } from '../canvas/geometry';
import { drawOrder } from '../canvas/render';
import type { GraphicObject, SymbolBox, SymbolObject } from '../canvas/selection';
import { symbolBoxFor } from '../canvas/symbolBox';
import type { Sketch } from '../model/schema';
import type { GraphicEngine } from '../symbols/graphicEngine';
import { crosses, distance, dot, minus, plus, type Line, type Pt } from '../symbols/graphicGeometry';
import { mmPerUnit } from '../symbols/graphicUnits';
import { useGraphicEngine } from '../symbols/useGraphicEngine';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { PlacedGraphicInfo, PlacedSymbolInfo } from './SymbolInfo';

const REST_MS = 500;
const GAP_PX = 8;
/** How near the pointer must be to a line. */
const NEAR_PX = 5;
/** As .symbol-card in workspace.css. */
const CARD_PX = 300;

type Placed = SymbolObject | GraphicObject;
interface Card {
  o: Placed;
  scale: number;
  place: { left: number; top?: number; bottom?: number };
}

function toLine(p: Pt, line: Line): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Pt, line[i] as Pt];
    const v = minus(b, a);
    const t = Math.max(0, Math.min(1, dot(minus(p, a), v) / (dot(v, v) || 1)));
    best = Math.min(best, distance(p, plus(a, v, t)));
  }
  return best;
}

/** Whether a point in the sketch's mm is within `near` mm of what a line or area draws. */
export function onGraphic(o: GraphicObject, p: Point, engine: GraphicEngine, near: number): boolean {
  const [first] = o.points;
  if (!first) return false;
  const drawing = engine.drawing(o);
  if (drawing.state === 'placeholder') return toLine(p, o.points) <= near;
  const k = mmPerUnit(o);
  const at = { x: (p.x - first.x) / k, y: (p.y - first.y) / k };
  const { x, y, w, h } = drawing.bounds;
  const r = near / k;
  if (at.x < x - r || at.x > x + w + r || at.y < y - r || at.y > y + h + r) return false;
  const { lines, boxes } = drawing.touch;
  return lines.some((l) => toLine(at, l) <= r) || boxes.some((b) => crosses([at, { x: at.x + 1e-3, y: at.y }], b));
}

/** The topmost visible symbol, line or area at a point. Locked ones too: the card only informs. */
export function symbolAt(
  sketch: Sketch,
  p: Point,
  boxOf: SymbolBox,
  touches: (o: GraphicObject) => boolean = () => false,
): Placed | undefined {
  return drawOrder(sketch)
    .flatMap((g) => g.objects)
    .findLast((o): o is Placed => {
      if (o.kind === 'tacticalGraphic') return touches(o);
      if (o.kind !== 'symbol') return false;
      const b = boxOf(o);
      return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    });
}

/** Beside the symbol, right if there is room, else left; growing down, or up in the lower half. */
export function cardPlace(r: Box, view: { w: number; h: number }): Card['place'] {
  const right = r.x + r.w + GAP_PX;
  const left = r.x - GAP_PX - CARD_PX;
  const furthest = view.w - CARD_PX - GAP_PX;
  const x = right <= furthest ? right : left >= GAP_PX ? left : Math.max(furthest, GAP_PX);
  if (r.y + r.h / 2 < view.h / 2) return { left: x, top: Math.max(r.y, GAP_PX) };
  return { left: x, bottom: Math.max(view.h - r.y - r.h, GAP_PX) };
}

export function useSymbolCard(sketch: Sketch, scale: number, enabled: boolean) {
  // The scene loads the engines when there are symbols, or lines and areas. The names come with the first.
  const state = useSymbolEngine(enabled && sketch.objects.some((o) => o.kind === 'tacticalGraphic'));
  const graphicState = useGraphicEngine(false);
  const graphics = graphicState.status === 'ready' ? graphicState.engine : undefined;
  const [card, setCard] = useState<Card | null>(null);
  /** The symbol, line or area under the pointer; the sheet's own tooltip is kept away there. */
  const [over, setOver] = useState<string | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  /** After a press there is no card until the pointer has left the symbol. */
  const pressed = useRef(false);

  const hide = () => {
    window.clearTimeout(timer.current);
    setCard(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!card) return;
    const onKey = () => setCard(null);
    // Captured: the selection's own keys stop there.
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [card]);

  // A symbol that was moved, changed or zoomed is not where the card is.
  const shown = enabled && card?.scale === scale && sketch.objects.includes(card.o) ? card : undefined;

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!enabled || state.status !== 'ready' || e.pointerType === 'touch') return;
    if (e.buttons !== 0) return hide();
    const boxOf = symbolBoxFor(state);
    const rect = e.currentTarget.getBoundingClientRect();
    const { p } = screenToSketch(e, rect, sketch);
    const near = NEAR_PX / scale;
    const o = symbolAt(sketch, p, boxOf, (g) => !!graphics && onGraphic(g, p, graphics, near));
    if (o?.id !== over) {
      hide();
      setOver(o?.id);
      pressed.current = false;
    } else if (shown) return;
    window.clearTimeout(timer.current);
    if (!o || pressed.current) return;
    // A line can cross the whole page, so its card is beside the pointer.
    const b = o.kind === 'symbol' ? boxOf(o) : { x: p.x - near, y: p.y - near, w: 2 * near, h: 2 * near };
    const onScreen = { x: rect.x + b.x * scale, y: rect.y + b.y * scale, w: b.w * scale, h: b.h * scale };
    const place = cardPlace(onScreen, { w: window.innerWidth, h: window.innerHeight });
    timer.current = window.setTimeout(() => setCard({ o, scale, place }), REST_MS);
  };

  return {
    handlers: {
      onPointerMove,
      onPointerLeave: () => {
        hide();
        setOver(undefined);
        pressed.current = false;
      },
      onWheelCapture: hide,
    },
    onPress: () => {
      hide();
      pressed.current = true;
    },
    overSymbol: enabled && over !== undefined,
    card:
      shown && state.status === 'ready'
        ? createPortal(
            <div role="tooltip" className="symbol-card" data-testid="placed-card" style={shown.place}>
              {shown.o.kind === 'symbol' ? (
                <PlacedSymbolInfo list={state.list} engine={state.engine} config={shown.o} />
              ) : (
                graphics && (
                  <PlacedGraphicInfo list={state.list} o={shown.o} drawing={graphics.drawing(shown.o)} />
                )
              )}
            </div>,
            document.body,
          )
        : null,
  };
}
