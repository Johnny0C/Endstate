// What the standard says about a symbol (plan 4, choice 8): official name, code, category, remark, the
// modifiers and fields it can have, and whether its drawing was checked. Shown in the card next to a
// library tile, and under the picked symbol, where it can also be read without hover or a keyboard.
// `GraphicInfo` is the same for a line or area. `PlacedSymbolInfo` is
// the card of a placed symbol (decision 41): the same head, then its own values; `PlacedGraphicInfo` that of
// a placed line or area.
import { t } from '../i18n/t';
import type { CodeList, Entity, Sector, SymbolSetCode } from '../symbols/codelist';
import { describeSymbol } from '../symbols/describe';
import type { SymbolDrawing, SymbolEngine } from '../symbols/engine';
import type { GraphicObject } from '../canvas/selection';
import { graphicName, graphicTextName } from '../graphics/names';
import type { GraphicDrawing } from '../symbols/graphicEngine';
import { graphicOf, pointRule } from '../symbols/graphics';
import { categoryPath } from '../symbols/search';
import { plainSidc } from '../symbols/sidc';
import { allowedModifiers, allowedTextFields, type SymbolConfig } from '../symbols/validate';

/** Names shown before "and n more"; the builder lists them all. */
const MAX_NAMES = 6;

const names = (all: readonly string[]) => {
  if (all.length === 0) return t('info.none');
  const shown = all.slice(0, MAX_NAMES).join(', ');
  return all.length > MAX_NAMES ? t('info.more', { names: shown, n: all.length - MAX_NAMES }) : shown;
};

type Row = readonly [label: string, value: string];

function InfoCard({
  name,
  checked,
  drawing,
  rows,
  note,
}: {
  name: string;
  checked: boolean;
  /** Missing while the drawings are still being loaded. */
  drawing: SymbolDrawing | GraphicDrawing | undefined;
  rows: readonly Row[];
  note?: string;
}) {
  const missing = drawing?.state === 'placeholder';
  const state = missing ? t(drawing.reason) : t(checked ? 'info.checked' : 'library.unchecked');
  return (
    <div className="symbol-info">
      <p className="symbol-info__name">{name}</p>
      <p className={`symbol-info__state ${missing ? 'symbol-info__state--warn' : ''}`}>{state}</p>
      {drawing?.issues.map((i) => (
        <p key={i.field} className="symbol-info__state symbol-info__state--warn">
          {t(i.message, i.params)}
        </p>
      ))}
      <dl className="symbol-info__list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="symbol-info__note">{note}</p>}
    </div>
  );
}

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
  return (
    <InfoCard
      name={entity.name}
      checked={!!entity.render.checked}
      drawing={drawing}
      rows={[
        [t('info.code'), t('details.code', { set, code: entity.code })],
        [t('info.category'), categoryPath(list, set, entity.code).join(' › ')],
        ...(entity.remarks ? [[t('info.remark'), entity.remarks] as const] : []),
        [t('info.sector1'), modifiers('sector1')],
        [t('info.sector2'), modifiers('sector2')],
        [t('info.fields'), names(fields)],
        [t('info.source'), t('info.page', { page: entity.page })],
      ]}
      note={t('info.noMeaning')}
    />
  );
}

/** What the standard says about a line or area: its points, the texts of its template and the page. */
export function GraphicInfo({
  list,
  entity,
  drawing,
}: {
  list: CodeList;
  entity: Entity;
  drawing: GraphicDrawing | undefined;
}) {
  const { code } = entity;
  const rule = pointRule(code);
  const points =
    rule &&
    (rule.min === rule.max
      ? String(rule.min)
      : rule.max === null
        ? t('info.pointsOrMore', { min: rule.min })
        : t('info.pointRange', { min: rule.min, max: rule.max }));
  const modifiers = (['sector1', 'sector2'] as const).flatMap((sector): Row[] => {
    const all = allowedModifiers(list, sector, '25', code).map((c) => c.modifier.name);
    return all.length ? [[t(`info.${sector}`), names(all)]] : [];
  });
  const fields = allowedTextFields(list, plainSidc('25', code)).map((f) => `${f.id} ${f.name}`);
  return (
    <InfoCard
      name={entity.name}
      checked={!!entity.render.checked}
      drawing={drawing}
      rows={[
        [t('info.code'), t('details.code', { set: '25', code })],
        [t('info.category'), categoryPath(list, '25', code).slice(1).join(' › ')],
        ...(entity.remarks ? [[t('info.remark'), entity.remarks] as const] : []),
        ...(points === undefined ? [] : [[t('info.points'), points] as const]),
        ...modifiers,
        [t('info.fields'), names(fields)],
        [t('info.source'), t('info.page', { page: graphicOf(code)?.page ?? entity.page })],
      ]}
      note={t('info.noMeaning')}
    />
  );
}

export function PlacedGraphicInfo({
  list,
  o,
  drawing,
}: {
  list: CodeList;
  o: GraphicObject;
  drawing: GraphicDrawing;
}) {
  const { symbolSet: set, entity: code } = o.sidc;
  return (
    <InfoCard
      name={graphicName(list, code)}
      checked={!!list.entity(set, code)?.render.checked}
      drawing={drawing}
      rows={[
        [t('info.code'), t('details.code', { set, code })],
        [t('info.category'), categoryPath(list, set, code).slice(1).join(' › ')],
        ...describeSymbol(list, o, graphicTextName).map(({ label, value }): Row => [label, value]),
        ...(o.tactical ? [[t('graphics.tactical'), t('card.yes')] as const] : []),
        ...(o.textTop ? [[t('graphics.textTop'), t('card.yes')] as const] : []),
      ]}
    />
  );
}

export function PlacedSymbolInfo({
  list,
  engine,
  config,
}: {
  list: CodeList;
  engine: SymbolEngine;
  config: SymbolConfig;
}) {
  const { symbolSet: set, entity: code } = config.sidc;
  const entity = list.entity(set, code);
  const undrawn: readonly string[] = engine.undrawn(config);
  return (
    <InfoCard
      name={entity?.name ?? t('symbol.placeholder.noName')}
      checked={!!entity?.render.checked}
      drawing={engine.drawing(config)}
      rows={[
        [t('info.code'), t('details.code', { set, code })],
        [t('info.category'), categoryPath(list, set, code).join(' › ')],
        ...describeSymbol(list, config).map(
          ({ field, label, value }): Row => [
            label,
            undrawn.includes(field) ? t('card.notDrawn', { value }) : value,
          ],
        ),
      ]}
    />
  );
}
