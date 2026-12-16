// What the Symbol details panel shows for one selected line or area (plan 5, stage 5.3): its name, code
// and number of points, how to edit them, and "Reverse direction". The form for its fields is stage 5.4.
import { useState, type ReactNode } from 'react';
import { canReverse, reversed } from '../canvas/graphicEdit';
import { replaceObjects } from '../canvas/objectOps';
import { isGraphicObject, selectableObjects, type GraphicObject } from '../canvas/selection';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import type { CodeList } from '../symbols/codelist';
import { canBeTactical } from '../symbols/graphics';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { allowedTextFields, maxLength, textProblem, validateGraphic } from '../symbols/validate';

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
  // Keyed: a message about one name does not stay when another graphic is picked.
  return <Details key={only.id} store={store} sketchId={sketch.id} graphic={only} />;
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
      <NameField list={symbols.list} store={store} sketchId={sketchId} graphic={graphic} />
      {canBeTactical(sidc.entity) && (
        <>
          <label className="props__check">
            <input
              type="checkbox"
              checked={graphic.tactical ?? false}
              onChange={(e) => {
                const next = { ...graphic, tactical: e.target.checked };
                if (!e.target.checked) delete (next as { tactical?: boolean }).tactical;
                store.commit(replaceObjects(sketchId, [next]));
              }}
            />
            <span>{t('graphics.tactical')}</span>
          </label>
          <p className="panel-note">{t('graphics.tacticalNote')}</p>
        </>
      )}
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

/** The name of a line or area: field T of its template, where it has one. An empty name is not stored. */
function NameField({
  list,
  store,
  sketchId,
  graphic,
}: {
  list: CodeList;
  store: ProjectStore;
  sketchId: string;
  graphic: GraphicObject;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const field = allowedTextFields(list, graphic.sidc).find((f) => f.id === 'T');
  if (!field) return null;
  return (
    <label className="props__field">
      <span>{t('graphics.name')}</span>
      <CommitField
        className="input"
        label={t('graphics.name')}
        value={graphic.modifiers.T ?? ''}
        placeholder={t('builder.upTo', { n: maxLength(field) })}
        onCommit={(typed) => {
          const text = typed.trim();
          const issue = text ? textProblem(field, text) : undefined;
          setProblem(issue ? t(issue.message, issue.params) : null);
          if (issue || text === (graphic.modifiers.T ?? '')) return;
          const modifiers = { ...graphic.modifiers };
          if (text) modifiers.T = text;
          else delete modifiers.T;
          store.commit(replaceObjects(sketchId, [{ ...graphic, modifiers }]));
        }}
      />
      {problem && (
        <span className="field__error" role="alert">
          {t('builder.notApplied', { problem })}
        </span>
      )}
    </label>
  );
}
