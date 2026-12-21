// The Symbol details panel (plan 4, stages 4.3 and 4.5): name, code, size and all the fields of the
// selected symbols, in the same form as a new symbol (SymbolForm). Several symbols are changed together.
// Each change is one undo step.
import { useState } from 'react';
import { arrowUnder, attachTo } from '../canvas/attach';
import { replaceObjects, type NewSymbol } from '../canvas/objectOps';
import {
  isSymbol,
  MAX_SYMBOL_MM,
  MIN_SYMBOL_MM,
  selectableObjects,
  type SymbolObject,
} from '../canvas/selection';
import { NumberInput } from '../drawing/StyleFields';
import { graphicName } from '../graphics/names';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import type { CodeList } from '../symbols/codelist';
import type { SymbolEngine } from '../symbols/engine';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { changeConfig, fitToEntity, type SymbolConfig, type SymbolIssue } from '../symbols/validate';
import { common } from './shared';
import { SaveFavorite, symbolFavorites } from './Favorites';
import { DroppedNote, SymbolForm, type ConfigChange } from './SymbolForm';
import { SymbolPreview } from './SymbolPreview';

interface Props {
  store: ProjectStore;
  sketch: Sketch | undefined;
  selectedIds: readonly string[];
  /** The symbol picked in the library: the selected ones can be changed to it. */
  picked?: NewSymbol | undefined;
}

const symbolsOf = (s: Sketch, ids: ReadonlySet<string>): SymbolObject[] =>
  selectableObjects(s)
    .filter((o) => ids.has(o.id))
    .filter(isSymbol);

export function SymbolDetails({ store, sketch, selectedIds, picked }: Props) {
  const ids = new Set(selectedIds);
  const symbols = sketch && ids.size ? symbolsOf(sketch, ids) : [];
  const state = useSymbolEngine(symbols.length > 0);
  // Stays open when another symbol is selected.
  const [moreOpen, setMoreOpen] = useState(false);
  if (!sketch || symbols.length === 0) return <p className="panel-note">{t('details.none')}</p>;
  if (state.status === 'loading') return <p className="panel-note">{t('library.loading')}</p>;
  if (state.status === 'failed') {
    return <p className="panel-note panel-note--warn">{t('symbol.placeholder.loadFailed')}</p>;
  }
  return (
    <Details
      // A new selection starts with fresh fields.
      key={symbols.map((o) => o.id).join()}
      sketch={sketch}
      symbols={symbols}
      change={(f) => {
        const now = store.getState().sketches.find((s) => s.id === sketch.id);
        if (now) store.commit(replaceObjects(sketch.id, symbolsOf(now, ids).map(f)));
      }}
      list={state.list}
      engine={state.engine}
      picked={picked}
      moreOpen={moreOpen}
      onMoreOpen={setMoreOpen}
    />
  );
}

function Details({
  sketch,
  symbols,
  change,
  list,
  engine,
  picked,
  moreOpen,
  onMoreOpen,
}: {
  sketch: Sketch;
  symbols: readonly SymbolObject[];
  change: (f: (o: SymbolObject) => SymbolObject) => void;
  list: CodeList;
  engine: SymbolEngine;
  picked: NewSymbol | undefined;
  moreOpen: boolean;
  onMoreOpen: (open: boolean) => void;
}) {
  const first = symbols[0] as SymbolObject;
  const only = symbols.length === 1 ? first : undefined;
  // What the last change left out, until the symbol changes again (also by an undo).
  const [lost, setLost] = useState<{ from: SymbolObject; issues: SymbolIssue[] } | null>(null);
  const [typing, setTyping] = useState<{ change: ConfigChange } | null>(null);

  const changeConfigs = (f: (o: SymbolObject) => { config: SymbolConfig; dropped: SymbolIssue[] }) => {
    const issues: SymbolIssue[] = [];
    const next: SymbolObject[] = [];
    change((o) => {
      const { config, dropped } = f(o);
      issues.push(...dropped);
      const changed = withConfig(o, config);
      next.push(changed);
      return changed;
    });
    setLost(next[0] ? { from: next[0], issues } : null);
  };

  const entity = only && list.entity(only.sidc.symbolSet, only.sidc.entity);
  const base = picked?.config.sidc;
  const baseEntity = base && list.entity(base.symbolSet, base.entity);
  const sameBase =
    !base || symbols.every((o) => o.sidc.symbolSet === base.symbolSet && o.sidc.entity === base.entity);
  return (
    <div className="props">
      <p className="panel-line" data-testid="symbol-name">
        <strong>
          {only ? (entity?.name ?? t('symbol.placeholder.noName')) : t('details.many', { n: symbols.length })}
        </strong>
      </p>
      {only && (
        <>
          <p className="panel-line">
            {t('details.code', { set: only.sidc.symbolSet, code: only.sidc.entity })}
          </p>
          <div className="symbol-tile symbol-tile--still" data-testid="details-preview">
            <SymbolPreview drawing={engine.drawing(typing ? typing.change(only) : only)} />
          </div>
          {engine.drawing(only).issues.map((i) => (
            <p key={i.field} className="panel-line panel-line--warning">
              {t(i.message, i.params)}
            </p>
          ))}
        </>
      )}
      {lost?.from === first && <DroppedNote dropped={lost.issues} />}
      {only && <Attachment sketch={sketch} symbol={only} list={list} change={change} />}
      <NumberInput
        name={t('library.size')}
        label={t('details.size')}
        value={common(symbols, (o) => o.sizeMm)}
        min={MIN_SYMBOL_MM}
        max={MAX_SYMBOL_MM}
        onCommit={(sizeMm) => change((o) => ({ ...o, sizeMm }))}
      />
      <SymbolForm
        list={list}
        configs={symbols}
        undrawn={undrawnOf(engine, symbols)}
        placed
        onChange={(f) => changeConfigs((o) => changeConfig(list, o, f(o)))}
        onType={only && ((f) => setTyping(f ? { change: f } : null))}
        moreOpen={moreOpen}
        onMoreOpen={onMoreOpen}
      />
      {only && (
        <SaveFavorite
          kind={symbolFavorites}
          list={list}
          item={{
            config: { sidc: only.sidc, modifiers: only.modifiers, rotation: only.rotation },
            sizeMm: only.sizeMm,
          }}
        />
      )}
      {base && baseEntity && !sameBase && (
        <button
          type="button"
          className="btn"
          title={t('details.changeHint')}
          onClick={() => changeConfigs((o) => fitToEntity(list, o, base.symbolSet, base.entity))}
        >
          {t('details.change', { name: baseEntity.name })}
        </button>
      )}
    </div>
  );
}

/** Attached to an attack arrow, or standing in one (stage 9.6). */
function Attachment({
  sketch,
  symbol,
  list,
  change,
}: {
  sketch: Sketch;
  symbol: SymbolObject;
  list: CodeList;
  change: (f: (o: SymbolObject) => SymbolObject) => void;
}) {
  const { attach } = symbol;
  const arrow = attach ? sketch.objects.find((o) => o.id === attach.to) : arrowUnder(sketch, symbol);
  if (arrow?.kind !== 'tacticalGraphic') return null;
  const name = graphicName(list, arrow.sidc.entity);
  return (
    <>
      {attach && (
        <p className="panel-line" data-testid="attached">
          {t('attach.attached', { name })}
        </p>
      )}
      <button
        type="button"
        className="btn"
        title={attach ? undefined : t('attach.hint', { name })}
        onClick={() =>
          change((o) => {
            const { attach: _old, ...free } = o;
            return attach ? free : { ...o, attach: attachTo(arrow, o) };
          })
        }
      >
        {t(attach ? 'attach.detach' : 'attach.attach')}
      </button>
    </>
  );
}

/** Finding these takes a few drawings per symbol, so not for a large selection. */
const MAX_UNDRAWN = 20;
const undrawnOf = (engine: SymbolEngine, symbols: readonly SymbolObject[]) =>
  symbols.length > MAX_UNDRAWN ? [] : symbols.flatMap((o) => engine.undrawn(o));

/** The object with another configuration. Upright is stored by leaving the rotation out. */
function withConfig(o: SymbolObject, { sidc, modifiers, rotation }: SymbolConfig): SymbolObject {
  const next: SymbolObject = { ...o, sidc, modifiers: { ...modifiers } };
  delete next.rotation;
  return rotation ? { ...next, rotation } : next;
}
