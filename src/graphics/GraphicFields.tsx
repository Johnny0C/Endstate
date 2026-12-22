// The fields that only lines and areas have (plan 5, stage 5.4): for a new one in the panel and for selected
// ones in the details.
import { NumberInput } from '../drawing/StyleFields';
import { t } from '../i18n/t';
import { DEFAULT_LABEL_MM } from '../symbols/graphicUnits';

const MIN_LABEL_MM = 1;
const MAX_LABEL_MM = 50;

/** The height of the texts; the marks on a line grow with it. The default height is not stored. */
export function LabelSize({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | 'mixed';
  onChange: (mm: number | undefined) => void;
}) {
  return (
    <NumberInput
      name={t('graphics.labelSize')}
      label={label}
      value={value}
      min={MIN_LABEL_MM}
      max={MAX_LABEL_MM}
      onCommit={(mm) => onChange(mm === DEFAULT_LABEL_MM ? undefined : mm)}
    />
  );
}

/** A curve through the points instead of straight pieces (decision 48). `mixed`: not all of them are smooth. */
export function SmoothSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean | 'mixed';
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="props__check" title={t('graphics.smoothHint')}>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked === true}
        ref={(el) => {
          if (el) el.indeterminate = checked === 'mixed';
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{t('graphics.smooth')}</span>
    </label>
  );
}

/** The text in the middle of an area at its top (owner, 2026-12-22). */
export function TextTopSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean | 'mixed';
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="props__check" title={t('graphics.textTopHint')}>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked === true}
        ref={(el) => {
          if (el) el.indeterminate = checked === 'mixed';
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{t('graphics.textTop')}</span>
    </label>
  );
}

/** "TAA" instead of "AA" (decision 53). */
export function TacticalSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <>
      <label className="props__check">
        <input
          type="checkbox"
          aria-label={label}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{t('graphics.tactical')}</span>
      </label>
      <p className="panel-note">{t('graphics.tacticalNote')}</p>
    </>
  );
}
