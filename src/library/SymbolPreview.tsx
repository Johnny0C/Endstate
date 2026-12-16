// A symbol on its own, outside a sketch: fitted in its tile, never enlarged beyond a plain unit's scale.
import { drawingBounds, SymbolGraphic } from '../canvas/SymbolShape';
import type { SymbolDrawing } from '../symbols/engine';

/** Room shown around the symbol, and the least that is shown, in drawing units. */
const PAD = 8;
const MIN_UNITS = 170;

export function SymbolPreview({ drawing }: { drawing: SymbolDrawing }) {
  const b = drawingBounds(drawing);
  const w = Math.max(b.w + 2 * PAD, MIN_UNITS);
  const h = Math.max(b.h + 2 * PAD, MIN_UNITS * 0.7);
  const viewBox = `${b.x + b.w / 2 - w / 2} ${b.y + b.h / 2 - h / 2} ${w} ${h}`;
  return (
    <svg className="symbol-preview" viewBox={viewBox} aria-hidden data-symbol-state={drawing.state}>
      <SymbolGraphic drawing={drawing} />
    </svg>
  );
}
