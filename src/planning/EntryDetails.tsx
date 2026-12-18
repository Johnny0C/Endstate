// Properties of the selected milestone or event (phase 6, stage 6.3). A milestone is one moment; an
// event may also have an end. Both always have a time (data model §8).
import { useState } from 'react';
import { t } from '../i18n/t';
import type { Project, TimelineEntry } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { deleteEntry, patchEntry, type EntryKind, type EntryPatch } from './ops';
import { outsidePeriod, type Period } from './period';
import { PeriodFields } from './PeriodFields';
import { LinkField } from './TaskDetails';

const KINDS: readonly EntryKind[] = ['milestone', 'event'];

export function EntryDetails({
  project,
  store,
  entry,
}: {
  project: Project;
  store: ProjectStore;
  entry: TimelineEntry;
}) {
  const [asking, setAsking] = useState(false);
  const patch = (change: EntryPatch) => store.commit(patchEntry(entry.id, change));
  const phase = project.phases.find((p) => p.id === entry.phaseId);
  const period = { start: entry.time, end: entry.end };
  const onPeriod = (next: Period) => {
    // The fields never empty a required time; the end is only there for an event.
    if (next.start !== undefined) patch({ time: next.start, end: next.end });
  };
  return (
    <div className="props" data-testid="entry-details">
      <label className="props__field">
        <span>{t('entry.label')}</span>
        <CommitField
          className="input"
          label={t('entry.label')}
          value={entry.label}
          allowEmpty={false}
          onCommit={(label) => patch({ label })}
        />
      </label>
      <div className="props__field" role="radiogroup" aria-label={t('entry.kind')}>
        <span>{t('entry.kind')}</span>
        {KINDS.map((kind) => (
          <label key={kind} className="props__check">
            <input
              type="radio"
              name={`entry-kind-${entry.id}`}
              checked={entry.kind === kind}
              onChange={() => patch({ kind })}
            />
            <span>{t(`entry.${kind}`)}</span>
          </label>
        ))}
      </div>
      <PeriodFields
        key={entry.kind}
        value={period}
        onCommit={onPeriod}
        single={entry.kind === 'milestone'}
        required={['start']}
      />
      <LinkField
        name={t('entry.phase')}
        value={entry.phaseId}
        options={project.phases}
        onPick={(phaseId) => patch({ phaseId })}
      />
      {phase && outsidePeriod(period, phase) && (
        <p className="panel-note" data-testid="entry-outside">
          {t('entry.outside', { phase: phase.name })}
        </p>
      )}
      <LinkField
        name={t('entry.sketch')}
        value={entry.sketchId}
        options={project.sketches}
        onPick={(sketchId) => patch({ sketchId })}
      />
      <div className="panel-actions">
        <button type="button" className="btn" onClick={() => setAsking(true)}>
          {t('entry.delete')}
        </button>
      </div>
      <ConfirmDialog
        open={asking}
        title={t(`entry.deleteTitle.${entry.kind}`)}
        body={t('entry.deleteBody', { name: entry.label })}
        confirmLabel={t('entry.delete')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={() => {
          setAsking(false);
          store.commit(deleteEntry(entry.id));
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
