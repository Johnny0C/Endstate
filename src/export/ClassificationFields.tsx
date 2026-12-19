// The classification marking's fields (decision 67, stage 8.4): a level and optional free text.
// Shared by the "Classification marking…" dialog and the export dialog.
import { useId } from 'react';
import { t } from '../i18n/t';
import { CAVEAT_MAX, CLASSIFICATION_LEVELS } from '../model/schema';

export interface MarkingDraft {
  /** A level from CLASSIFICATION_LEVELS, or '' for none. */
  level: string;
  caveat: string;
}

export function ClassificationFields({
  value,
  onChange,
}: {
  value: MarkingDraft;
  onChange: (next: MarkingDraft) => void;
}) {
  const id = useId();
  return (
    <>
      <label className="field">
        <span className="field__label">{t('marking.level')}</span>
        <select
          className="input"
          value={value.level}
          data-testid="marking-level"
          onChange={(e) => onChange({ ...value, level: e.target.value })}
        >
          <option value="">{t('marking.none')}</option>
          {CLASSIFICATION_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t('marking.caveat')}</span>
        <input
          className="input"
          value={value.caveat}
          maxLength={CAVEAT_MAX}
          disabled={!value.level}
          data-testid="marking-caveat"
          aria-describedby={`${id}-hint`}
          onChange={(e) => onChange({ ...value, caveat: e.target.value })}
        />
        <span className="note note--small" id={`${id}-hint`}>
          {t('marking.caveatHint')}
        </span>
      </label>
    </>
  );
}
