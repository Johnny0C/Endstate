// Placing symbols on a sketch (plan 4, stage 4.3): a transparent SVG over the sketch's page while the
// 'symbol' tool is picked in the symbol library.
// - The symbol follows the pointer as a preview. A click places one, with its true point (the foot of
//   the staff for a headquarters) at the pointer, on the active layer, as one undo step. The tool stays
//   on, so several can be placed; Esc goes back to Select (Workspace).
// - A symbol dragged from the library is dropped in the same way, and is then selected.
// - Placed in an attack arrow on the same layer, it is attached to it (attach.ts).
// - A hidden or locked active layer refuses both; the Tools panel says why.
import { useRef, useState, type DragEvent, type PointerEvent } from 'react';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { arrowUnder, attachTo } from './attach';
import { screenToSketch, type Point } from './geometry';
import { addObject, drawTarget, symbolObject, type NewSymbol } from './objectOps';
import { SymbolShape } from './SymbolShape';

/** The drag-and-drop type of a symbol from the library. Which symbol it is, is in the workspace. */
export const SYMBOL_DRAG_TYPE = 'application/x-endstate-symbol';

/** A second press this soon and this near is the second half of a double-click, not another symbol. */
const DOUBLE_MS = 400;
const DOUBLE_PX = 4;

interface Props {
  sketch: Sketch;
  store: ProjectStore;
  symbol: NewSymbol;
  activeLayerId: string | undefined;
  onDropped: (objectId: string) => void;
}

export function SymbolPlacer({ sketch, store, symbol, activeLayerId, onDropped }: Props) {
  const [at, setAt] = useState<Point | null>(null);
  const lastPress = useRef<{ x: number; y: number; time: number } | null>(null);
  const target = drawTarget(sketch, activeLayerId);
  const refused = 'refused' in target;

  const locate = (e: { clientX: number; clientY: number; currentTarget: SVGSVGElement }): Point =>
    screenToSketch(e, e.currentTarget.getBoundingClientRect(), sketch).p;

  const place = (p: Point): string | undefined => {
    if ('refused' in target) return undefined;
    const free = symbolObject(symbol, p, target.layerId);
    const arrow = arrowUnder(sketch, free);
    const object = arrow ? { ...free, attach: attachTo(arrow, free) } : free;
    return store.commit(addObject(sketch.id, object)) ? object.id : undefined;
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const last = lastPress.current;
    lastPress.current = { x: e.clientX, y: e.clientY, time: e.timeStamp };
    if (
      last &&
      e.timeStamp - last.time < DOUBLE_MS &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_PX
    ) {
      return;
    }
    place(locate(e));
  };

  const onDragOver = (e: DragEvent<SVGSVGElement>) => {
    // Not claimed: the browser then shows that it cannot be dropped here.
    if (refused || !e.dataTransfer.types.includes(SYMBOL_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setAt(locate(e));
  };
  const onDrop = (e: DragEvent<SVGSVGElement>) => {
    if (!e.dataTransfer.types.includes(SYMBOL_DRAG_TYPE)) return;
    e.preventDefault();
    setAt(null);
    const id = place(locate(e));
    if (id !== undefined) onDropped(id);
  };

  return (
    <svg
      className={`sketch-page__editor sketch-page__editor--${refused ? 'refused' : 'drawing'}`}
      viewBox={`0 0 ${sketch.widthMm} ${sketch.heightMm}`}
      preserveAspectRatio="none"
      overflow="hidden"
      data-testid="symbol-placer"
      onPointerDown={onPointerDown}
      onPointerMove={(e) => setAt(locate(e))}
      onPointerLeave={() => setAt(null)}
      onDragOver={onDragOver}
      onDragLeave={() => setAt(null)}
      onDrop={onDrop}
    >
      {at && !refused && (
        <g opacity={0.6} pointerEvents="none" data-testid="symbol-ghost">
          <SymbolShape o={symbolObject(symbol, at, undefined, 'preview')} />
        </g>
      )}
    </svg>
  );
}
