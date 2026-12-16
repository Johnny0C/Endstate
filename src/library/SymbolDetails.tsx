// The Symbol details panel (plan 4, stage 4.3): name, code, size and, for the few symbols the standard
// lets rotate (decision 31), rotation. The other fields come with the builder in stage 4.5.
import { replaceObjects } from '../canvas/objectOps';
import {
  isSymbol,
  MAX_SYMBOL_MM,
  MIN_SYMBOL_MM,
  selectableObjects,
  type SymbolObject,
} from '../canvas/selection';
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import type { Sketch } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { useSymbolEngine } from '../symbols/useSymbolEngine';

export function SymbolDetails({
  store,
  sketch,
  selectedIds,
}: {
  store: ProjectStore;
  sketch: Sketch | undefined;
  selectedIds: readonly string[];
}) {
  const ids = new Set(selectedIds);
  const pick = (s: Sketch) =>
    selectableObjects(s)
      .filter((o) => ids.has(o.id))
      .filter(isSymbol);
  const symbols = sketch && ids.size ? pick(sketch) : [];
  const state = useSymbolEngine(symbols.length > 0);
  const first = symbols[0];
  if (!sketch || !first) return <p className="panel-note">{t('details.none')}</p>;

  const change = (f: (o: SymbolObject) => SymbolObject) => {
    const now = store.getState().sketches.find((s) => s.id === sketch.id);
    if (now) store.commit(replaceObjects(sketch.id, pick(now).map(f)));
  };
  const size = symbols.every((o) => o.sizeMm === first.sizeMm) ? first.sizeMm : 'mixed';
  const ready = symbols.length === 1 && state.status === 'ready' ? state : undefined;
  const entity = ready?.list.entity(first.sidc.symbolSet, first.sidc.entity);
  const issues = ready?.engine.drawing(first).issues ?? [];
  return (
    // A new selection starts with fresh fields.
    <div className="props" key={symbols.map((o) => o.id).join()}>
      <p className="panel-line" data-testid="symbol-name">
        <strong>
          {symbols.length > 1
            ? t('details.many', { n: symbols.length })
            : (entity?.name ?? (ready ? t('symbol.placeholder.noName') : '…'))}
        </strong>
      </p>
      {symbols.length === 1 && (
        <p className="panel-line">
          {t('details.code', { set: first.sidc.symbolSet, code: first.sidc.entity })}
        </p>
      )}
      {issues.map((i) => (
        <p key={i.field} className="panel-line panel-line--warning">
          {t(i.message, i.params)}
        </p>
      ))}
      <NumberInput
        name={t('library.size')}
        label={t('details.size')}
        value={size}
        min={MIN_SYMBOL_MM}
        max={MAX_SYMBOL_MM}
        onCommit={(sizeMm) => change((o) => ({ ...o, sizeMm }))}
      />
      {entity?.rotation && (
        <Rotation
          value={first.rotation ?? 0}
          step={entity.rotation.stepDegrees}
          onChange={(deg) => change((o) => turned(o, deg))}
        />
      )}
      <p className="panel-note">{t('details.later')}</p>
    </div>
  );
}

/** Upright is stored by leaving the field out. */
function turned(o: SymbolObject, degrees: number): SymbolObject {
  const next = { ...o };
  delete next.rotation;
  return degrees % 360 === 0 ? next : { ...next, rotation: degrees };
}

function Rotation({
  value,
  step,
  onChange,
}: {
  value: number;
  /** The standard's steps in degrees; null = any angle. */
  step: number | null;
  onChange: (degrees: number) => void;
}) {
  if (step === null) {
    return <NumberInput name={t('details.rotation')} value={value} min={0} max={360} onCommit={onChange} />;
  }
  const choices = Array.from({ length: Math.floor(360 / step) }, (_, i) => i * step);
  return (
    <label className="props__field">
      <span>{t('details.rotation')}</span>
      <select
        className="input"
        aria-label={t('details.rotation')}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {!choices.includes(value) && <option value={value}>{t('details.degrees', { n: value })}</option>}
        {choices.map((n) => (
          <option key={n} value={n}>
            {t('details.degrees', { n })}
          </option>
        ))}
      </select>
    </label>
  );
}
