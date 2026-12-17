// The symbol builder (plan 4, stage 4.5): the fields of one symbol or of several, for a new symbol in the
// library and for placed ones in Symbol details. Only what the standard allows for all of them is offered
// (src/symbols/validate.ts), so an invalid symbol cannot be made here. A stored value that is not allowed
// is shown as such and can be taken away, but is never changed by itself.
import { useState } from 'react';
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import type { Sidc } from '../model/schema';
import { CommitField } from '../shell/CommitField';
import type { CodeField, CodeList, FieldValue, Sector, TextField } from '../symbols/codelist';
import { textFieldName } from '../symbols/describe';
import type { UndrawnField } from '../symbols/engine';
import {
  maxLength,
  modifierOf,
  normalizeText,
  textProblem,
  withModifier,
  type ModifierChoice,
  type SymbolConfig,
  type SymbolIssue,
} from '../symbols/validate';
import { common, kindsOf, sharedModifiers, sharedTextFields, sharedValues, withText } from './shared';

/** A change to every symbol the form is about. */
export type ConfigChange = (c: SymbolConfig) => SymbolConfig;

interface Props {
  list: CodeList;
  configs: readonly SymbolConfig[];
  /** Used fields that the drawing does not show. */
  undrawn: readonly UndrawnField[];
  /** The fields are those of selected symbols; otherwise of the new symbol in the library. */
  placed: boolean;
  /** The accessible name of a field, where that of a symbol would be wrong (lines and areas). */
  labelOf?: (name: string) => string;
  /** The visible name of a text field, where it is not the standard's. */
  textName?: (f: TextField) => string;
  onChange: (change: ConfigChange) => void;
  /** A text while it is typed, for the preview; undefined when the field is left. */
  onType?: ((change: ConfigChange | undefined) => void) | undefined;
  moreOpen: boolean;
  onMoreOpen: (open: boolean) => void;
}

/** The text fields that are always in view; the rest is under "More fields". */
const BASIC_TEXTS: readonly string[] = ['T', 'M'];
const AMPLIFIER_KINDS = ['echelon', 'mobility', 'leadership', 'towedArray'] as const;
const SECTORS: readonly Sector[] = ['sector1', 'sector2'];

export function SymbolForm(props: Props) {
  const { list, configs, undrawn, placed, onChange, onType, moreOpen, onMoreOpen } = props;
  const kinds = kindsOf(configs);
  const { labelOf, textName = textFieldName } = props;
  const label = labelOf ?? ((name: string) => (placed ? t('builder.ofSelected', { name }) : name));
  const note = (field: UndrawnField) => (undrawn.includes(field) ? t('builder.notDrawn') : undefined);

  /** A field of the code; `unused` is the value shown as "None". */
  const code = (field: CodeField, unused?: string) => {
    const values = sharedValues(list, field, kinds);
    const value = common(configs, (c) => c.sidc[field]);
    // Nothing to choose, and nothing stored that should not be there.
    if (values.length < 2 && (value === values[0]?.code || value === unused)) return null;
    const options = (all: readonly FieldValue[]) =>
      all.map((v): Option => [v.code, v.code === unused ? t('builder.none') : v.name]);
    const groups =
      field === 'amplifier'
        ? [
            { options: options(values.filter((v) => !v.kind)) },
            ...AMPLIFIER_KINDS.map((kind) => ({
              name: t(`builder.amplifier.${kind}`),
              options: options(values.filter((v) => v.kind === kind)),
            })),
          ]
        : [{ options: options(values) }];
    const name = t(`builder.${field === 'standardIdentity' ? 'identity' : field}`);
    return (
      <Choice
        name={name}
        label={label(name)}
        value={value}
        groups={groups}
        stored={(v) => list.value(field, v)?.name ?? v}
        note={note(field)}
        onPick={(v) => onChange((c) => ({ ...c, sidc: { ...c.sidc, [field]: v } }))}
      />
    );
  };

  const sector = (which: Sector) => {
    const choices = sharedModifiers(list, which, kinds);
    const value = common(configs, (c) => modifierKey(list, c.sidc, which));
    if (choices.length === 0 && value === '') return null;
    const set = kinds[0]?.symbolSet ?? '';
    const options = (isCommon: boolean) =>
      choices
        .filter((c) => c.common === isCommon)
        .map((c): Option => {
          const { name, render } = c.modifier;
          return [choiceKey(c, set), render.engine === 'placeholder' ? t('builder.noDrawing', { name }) : name];
        })
        .sort(([, a], [, b]) => a.localeCompare(b));
    const name = t(`builder.${which}`);
    return (
      <Choice
        name={name}
        label={label(name)}
        value={value}
        groups={[
          { options: [['', t('builder.none')]] },
          { name: t('builder.ownModifiers'), options: options(false) },
          { name: t('builder.commonModifiers'), options: options(true) },
        ]}
        stored={() => {
          const used = configs[0] && modifierOf(list, configs[0].sidc, which);
          return used?.modifier.name ?? configs[0]?.sidc[which] ?? '';
        }}
        note={note(which)}
        onPick={(v) => {
          const choice = choices.find((c) => choiceKey(c, set) === v);
          onChange((c) => ({ ...c, sidc: withModifier(c.sidc, which, choice) }));
        }}
      />
    );
  };

  const fields = sharedTextFields(list, kinds);
  // A control measure has only the few fields of its own template: all of them are in view.
  const onlyPoints = kinds.every((s) => s.symbolSet === '25');
  const basic = onlyPoints ? fields : BASIC_TEXTS.flatMap((id) => fields.find((f) => f.id === id) ?? []);
  const advanced = fields.filter((f) => !basic.includes(f));
  const textOf = (id: string) => common(configs, (c) => c.modifiers[id] ?? '');
  const text = (f: TextField) => (
    <TextInput
      key={f.id}
      field={f}
      name={t('builder.field', { name: textName(f), id: f.id })}
      label={label}
      value={textOf(f.id)}
      note={note(`text:${f.id}`)}
      onChange={(v) => onChange((c) => withText(c, f.id, v))}
      onType={(v) => onType?.(v === undefined ? undefined : (c) => withText(c, f.id, v))}
    />
  );
  // Texts that one symbol has but may not have.
  const notAllowed =
    configs.length === 1
      ? Object.entries(configs[0]?.modifiers ?? {}).filter(([id]) => !fields.some((f) => f.id === id))
      : [];
  const used =
    SECTORS.filter((s) => common(configs, (c) => modifierKey(list, c.sidc, s)) !== '').length +
    (common(configs, (c) => c.sidc.context) === '0' ? 0 : 1) +
    advanced.filter((f) => textOf(f.id) !== '').length;

  return (
    <>
      {placed && code('standardIdentity')}
      {code('status')}
      {code('amplifier', '00')}
      {code('hqTfDummy', '0')}
      {basic.map(text)}
      {notAllowed.map(([id, value]) => {
        const f = list.textField(id);
        const name = t('builder.field', { name: f ? textFieldName(f) : id, id });
        return (
          <div key={id} className="props__field">
            <span>{t('builder.notAllowed', { name })}</span>
            <span className="panel-line--warning">{value}</span>
            <button
              type="button"
              className="btn btn--small"
              onClick={() => onChange((c) => withText(c, id, ''))}
            >
              {t('builder.remove', { name })}
            </button>
          </div>
        );
      })}
      <RotationField list={list} configs={configs} kinds={kinds} label={label} onChange={onChange} />
      <details
        className="symbol-about"
        open={moreOpen}
        onToggle={(e) => {
          if (e.currentTarget.open !== moreOpen) onMoreOpen(e.currentTarget.open);
        }}
      >
        <summary>{used ? t('builder.moreUsed', { n: used }) : t('builder.more')}</summary>
        {moreOpen && (
          <div className="props">
            {sector('sector1')}
            {sector('sector2')}
            {code('context')}
            {advanced.map(text)}
          </div>
        )}
      </details>
    </>
  );
}

/** What was left out of a symbol because of a change, in the words of the rule. */
export function DroppedNote({ dropped }: { dropped: readonly SymbolIssue[] }) {
  if (dropped.length === 0) return null;
  const lines = new Set(dropped.map((i) => t(i.message, i.params)));
  return (
    <div className="panel-note panel-note--warn" role="status" data-testid="symbol-dropped">
      {t('builder.dropped')}
      {[...lines].map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

// ---- Modifiers as option values ----

const choiceKey = (c: ModifierChoice, set: string) => `${c.common ? 'common' : set}:${c.modifier.code}`;

/** The same key for what is stored; '' for none. */
function modifierKey(list: CodeList, sidc: Sidc, sector: Sector): string {
  const used = modifierOf(list, sidc, sector);
  if (used === undefined) return '';
  return used === null ? `?${sidc[sector]}` : choiceKey(used, sidc.symbolSet);
}

// ---- Fields ----

type Option = readonly [value: string, text: string];

function Choice({
  name,
  label,
  value,
  groups,
  stored,
  note,
  onPick,
}: {
  name: string;
  label: string;
  value: string;
  groups: readonly { name?: string; options: readonly Option[] }[];
  /** The words for a stored value that is not among the options. */
  stored: (value: string) => string;
  note?: string | undefined;
  onPick: (value: string) => void;
}) {
  const known = groups.some((g) => g.options.some(([v]) => v === value));
  const options = (all: readonly Option[]) =>
    all.map(([v, text]) => (
      <option key={v} value={v}>
        {text}
      </option>
    ));
  return (
    <label className="props__field">
      <span>{name}</span>
      <select className="input" aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}>
        {!known && (
          <option value={value} disabled>
            {value === 'mixed' ? t('style.mixed') : t('builder.notAllowed', { name: stored(value) })}
          </option>
        )}
        {groups.map((g) => {
          if (g.options.length === 0) return null;
          if (g.name === undefined) return options(g.options);
          return (
            <optgroup key={g.name} label={g.name}>
              {options(g.options)}
            </optgroup>
          );
        })}
      </select>
      {note && <span className="panel-note">{note}</span>}
    </label>
  );
}

/**
 * One text field. A text that breaks the standard's rule is not applied; it stays in the field, with the
 * reason, so that it can be corrected. Escape brings back the stored text.
 */
function TextInput({
  field: f,
  name,
  label,
  value,
  note,
  onChange,
  onType,
}: {
  field: TextField;
  name: string;
  label: (name: string) => string;
  value: string;
  note: string | undefined;
  onChange: (text: string) => void;
  onType: (text: string | undefined) => void;
}) {
  const [refused, setRefused] = useState<{ text: string; stored: string; problem: string } | null>(null);
  if (f.values) {
    return (
      <Choice
        name={name}
        label={label(name)}
        value={value}
        groups={[{ options: [['', t('builder.none')], ...f.values.map((v): Option => [v.code, v.name])] }]}
        stored={(v) => v}
        note={note}
        onPick={onChange}
      />
    );
  }
  // Forgotten as soon as the stored text changes, e.g. by an undo.
  const wrong = refused?.stored === value ? refused : undefined;
  const hint = f.example
    ? t('builder.example', { example: f.example })
    : t('builder.upTo', { n: maxLength(f) });
  return (
    <label className="props__field">
      <span>{name}</span>
      <CommitField
        className="input"
        label={label(name)}
        value={wrong ? wrong.text : value === 'mixed' ? '' : value}
        placeholder={value === 'mixed' ? t('style.mixed') : hint}
        onType={(typed) => {
          if (typed === undefined) return onType(undefined);
          const text = normalizeText(f, typed.trim());
          // Half a date is not a date yet: the preview then keeps what is stored.
          onType(text && textProblem(f, text) ? undefined : text);
        }}
        onCancel={() => setRefused(null)}
        onCommit={(typed) => {
          const text = normalizeText(f, typed);
          const issue = text ? textProblem(f, text) : undefined;
          setRefused(issue ? { text: typed, stored: value, problem: t(issue.message, issue.params) } : null);
          if (!issue && text !== value) onChange(text);
        }}
      />
      {wrong && (
        <span className="field__error" role="alert">
          {t('builder.notApplied', { problem: wrong.problem })}
        </span>
      )}
      {note && <span className="panel-note">{note}</span>}
    </label>
  );
}

/** Only for the few symbols that the standard lets rotate (decision 31). */
function RotationField({
  list,
  configs,
  kinds,
  label,
  onChange,
}: Pick<Props, 'list' | 'configs' | 'onChange'> & { kinds: readonly Sidc[]; label: (name: string) => string }) {
  const rules = kinds.map((s) => list.entity(s.symbolSet, s.entity)?.rotation);
  const step = rules[0]?.stepDegrees;
  if (step === undefined || !rules.every((r) => r?.stepDegrees === step)) return null;
  const value = common(configs, (c) => c.rotation ?? 0);
  const turn = (degrees: number) => onChange((c) => ({ ...c, rotation: degrees % 360 || undefined }));
  const name = t('details.rotation');
  if (step === null) {
    return <NumberInput name={name} label={label(name)} value={value} min={0} max={360} onCommit={turn} />;
  }
  const choices = Array.from({ length: Math.floor(360 / step) }, (_, i) => i * step);
  return (
    <Choice
      name={name}
      label={label(name)}
      value={String(value)}
      groups={[{ options: choices.map((n): Option => [String(n), t('details.degrees', { n })]) }]}
      stored={(n) => t('details.degrees', { n })}
      onPick={(v) => turn(Number(v))}
    />
  );
}
