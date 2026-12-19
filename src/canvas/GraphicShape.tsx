// A stored line or area of the standard as SVG in the sketch's mm (plan 5, stage 5.2). Its points are
// where the user put them; its texts and marks have the size of `labelMm`. What cannot be drawn gets the
// same grey placeholder as a symbol (decision 12), and what the standard does not allow the same mark.
import { memo, useContext } from 'react';
import { t } from '../i18n/t';
import type { SketchObject } from '../model/schema';
import { mmPerUnit } from '../symbols/graphicUnits';
import { useGraphicEngine } from '../symbols/useGraphicEngine';
import { UNITS_PER_L } from '../symbols/engine';
import { ExportMode } from './exportMode';
import { BOX, InvalidMark, Placeholder, SvgParts } from './SymbolShape';

export type GraphicObject = Extract<SketchObject, { kind: 'tacticalGraphic' }>;

/** The placeholder and the mark have the size they have on a symbol of 10 mm. */
const MARK_SCALE = 10 / UNITS_PER_L;

export const GraphicShape = memo(function GraphicShape({ o }: { o: GraphicObject }) {
  const graphics = useGraphicEngine();
  const exporting = useContext(ExportMode);
  const origin = o.points[0] ?? { x: 0, y: 0 };
  const common = {
    'data-object-id': o.id,
    'data-shape': 'graphic',
    transform: `translate(${origin.x} ${origin.y})`,
  };
  if (graphics.status === 'loading') return <g {...common} data-graphic-state="loading" />;
  if (graphics.status === 'failed') {
    return (
      <g {...common} data-graphic-state="failed">
        <g transform={`scale(${MARK_SCALE})`}>
          <Placeholder
            code={`${o.sidc.symbolSet} ${o.sidc.entity}`}
            name={t('symbol.placeholder.loadFailed')}
            note={t('symbol.placeholder.label')}
          />
        </g>
      </g>
    );
  }
  const drawing = graphics.engine.drawing(o);
  const k = mmPerUnit(o);
  let { x, y, w, h } = drawing.bounds;
  [x, y, w, h] = [x * k, y * k, w * k, h * k];
  const placeholder = drawing.state === 'placeholder';
  if (placeholder) {
    // In the middle of where its points are.
    [w, h, x, y] = [
      BOX.w * MARK_SCALE,
      BOX.h * MARK_SCALE,
      x + w / 2 - (BOX.w * MARK_SCALE) / 2,
      y + h / 2 - (BOX.h * MARK_SCALE) / 2,
    ];
  }
  const s = MARK_SCALE;
  return (
    <g {...common} data-graphic-state={drawing.state}>
      {placeholder ? (
        <g transform={`translate(${x + w / 2} ${y + h / 2}) scale(${s})`}>
          <Placeholder
            code={drawing.code}
            name={drawing.name ?? t('symbol.placeholder.noName')}
            note={t('symbol.placeholder.label')}
          />
        </g>
      ) : (
        <g transform={`scale(${k})`}>
          <SvgParts parts={drawing.parts} />
        </g>
      )}
      {drawing.issues.length > 0 && !exporting && (
        <g transform={`scale(${s})`}>
          <InvalidMark bounds={{ x: x / s, y: y / s, w: w / s, h: h / s }} issues={drawing.issues} />
        </g>
      )}
    </g>
  );
});
