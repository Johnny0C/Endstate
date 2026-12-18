// The start of a phase or task as two text fields, date and time (decision 60). What is typed is read
// when a field is left. Text that cannot be read stays in the field with a message, so it can be
// corrected.
import { useRef, useState } from 'react';
import { t } from '../i18n/t';
import { repeatedHour } from '../model/time';
import { fieldsOf, readStart, type StartDraft, type StartError } from './period';

interface Props {
  value: string | undefined;
  onCommit: (start: string | undefined) => void;
}

export function StartFields({ value, onCommit }: Props) {
  const [draft, setDraft] = useState<StartDraft | undefined>(undefined);
  const [error, setError] = useState<StartError | undefined>(undefined);
  const cancelled = useRef(false);
  // A stored time that changed (also by undo) replaces what was typed.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(undefined);
    setError(undefined);
  }

  const finish = (typed: StartDraft | undefined) => {
    const r = readStart(value, typed);
    if ('error' in r) {
      setError(r.error);
      setDraft(typed);
      return;
    }
    setError(undefined);
    setDraft(undefined);
    if (r.iso !== value) onCommit(r.iso);
  };

  const input = (part: 'date' | 'time') => (
    <input
      className="input"
      aria-label={t(`period.start.${part}`)}
      aria-invalid={error !== undefined || undefined}
      placeholder={t(`period.${part}.placeholder`)}
      autoComplete="off"
      spellCheck={false}
      value={draft?.[part] ?? fieldsOf(value)[part]}
      onChange={(e) => setDraft({ ...draft, [part]: e.target.value })}
      onBlur={() => {
        const typed = cancelled.current ? undefined : draft;
        cancelled.current = false;
        finish(typed);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancelled.current = true;
        if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );

  const twice = value !== undefined && !draft ? repeatedHour(value) : undefined;
  return (
    <div className="period" data-testid="period">
      <div className="period__edge" role="group" aria-label={t('period.start')}>
        <span className="period__name">{t('period.start')}</span>
        {input('date')}
        {input('time')}
        <button
          type="button"
          className="btn btn--ghost btn--small"
          aria-label={t('period.start.remove')}
          title={t('period.start.remove')}
          disabled={value === undefined && !draft}
          onClick={() => finish({ date: '', time: '' })}
        >
          ×
        </button>
        {error && (
          <span className="field__error period__note" role="alert">
            {t(`period.error.${error}`)}
          </span>
        )}
        {twice && <span className="panel-note period__note">{t(`period.repeated.${twice}`)}</span>}
      </div>
    </div>
  );
}
