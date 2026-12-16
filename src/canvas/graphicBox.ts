// How much room a line or area takes on the sketch (plan 5, stage 5.3): the box around everything it
// draws, texts included, as the graphic engine reports it. The handles and the marquee use it. Until the
// engine is loaded, and for a placeholder, it is the box around its points.
import type { GraphicEngine } from '../symbols/graphicEngine';
import { mmPerUnit } from '../symbols/graphicUnits';
import type { GraphicEngineState } from '../symbols/useGraphicEngine';
import type { Box } from './geometry';
import { boxOfPoints, type GraphicBox, type GraphicObject } from './selection';

const points: GraphicBox = (o) => boxOfPoints(o.points);
const perEngine = new WeakMap<GraphicEngine, GraphicBox>();

/** The same function for the same engine, with one box kept per object (objects never change in place). */
export function graphicBoxFor(state: GraphicEngineState): GraphicBox {
  if (state.status !== 'ready') return points;
  const { engine } = state;
  let box = perEngine.get(engine);
  if (!box) {
    const known = new WeakMap<GraphicObject, Box>();
    box = (o) => {
      let b = known.get(o);
      if (!b) {
        const drawing = engine.drawing(o);
        const [first] = o.points;
        if (drawing.state === 'placeholder' || !first) b = points(o);
        else {
          const k = mmPerUnit(o);
          const d = drawing.bounds;
          b = { x: first.x + d.x * k, y: first.y + d.y * k, w: d.w * k, h: d.h * k };
        }
        known.set(o, b);
      }
      return b;
    };
    perEngine.set(engine, box);
  }
  return box;
}
