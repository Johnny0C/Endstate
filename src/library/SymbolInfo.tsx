// What the standard says about a symbol (plan 4, choice 8): official name, code, category, remark, the
// modifiers and fields it can have, and whether its drawing was checked. Shown in the card next to a
// library tile, and under the picked symbol, where it can also be read without hover or a keyboard.
import { t } from '../i18n/t';
import type { CodeList, Entity, Sector, SymbolSetCode } from '../symbols/codelist';
import type { SymbolDrawing } from '../symbols/engine';
import { categoryPath } from '../symbols/search';
import { plainSidc } from '../symbols/sidc';
import { allowedModifiers, allowedTextFields } from '../symbols/validate';

/** Names shown before "and n more"; the builder (stage 4.5) lists them all. */
const MAX_NAMES = 6;

const names = (all: readonly string[]) => {
  if (all.length === 0) return t('info.none');
  const shown = all.slice(0, MAX_NAMES).join(', ');
  return all.length > MAX_NAMES ? t('info.more', { names: shown, n: all.length - MAX_NAMES }) : shown;
};

export function SymbolInfo({
  list,
  set,
  entity,
  drawing,
}: {
  list: CodeList;
  set: SymbolSetCode;
  entity: Entity;
  drawing: SymbolDrawing;
}) {
  const modifiers = (sector: Sector) =>
    names(allowedModifiers(list, sector, set, entity.code).map((c) => c.modifier.name));
  const fields = allowedTextFields(list, plainSidc(set, entity.code)).map((f) => `${f.id} ${f.name}`);
  const missing = drawing.state === 'placeholder';
  const state = missing ? t(drawing.reason) : t(entity.render.checked ? 'info.checked' : 'library.unchecked');
  const rows: [string, string][] = [
    [t('info.code'), t('details.code', { set, code: entity.code })],
    [t('info.category'), categoryPath(list, set, entity.code).join(' › ')],
    ...(entity.remarks ? [[t('info.remark'), entity.remarks] as [string, string]] : []),
    [t('info.sector1'), modifiers('sector1')],
    [t('info.sector2'), modifiers('sector2')],
    [t('info.fields'), names(fields)],
    [t('info.source'), t('info.page', { page: entity.page })],
  ];
  return (
    <div className="symbol-info">
      <p className="symbol-info__name">{entity.name}</p>
      <p className={`symbol-info__state ${missing ? 'symbol-info__state--warn' : ''}`}>{state}</p>
      <dl className="symbol-info__list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="symbol-info__note">{t('info.noMeaning')}</p>
    </div>
  );
}
