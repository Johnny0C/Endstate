// The card over a placed symbol (decision 41): with the Select tool, resting the pointer on a symbol shows
// its name, code and own values, full-size and on the sheet, whether or not the sketch is being edited.
// Not while drawing, placing or dragging. It is outside the sketch's SVG, so it can never be exported.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { screenToSketch, type Box, type Point } from '../canvas/geometry';
import { drawOrder } from '../canvas/render';
import type { SymbolBox, SymbolObject } from '../canvas/selection';
import { symbolBoxFor } from '../canvas/symbolBox';
import type { Sketch } from '../model/schema';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { PlacedSymbolInfo } from './SymbolInfo';

const REST_MS = 500;
const GAP_PX = 8;
/** As .symbol-card in workspace.css. */
const CARD_PX = 300;

interface Card {
  o: SymbolObject;
  scale: number;
  place: { left: number; top?: number; bottom?: number };
}

/** The topmost visible symbol at a point. Locked ones too: the card only informs. */
export function symbolAt(sketch: Sketch, p: Point, boxOf: SymbolBox): SymbolObject | undefined {
  return drawOrder(sketch)
    .flatMap((g) => g.objects)
    .findLast((o): o is SymbolObject => {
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
  const state = useSymbolEngine(false); // The scene loads it when there are symbols.
  const [card, setCard] = useState<Card | null>(null);
  /** The symbol under the pointer; the sheet's own tooltip is kept away there. */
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
    const o = symbolAt(sketch, screenToSketch(e, rect, sketch).p, boxOf);
    if (o?.id !== over) {
      hide();
      setOver(o?.id);
      pressed.current = false;
    } else if (shown) return;
    window.clearTimeout(timer.current);
    if (!o || pressed.current) return;
    const b = boxOf(o);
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
              <PlacedSymbolInfo list={state.list} engine={state.engine} config={shown.o} />
            </div>,
            document.body,
          )
        : null,
  };
}
