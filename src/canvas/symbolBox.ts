// How much room a symbol takes on the sketch (plan 4, stage 4.3): the box around everything it draws,
// labels included, as the symbol engine reports it. The handles, the marquee and hit testing use it.
// Until the engine is loaded it is a square of the symbol's basic size.
import type { SymbolEngine } from '../symbols/engine';
import { UNITS_PER_L } from '../symbols/engine';
import type { EngineState } from '../symbols/useSymbolEngine';
import type { Box } from './geometry';
import type { SymbolBox, SymbolObject } from './selection';
import { drawingBounds, turnOf } from './SymbolShape';

const square: SymbolBox = (o) => ({ x: o.x - o.sizeMm / 2, y: o.y - o.sizeMm / 2, w: o.sizeMm, h: o.sizeMm });

/** The box around `b` after turning it by `degrees` (clockwise on screen) around 0, 0. */
export function turnedBox(b: Box, degrees: number): Box {
  if (degrees % 360 === 0) return b;
  const a = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const corners = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x, b.y + b.h],
    [b.x + b.w, b.y + b.h],
  ] as const;
  const xs = corners.map(([x, y]) => x * cos - y * sin);
  const ys = corners.map(([x, y]) => x * sin + y * cos);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const perEngine = new WeakMap<SymbolEngine, SymbolBox>();

/** The same function for the same engine, with one box kept per object (objects never change in place). */
export function symbolBoxFor(state: EngineState): SymbolBox {
  if (state.status !== 'ready') return square;
  const { engine } = state;
  let box = perEngine.get(engine);
  if (!box) {
    const known = new WeakMap<SymbolObject, Box>();
    box = (o) => {
      let b = known.get(o);
      if (!b) {
        const drawing = engine.drawing(o);
        const k = o.sizeMm / UNITS_PER_L;
        const d = turnedBox(drawingBounds(drawing), turnOf(o, drawing));
        b = { x: o.x + d.x * k, y: o.y + d.y * k, w: d.w * k, h: d.h * k };
        known.set(o, b);
      }
      return b;
    };
    perEngine.set(engine, box);
  }
  return box;
}
