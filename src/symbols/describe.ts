// A symbol's own values in words (plan 4, stage 4.5): for the card over a placed symbol, and the labels of
// the builder. Names are the standard's; nothing is explained beyond them (plan 4, choice 8).
import { t } from '../i18n/t';
import type { CodeField, CodeList, Sector, TextField } from './codelist';
import type { UndrawnField } from './engine';
import { modifierOf, type SymbolConfig } from './validate';

/** A text field's name without its notes: those of T and T1 are longer than the label needs. */
export function textFieldName(f: TextField): string {
  if (f.id === 'T') return t('builder.field.T');
  if (f.id === 'T1') return t('builder.field.T1');
  return f.name;
}

export interface Described {
  field: UndrawnField | 'rotation';
  label: string;
  value: string;
}

/** The fields shown only when they are used, with the code that means "not used". */
const OPTIONAL: readonly (readonly [Exclude<CodeField, 'standardIdentity' | 'status'>, string])[] = [
  ['amplifier', '00'],
  ['hqTfDummy', '0'],
  ['context', '0'],
];
const SECTORS: readonly Sector[] = ['sector1', 'sector2'];

/**
 * Identity and status always, the other values only when they are used. Unknown codes as they are.
 * `textName`: how a text field is called.
 */
export function describeSymbol(
  list: CodeList,
  { sidc, modifiers, rotation }: SymbolConfig,
  textName = textFieldName,
): Described[] {
  const name = (field: CodeField) => list.value(field, sidc[field])?.name ?? sidc[field];
  const out: Described[] = [
    { field: 'standardIdentity', label: t('builder.identity'), value: name('standardIdentity') },
    { field: 'status', label: t('builder.status'), value: name('status') },
  ];
  for (const [field, unused] of OPTIONAL) {
    if (sidc[field] === unused) continue;
    const kind = field === 'amplifier' ? list.value(field, sidc[field])?.kind : undefined;
    out.push({ field, label: t(kind ? `builder.amplifier.${kind}` : `builder.${field}`), value: name(field) });
  }
  for (const sector of SECTORS) {
    const used = modifierOf(list, sidc, sector);
    if (used === undefined) continue;
    out.push({ field: sector, label: t(`builder.${sector}`), value: used?.modifier.name ?? sidc[sector] });
  }
  // In the order of the standard's table, whatever order they were filled in.
  const order = list.data.textFields.map((f) => f.id);
  const ids = Object.keys(modifiers).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  for (const id of ids) {
    const field = list.textField(id);
    const text = modifiers[id] as string;
    const meaning = field?.values?.find((v) => v.code === text)?.name;
    out.push({
      field: `text:${id}`,
      label: t('builder.field', { name: field ? textName(field) : id, id }),
      value: id === 'Q' ? t('details.degrees', { n: text }) : (meaning ?? text),
    });
  }
  if (rotation) {
    const value = t('details.degrees', { n: rotation });
    out.push({ field: 'rotation', label: t('details.rotation'), value });
  }
  return out;
}
