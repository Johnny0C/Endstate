// The symbol library (plan 4, stage 4.3): pick a symbol, its identity and its size, then place it with
// "Place on sketch" (click, several in a row) or by dragging the tile onto a sketch. A simple list per
// symbol set for now; the category tree, search and preview tiles come in stage 4.4.
import { useMemo, type DragEvent } from 'react';
import type { NewSymbol } from '../canvas/objectOps';
import { MAX_SYMBOL_MM, MIN_SYMBOL_MM } from '../canvas/selection';
import { SYMBOL_DRAG_TYPE } from '../canvas/SymbolPlacer';
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import type { CodeList, Entity, SymbolSetCode } from '../symbols/codelist';
import type { SymbolEngine } from '../symbols/engine';
import { plainSidc } from '../symbols/sidc';
import { useSymbolEngine } from '../symbols/useSymbolEngine';
import { allowedValues, isPlaceable } from '../symbols/validate';
import { SymbolPreview } from './SymbolPreview';

/** What a project opens with: a friendly infantry unit, 10 mm. */
export const DEFAULT_SYMBOL: NewSymbol = {
  config: { sidc: plainSidc('10', '121100'), modifiers: {} },
  sizeMm: 10,
};

interface Props {
  symbol: NewSymbol;
  onSymbol: (symbol: NewSymbol) => void;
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
  return <Picker {...props} list={symbols.list} engine={symbols.engine} />;
}

/** The symbols of a set that can be placed, under the standard's main groups. */
function groupsOf(list: CodeList, set: SymbolSetCode): { name: string; entities: Entity[] }[] {
  const groups = new Map<string, { name: string; entities: Entity[] }>();
  for (const e of list.data.symbolSets.find((s) => s.code === set)?.entities ?? []) {
    if (!isPlaceable(e)) continue;
    const top = `${e.code.slice(0, 2)}0000`;
    const group = groups.get(top) ?? { name: list.entity(set, top)?.name ?? top, entities: [] };
    group.entities.push(e);
    groups.set(top, group);
  }
  return [...groups.values()];
}

function Picker({
  symbol,
  onSymbol,
  placing,
  onPlacing,
  onDragStart,
  onDragEnd,
  list,
  engine,
}: Props & { list: CodeList; engine: SymbolEngine }) {
  const { sidc } = symbol.config;
  const groups = useMemo(() => groupsOf(list, sidc.symbolSet), [list, sidc.symbolSet]);
  const entity = list.entity(sidc.symbolSet, sidc.entity);
  const drawing = engine.drawing(symbol.config);
  const pick = (set: SymbolSetCode, code: string) =>
    onSymbol({
      ...symbol,
      config: { sidc: { ...plainSidc(set, code), standardIdentity: sidc.standardIdentity }, modifiers: {} },
    });
  const pickSet = (set: SymbolSetCode) => {
    // Not "Unspecified" (000000), which is only an empty frame.
    const first = groupsOf(list, set)
      .flatMap((g) => g.entities)
      .find((e) => e.code !== '000000');
    if (first) pick(set, first.code);
  };
  const startDrag = (e: DragEvent) => {
    e.dataTransfer.setData(SYMBOL_DRAG_TYPE, sidc.entity);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setDragImage(noImage, 0, 0);
    onDragStart();
  };
  return (
    <div className="props">
      <label className="props__field">
        <span>{t('library.set')}</span>
        <select
          className="input"
          aria-label={t('library.set')}
          value={sidc.symbolSet}
          onChange={(e) => pickSet(e.target.value as SymbolSetCode)}
        >
          {list.data.symbolSets.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="props__field">
        <span>{t('library.symbol')}</span>
        <select
          className="input"
          aria-label={t('library.symbol')}
          value={sidc.entity}
          onChange={(e) => pick(sidc.symbolSet, e.target.value)}
        >
          {groups.map((g) => (
            <optgroup key={g.entities[0]?.code} label={g.name}>
              {g.entities.map((e) => (
                <option key={e.code} value={e.code}>
                  {t('library.option', { name: e.name, code: e.code })}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="style-row">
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
        <NumberInput
          name={t('library.size')}
          value={symbol.sizeMm}
          min={MIN_SYMBOL_MM}
          max={MAX_SYMBOL_MM}
          onCommit={(sizeMm) => onSymbol({ ...symbol, sizeMm })}
        />
      </div>
      <div
        className="symbol-tile"
        draggable
        title={t('library.dragHint')}
        data-testid="symbol-tile"
        onDragStart={startDrag}
        onDragEnd={onDragEnd}
      >
        <SymbolPreview drawing={drawing} />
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
    </div>
  );
}
