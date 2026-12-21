// The symbol library (plan 4, stages 4.3 to 4.5): find a symbol in the tree or by searching, fill in its
// fields (SymbolForm) with a live preview, then place it with "Place on sketch" (click, several in a row)
// or by dragging its tile onto a sketch. Picking another symbol keeps the fields that still apply, except the
// name (T); picking a favourite (stage 4.6) replaces them all.
import { useCallback, useState, type DragEvent } from 'react';
import type { NewSymbol } from '../canvas/objectOps';
import { MAX_SYMBOL_MM, MIN_SYMBOL_MM } from '../canvas/selection';
import { SYMBOL_DRAG_TYPE } from '../canvas/SymbolPlacer';
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import type { CodeList } from '../symbols/codelist';
import type { SymbolEngine } from '../symbols/engine';
import { entryKey, type Abbreviation, type LibraryEntry } from '../symbols/search';
import { plainSidc, sidcToString } from '../symbols/sidc';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import {
  allowedValues,
  changeConfig,
  fitToEntity,
  type SymbolConfig,
  type SymbolIssue,
  withoutName,
} from '../symbols/validate';
import { Favorites, SaveFavorite, symbolFavorites } from './Favorites';
import { LibraryBrowser, type LibraryView } from './LibraryBrowser';
import { DroppedNote, SymbolForm, type ConfigChange } from './SymbolForm';
import { SymbolInfo } from './SymbolInfo';
import { SymbolPreview } from './SymbolPreview';

/** What a project opens with: a friendly infantry unit, 10 mm, and the land units listed. */
export const DEFAULT_SYMBOL: NewSymbol = {
  config: { sidc: plainSidc('10', '121100'), modifiers: {} },
  sizeMm: 10,
};
export const INITIAL_LIBRARY_VIEW: LibraryView = { query: '', open: ['10'], favoritesOpen: true };

interface Props {
  symbol: NewSymbol;
  onSymbol: (symbol: NewSymbol) => void;
  /** The search text and the open categories. */
  view: LibraryView;
  onView: (view: LibraryView) => void;
  /** The 'symbol' tool is on. */
  placing: boolean;
  onPlacing: (on: boolean) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

// The symbol itself is shown on the sketch while dragging, so the browser's own picture is left out.
const noImage = new Image();
noImage.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export function SymbolPicker(props: Props) {
  const symbols = useSymbolEngine();
  if (symbols.status === 'loading') return <p className="panel-note">{t('library.loading')}</p>;
  if (symbols.status === 'failed') {
    return <p className="panel-note panel-note--warn">{t('symbol.placeholder.loadFailed')}</p>;
  }
  return (
    <Picker {...props} list={symbols.list} engine={symbols.engine} abbreviations={symbols.abbreviations} />
  );
}

function Picker({
  symbol,
  onSymbol,
  view,
  onView,
  placing,
  onPlacing,
  onDragStart,
  onDragEnd,
  list,
  engine,
  abbreviations,
}: Props & { list: CodeList; engine: SymbolEngine; abbreviations: readonly Abbreviation[] }) {
  const { sidc } = symbol.config;
  const entity = list.entity(sidc.symbolSet, sidc.entity);
  const drawing = engine.drawing(symbol.config);
  const pickedKey = entryKey(sidc.symbolSet, sidc.entity);
  const [moreOpen, setMoreOpen] = useState(false);
  const [typing, setTyping] = useState<{ change: ConfigChange } | null>(null);
  // What the last change left out, until the symbol changes again.
  const [lost, setLost] = useState<{ from: SymbolConfig; issues: SymbolIssue[] } | null>(null);
  const setConfig = ({ config, dropped }: { config: SymbolConfig; dropped: SymbolIssue[] }) => {
    setLost({ from: config, issues: dropped });
    onSymbol({ ...symbol, config });
  };
  const cleared = { ...plainSidc(sidc.symbolSet, sidc.entity), standardIdentity: sidc.standardIdentity };
  const isClear =
    sidcToString(cleared) === sidcToString(sidc) &&
    Object.keys(symbol.config.modifiers).length === 0 &&
    !symbol.config.rotation;
  // Fields with a text that was not applied start afresh when the whole symbol is replaced.
  const [formNo, setFormNo] = useState(0);
  const replace = (next: NewSymbol) => {
    onSymbol(next);
    setFormNo((n) => n + 1);
  };
  const { standardIdentity } = sidc;
  const picture = useCallback(
    ({ set, entity: { code } }: LibraryEntry) => (
      <SymbolPreview
        drawing={engine.drawing({ sidc: { ...plainSidc(set, code), standardIdentity }, modifiers: {} })}
      />
    ),
    [engine, standardIdentity],
  );
  const pick = ({ key, set, entity: { code } }: LibraryEntry) => {
    if (key === pickedKey) return;
    setConfig(fitToEntity(list, withoutName(symbol.config, ['T']), set, code));
  };
  /** `pickIt` makes the dragged tile the picked symbol, which is the one that is dropped. */
  const startDrag = (e: DragEvent, key: string, pickIt?: () => void) => {
    e.dataTransfer.setData(SYMBOL_DRAG_TYPE, key);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(noImage, 0, 0);
    // Not at once: a page that changes during dragstart makes the browser cancel the drag.
    if (pickIt) setTimeout(pickIt, 0);
    onDragStart();
  };
  return (
    <div className="props">
      <label className="props__field">
        <span>{t('library.identity')}</span>
        <select
          className="input"
          aria-label={t('library.identity')}
          value={sidc.standardIdentity}
          onChange={(e) =>
            onSymbol({
              ...symbol,
              config: { ...symbol.config, sidc: { ...sidc, standardIdentity: e.target.value } },
            })
          }
        >
          {allowedValues(list, 'standardIdentity', sidc.symbolSet).map((v) => (
            <option key={v.code} value={v.code}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <Favorites
        kind={symbolFavorites}
        list={list}
        picture={(s) => <SymbolPreview drawing={engine.drawing(s.config)} />}
        item={symbol}
        onPick={replace}
        onPlace={() => onPlacing(true)}
        onDragStart={(e, favorite) => startDrag(e, 'favorite', () => replace(favorite))}
        onDragEnd={onDragEnd}
        open={view.favoritesOpen}
        onOpen={(favoritesOpen) => onView({ ...view, favoritesOpen })}
      />
      <LibraryBrowser
        kind="symbols"
        list={list}
        abbreviations={abbreviations}
        picture={picture}
        info={(e) => (
          <SymbolInfo
            list={list}
            set={e.set}
            entity={e.entity}
            drawing={engine.drawing({ sidc: plainSidc(e.set, e.entity.code), modifiers: {} })}
          />
        )}
        pickedKey={pickedKey}
        view={view}
        onView={onView}
        onPick={pick}
        onPlace={() => onPlacing(true)}
        onDragStart={(e, entry) => startDrag(e, entry.key, () => pick(entry))}
        onDragEnd={onDragEnd}
      />
      <p className="panel-line" data-testid="picked-name">
        <strong>{entity?.name ?? t('symbol.placeholder.noName')}</strong>
      </p>
      <div
        className="symbol-tile"
        draggable
        title={t('library.dragHint')}
        data-testid="symbol-tile"
        onDragStart={(e) => startDrag(e, pickedKey)}
        onDragEnd={onDragEnd}
      >
        <SymbolPreview drawing={typing ? engine.drawing(typing.change(symbol.config)) : drawing} />
      </div>
      {drawing.state === 'placeholder' ? (
        <p className="panel-note panel-note--warn">{t(drawing.reason)}</p>
      ) : (
        !entity?.render.checked && <p className="panel-note">{t('library.unchecked')}</p>
      )}
      <button
        type="button"
        className={`btn ${placing ? 'tool-bar__tool--active' : ''}`}
        aria-pressed={placing}
        onClick={() => onPlacing(!placing)}
      >
        {t('library.place')}
      </button>
      <p className="panel-note">{t('library.hint')}</p>
      <SaveFavorite
        kind={symbolFavorites}
        list={list}
        item={symbol}
        onSaved={() => onView({ ...view, favoritesOpen: true })}
      />
      {lost?.from === symbol.config && <DroppedNote dropped={lost.issues} />}
      {entity && (
        <details className="symbol-about" data-testid="symbol-about">
          <summary>{t('library.about')}</summary>
          <SymbolInfo list={list} set={sidc.symbolSet} entity={entity} drawing={drawing} />
        </details>
      )}
      <NumberInput
        name={t('library.size')}
        value={symbol.sizeMm}
        min={MIN_SYMBOL_MM}
        max={MAX_SYMBOL_MM}
        onCommit={(sizeMm) => onSymbol({ ...symbol, sizeMm })}
      />
      <SymbolForm
        key={`${pickedKey}:${formNo}`}
        list={list}
        configs={[symbol.config]}
        undrawn={engine.undrawn(symbol.config)}
        placed={false}
        onChange={(f) => setConfig(changeConfig(list, symbol.config, f(symbol.config)))}
        onType={(f) => setTyping(f ? { change: f } : null)}
        moreOpen={moreOpen}
        onMoreOpen={setMoreOpen}
      />
      <button
        type="button"
        className="btn btn--small"
        disabled={isClear}
        onClick={() => replace({ ...symbol, config: { sidc: cleared, modifiers: {} } })}
      >
        {t('builder.clear')}
      </button>
    </div>
  );
}
