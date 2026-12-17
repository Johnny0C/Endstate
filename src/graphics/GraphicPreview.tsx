// A line or area on its own, outside a sketch: drawn through the example points of its kind, fitted in its
// tile. Its library is loaded when the first one comes into view.
import { BOX, Placeholder, SvgParts } from '../canvas/SymbolShape';
import { t } from '../i18n/t';
import type { GraphicToDraw } from '../symbols/graphicEngine';
import { samplePoints } from '../symbols/graphicSamples';
import { useGraphicEngine } from '../symbols/useGraphicEngine';

const PAD = 6;
/** The texts are larger than on a sketch, or they could not be read in a tile. */
const PREVIEW_LABEL_MM = 7;

export function GraphicPreview({ graphic }: { graphic: Omit<GraphicToDraw, 'points' | 'labelMm'> }) {
  const state = useGraphicEngine();
  if (state.status !== 'ready') return null;
  const drawing = state.engine.drawing({
    ...graphic,
    points: samplePoints(graphic.sidc.entity),
    labelMm: PREVIEW_LABEL_MM,
  });
  const missing = drawing.state === 'placeholder';
  const b = missing ? { x: -BOX.w / 2, y: -BOX.h / 2, w: BOX.w, h: BOX.h } : drawing.bounds;
  return (
    <svg
      className="symbol-preview"
      viewBox={`${b.x - PAD} ${b.y - PAD} ${b.w + 2 * PAD} ${b.h + 2 * PAD}`}
      aria-hidden
      data-graphic-state={drawing.state}
    >
      {missing ? (
        <Placeholder
          code={drawing.code}
          name={drawing.name ?? t('symbol.placeholder.noName')}
          note={t('symbol.placeholder.label')}
        />
      ) : (
        <SvgParts parts={drawing.parts} />
      )}
    </svg>
  );
}
