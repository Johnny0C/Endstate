// What the Symbol details panel shows for one selected line or area (plan 5, stage 5.3): its name, code
// and number of points, how to edit them, and "Reverse direction". The form for its fields is stage 5.4.
import type { ReactNode } from 'react';
import { canReverse, reversed } from '../canvas/graphicEdit';
import { replaceObjects } from '../canvas/objectOps';
import { isGraphicObject, selectableObjects, type GraphicObject } from '../canvas/selection';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { validateGraphic } from '../symbols/validate';

/** `children` is shown unless exactly one line or area is selected. */
export function GraphicDetails({
  store,
  sketch,
  selectedIds,
  children,
}: {
  store: ProjectStore;
  sketch: Sketch | undefined;
  selectedIds: readonly string[];
  children: ReactNode;
}) {
  const only =
    sketch && selectedIds.length === 1
      ? selectableObjects(sketch).find((o) => o.id === selectedIds[0])
      : undefined;
  if (!sketch || !only || !isGraphicObject(only)) return children;
  return <Details store={store} sketchId={sketch.id} graphic={only} />;
}

function Details({ store, sketchId, graphic }: { store: ProjectStore; sketchId: string; graphic: GraphicObject }) {
  const symbols = useSymbolEngine();
  if (symbols.status !== 'ready') return <p className="panel-note">{t('library.loading')}</p>;
  const { sidc } = graphic;
  return (
    <div className="props" data-testid="graphic-details">
      <p className="panel-line" data-testid="graphic-name">
        <strong>
          {symbols.list.entity(sidc.symbolSet, sidc.entity)?.name ?? t('symbol.placeholder.noName')}
        </strong>
      </p>
      <p className="panel-line">{t('details.code', { set: sidc.symbolSet, code: sidc.entity })}</p>
      <p className="panel-line" data-testid="graphic-points">
        {t('graphics.points', { n: graphic.points.length })}
      </p>
      {validateGraphic(symbols.list, graphic).map((i) => (
        <p key={i.field} className="panel-line panel-line--warning">
          {t(i.message, i.params)}
        </p>
      ))}
      <p className="panel-note">{t('graphics.editHint')}</p>
      {canReverse(graphic) && (
        <button
          type="button"
          className="btn"
          title={t('graphics.reverseHint')}
          onClick={() => store.commit(replaceObjects(sketchId, [reversed(graphic)]))}
        >
          {t('graphics.reverse')}
        </button>
      )}
    </div>
  );
}
