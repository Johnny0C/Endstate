// Start and end as four text fields: date and time of each (phase 6, choice 2). What is typed is read
// when a field is left. Text that cannot be read stays in the field with a message, so it can be
// corrected. With the end before the start nothing is stored; changing the other one too then moves
// the whole period, as one undo step.
import { useRef, useState } from 'react';
import { t } from '../i18n/t';
import { repeatedHour } from '../model/time';
import { fieldsOf, readPeriod, type Edge, type Period, type PeriodDraft, type ReadPeriod } from './period';

const EDGES: readonly Edge[] = ['start', 'end'];

interface Props {
  value: Period;
  onCommit: (next: Period) => void;
}

export function PeriodFields({ value, onCommit }: Props) {
  const [draft, setDraft] = useState<PeriodDraft>({});
  const [problems, setProblems] = useState<Pick<ReadPeriod, 'errors' | 'order'>>({ errors: {}, order: false });
  const cancelled = useRef(false);
  // A stored time that changed (also by undo) replaces what was typed for it.
  const [seen, setSeen] = useState<Period>(value);
  if (seen.start !== value.start || seen.end !== value.end) {
    setSeen(value);
    const kept: PeriodDraft = { ...draft };
    for (const edge of EDGES) if (seen[edge] !== value[edge]) kept[edge] = undefined;
    setDraft(kept);
    const { errors, order } = readPeriod(value, kept);
    setProblems({ errors, order });
  }

  const finish = (typed: PeriodDraft) => {
    const { next, errors, order } = readPeriod(value, typed);
    setProblems({ errors, order });
    if (order) {
      setDraft(typed);
      return;
    }
    const kept: PeriodDraft = {};
    for (const edge of EDGES) if (errors[edge] && typed[edge]) kept[edge] = typed[edge];
    setDraft(kept);
    if (next.start !== value.start || next.end !== value.end) onCommit(next);
  };

  const input = (edge: Edge, part: 'date' | 'time') => (
    <input
      className="input"
      aria-label={t(`period.${edge}.${part}`)}
      aria-invalid={problems.errors[edge] !== undefined || problems.order || undefined}
      placeholder={t(`period.${part}.placeholder`)}
      autoComplete="off"
      spellCheck={false}
      value={draft[edge]?.[part] ?? fieldsOf(value[edge])[part]}
      onChange={(e) => setDraft({ ...draft, [edge]: { ...draft[edge], [part]: e.target.value } })}
      onBlur={() => {
        const typed = { ...draft };
        if (cancelled.current) typed[edge] = undefined;
        cancelled.current = false;
        finish(typed);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancelled.current = true;
        if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );

  return (
    <div className="period" data-testid="period">
      {EDGES.map((edge) => {
        const error = problems.errors[edge];
        const iso = value[edge];
        const twice = iso !== undefined && !draft[edge] ? repeatedHour(iso) : undefined;
        return (
          <div key={edge} className="period__edge" role="group" aria-label={t(`period.${edge}`)}>
            <span className="period__name">{t(`period.${edge}`)}</span>
            {input(edge, 'date')}
            {input(edge, 'time')}
            <button
              type="button"
              className="btn btn--ghost btn--small"
              aria-label={t(`period.${edge}.remove`)}
              title={t(`period.${edge}.remove`)}
              disabled={iso === undefined && !draft[edge]}
              onClick={() => finish({ ...draft, [edge]: { date: '', time: '' } })}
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
        );
      })}
      {problems.order && (
        <span className="field__error" role="alert">
          {t('period.error.order')}
        </span>
      )}
    </div>
  );
}
