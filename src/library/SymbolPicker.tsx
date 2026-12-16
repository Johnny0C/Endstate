// The symbol library (plan 4, stages 4.3 and 4.4): find a symbol in the tree or by searching, set its
// identity and size, then place it with "Place on sketch" (click, several in a row) or by dragging its
// tile onto a sketch.
import type { DragEvent } from 'react';
import type { NewSymbol } from '../canvas/objectOps';
import { MAX_SYMBOL_MM, MIN_SYMBOL_MM } from '../canvas/selection';
import { SYMBOL_DRAG_TYPE } from '../canvas/SymbolPlacer';
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import type { CodeList } from '../symbols/codelist';
import type { SymbolEngine } from '../symbols/engine';
import { entryKey, type Abbreviation, type LibraryEntry } from '../symbols/search';
import { plainSidc } from '../symbols/sidc';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { allowedValues } from '../symbols/validate';
import { LibraryBrowser, type LibraryView } from './LibraryBrowser';
import { SymbolInfo } from './SymbolInfo';
import { SymbolPreview } from './SymbolPreview';

/** What a project opens with: a friendly infantry unit, 10 mm, and the land units listed. */
export const DEFAULT_SYMBOL: NewSymbol = {
  config: { sidc: plainSidc('10', '121100'), modifiers: {} },
  sizeMm: 10,
};
export const INITIAL_LIBRARY_VIEW: LibraryView = { query: '', open: ['10'] };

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
  const pick = ({ key, set, entity: { code } }: LibraryEntry) => {
    if (key === pickedKey) return;
    const next = { ...plainSidc(set, code), standardIdentity: sidc.standardIdentity };
    onSymbol({ ...symbol, config: { sidc: next, modifiers: {} } });
  };
  const startDrag = (e: DragEvent, entry?: LibraryEntry) => {
    e.dataTransfer.setData(SYMBOL_DRAG_TYPE, entry?.key ?? pickedKey);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(noImage, 0, 0);
    // Not at once: a page that changes during dragstart makes the browser cancel the drag.
    if (entry) setTimeout(() => pick(entry), 0);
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
      <LibraryBrowser
        list={list}
        engine={engine}
        abbreviations={abbreviations}
        identity={sidc.standardIdentity}
        pickedKey={pickedKey}
        view={view}
        onView={onView}
        onPick={pick}
        onPlace={() => onPlacing(true)}
        onDragStart={startDrag}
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
        onDragStart={(e) => startDrag(e)}
        onDragEnd={onDragEnd}
      >
        <SymbolPreview drawing={drawing} />
      </div>
      {drawing.state === 'placeholder' ? (
        <p className="panel-note panel-note--warn">{t(drawing.reason)}</p>
      ) : (
        !entity?.render.checked && <p className="panel-note">{t('library.unchecked')}</p>
      )}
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
      <button
        type="button"
        className={`btn ${placing ? 'tool-bar__tool--active' : ''}`}
        aria-pressed={placing}
        onClick={() => onPlacing(!placing)}
      >
        {t('library.place')}
      </button>
      <p className="panel-note">{t('library.hint')}</p>
    </div>
  );
}
