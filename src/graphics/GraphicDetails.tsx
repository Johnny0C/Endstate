// What the Symbol details panel shows for selected lines and areas (plan 5, stages 5.3 and 5.4): name, code and
// number of points, all the fields of the template in the same form as a new one, the text height, how to
// edit the points, and "Reverse direction". Several are changed together; each change is one undo step.
import { useState, type ReactNode } from 'react';
import { canReverse, reversed } from '../canvas/graphicEdit';
import { replaceObjects } from '../canvas/objectOps';
import { isGraphicObject, isSymbol, selectableObjects, type GraphicObject } from '../canvas/selection';
import { t } from '../i18n/t';
import { common } from '../library/shared';
import { DroppedNote, SymbolForm } from '../library/SymbolForm';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { canBeSmooth, canBeTactical, canTextTop } from '../symbols/graphics';
import { DEFAULT_LABEL_MM } from '../symbols/graphicUnits';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { changeConfig, validateGraphic, type SymbolConfig, type SymbolIssue } from '../symbols/validate';
import { SaveFavorite } from '../library/Favorites';
import { graphicFavorites } from './favorites';
import { LabelSize, SmoothSwitch, TacticalSwitch, TextTopSwitch } from './GraphicFields';
import { graphicName, graphicTextName } from './names';

const graphicsOf = (s: Sketch, ids: ReadonlySet<string>): GraphicObject[] =>
  selectableObjects(s)
    .filter((o) => ids.has(o.id))
    .filter(isGraphicObject);

/** `children` (the details of symbols) is shown when no line or area, or also a symbol, is selected. */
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
  // Stays open when another one is selected.
  const [moreOpen, setMoreOpen] = useState(false);
  if (!sketch || selectedIds.length === 0) return children;
  const ids = new Set(selectedIds);
  const graphics = graphicsOf(sketch, ids);
  if (graphics.length === 0 || selectableObjects(sketch).some((o) => ids.has(o.id) && isSymbol(o))) {
    return children;
  }
  return (
    <Details
      // A new selection starts with fresh fields.
      key={graphics.map((o) => o.id).join()}
      graphics={graphics}
      change={(f) => {
        const now = store.getState().sketches.find((s) => s.id === sketch.id);
        if (now) store.commit(replaceObjects(sketch.id, graphicsOf(now, ids).map(f)));
      }}
      moreOpen={moreOpen}
      onMoreOpen={setMoreOpen}
    />
  );
}

const labelOf = (name: string) => t('graphics.ofSelected', { name });

function Details({
  graphics,
  change,
  moreOpen,
  onMoreOpen,
}: {
  graphics: readonly GraphicObject[];
  change: (f: (o: GraphicObject) => GraphicObject) => void;
  moreOpen: boolean;
  onMoreOpen: (open: boolean) => void;
}) {
  const symbols = useSymbolEngine();
  // What the last change left out, until the graphic changes again (also by an undo).
  const [lost, setLost] = useState<{ from: GraphicObject; issues: SymbolIssue[] } | null>(null);
  if (symbols.status === 'loading') return <p className="panel-note">{t('library.loading')}</p>;
  if (symbols.status === 'failed') {
    return <p className="panel-note panel-note--warn">{t('symbol.placeholder.loadFailed')}</p>;
  }
  const { list } = symbols;
  const first = graphics[0] as GraphicObject;
  const only = graphics.length === 1 ? first : undefined;

  const changeConfigs = (f: (c: SymbolConfig) => SymbolConfig) => {
    const issues: SymbolIssue[] = [];
    const next: GraphicObject[] = [];
    change((o) => {
      const before: SymbolConfig = { sidc: o.sidc, modifiers: o.modifiers };
      const { config, dropped } = changeConfig(list, before, f(before));
      issues.push(...dropped);
      const changed = { ...o, sidc: config.sidc, modifiers: { ...config.modifiers } };
      next.push(changed);
      return changed;
    });
    setLost(next[0] ? { from: next[0], issues } : null);
  };
  return (
    <div className="props" data-testid="graphic-details">
      <p className="panel-line" data-testid="graphic-name">
        <strong>
          {only ? graphicName(list, only.sidc.entity) : t('graphics.many', { n: graphics.length })}
        </strong>
      </p>
      {only && (
        <>
          <p className="panel-line">
            {t('details.code', { set: only.sidc.symbolSet, code: only.sidc.entity })}
          </p>
          <p className="panel-line" data-testid="graphic-points">
            {t('graphics.points', { n: only.points.length })}
          </p>
          {validateGraphic(list, only).map((i) => (
            <p key={i.field} className="panel-line panel-line--warning">
              {t(i.message, i.params)}
            </p>
          ))}
        </>
      )}
      {lost?.from === first && <DroppedNote dropped={lost.issues} />}
      <SymbolForm
        list={list}
        configs={graphics}
        undrawn={[]}
        placed
        labelOf={labelOf}
        textName={graphicTextName}
        onChange={changeConfigs}
        moreOpen={moreOpen}
        onMoreOpen={onMoreOpen}
      />
      {only && canBeTactical(only.sidc.entity) && (
        <TacticalSwitch
          checked={only.tactical ?? false}
          onChange={(on) =>
            change((o) => {
              const next = { ...o };
              if (on) next.tactical = true;
              else delete next.tactical;
              return next;
            })
          }
        />
      )}
      {graphics.every((o) => canBeSmooth(o.sidc.entity)) && (
        <SmoothSwitch
          label={labelOf(t('graphics.smooth'))}
          checked={common(graphics, (o) => o.smooth ?? false)}
          onChange={(on) =>
            change((o) => {
              const next = { ...o };
              if (on) next.smooth = true;
              else delete next.smooth;
              return next;
            })
          }
        />
      )}
      {graphics.every((o) => canTextTop(o.sidc.entity)) && (
        <TextTopSwitch
          label={labelOf(t('graphics.textTop'))}
          checked={common(graphics, (o) => o.textTop ?? false)}
          onChange={(on) =>
            change((o) => {
              const next = { ...o };
              if (on) next.textTop = true;
              else delete next.textTop;
              return next;
            })
          }
        />
      )}
      <LabelSize
        label={labelOf(t('graphics.labelSize'))}
        value={common(graphics, (o) => o.labelMm ?? DEFAULT_LABEL_MM)}
        onChange={(mm) =>
          change((o) => {
            const next = { ...o };
            if (mm === undefined) delete next.labelMm;
            else next.labelMm = mm;
            return next;
          })
        }
      />
      {only && <p className="panel-note">{t('graphics.editHint')}</p>}
      {only && <SaveFavorite kind={graphicFavorites} list={list} item={only} />}
      {only && canReverse(only) && (
        <button
          type="button"
          className="btn"
          title={t('graphics.reverseHint')}
          onClick={() => change(reversed)}
        >
          {t('graphics.reverse')}
        </button>
      )}
    </div>
  );
}
