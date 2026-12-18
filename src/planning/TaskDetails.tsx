// Properties of the selected task (phase 6, stage 6.2).
import { t } from '../i18n/t';
import type { Project, Task } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { patchTask, type TaskPatch } from './ops';
import { formatPeriod, phasePeriod, startsOutside } from './period';
import { StartFields } from './StartFields';

export function TaskDetails({ project, store, task }: { project: Project; store: ProjectStore; task: Task }) {
  const patch = (change: TaskPatch) => store.commit(patchTask(task.id, change));
  const phase = project.phases.find((p) => p.id === task.phaseId);
  const period = phase && phasePeriod(project.phases, phase.id);
  return (
    <div className="props" data-testid="task-details">
      <label className="props__field">
        <span>{t('tasks.name')}</span>
        <CommitField
          className="input"
          label={t('tasks.name')}
          value={task.name}
          allowEmpty={false}
          onCommit={(name) => patch({ name })}
        />
      </label>
      <label className="props__field">
        <span>{t('tasks.description')}</span>
        <CommitField
          className="input plan-text"
          label={t('tasks.description')}
          value={task.description ?? ''}
          multiline
          onCommit={(description) => patch({ description })}
        />
      </label>
      <label className="props__field">
        <span>{t('tasks.responsible')}</span>
        <CommitField
          className="input"
          label={t('tasks.responsible')}
          value={task.responsible ?? ''}
          onCommit={(responsible) => patch({ responsible })}
        />
      </label>
      <StartFields value={task.start} onCommit={(start) => patch({ start })} />
      <LinkField
        name={t('tasks.phase')}
        value={task.phaseId}
        options={project.phases}
        onPick={(phaseId) => patch({ phaseId })}
      />
      {phase && period && startsOutside(task.start, period) && (
        <p className="panel-note" data-testid="task-outside">
          {t('tasks.outside', { phase: phase.name, period: formatPeriod(period) })}
        </p>
      )}
      <LinkField
        name={t('tasks.sketch')}
        value={task.sketchId}
        options={project.sketches}
        onPick={(sketchId) => patch({ sketchId })}
      />
    </div>
  );
}

/** One phase or sketch, or none. */
function LinkField({
  name,
  value,
  options,
  onPick,
}: {
  name: string;
  value: string | undefined;
  options: readonly { id: string; name: string }[];
  onPick: (id: string | undefined) => void;
}) {
  return (
    <label className="props__field">
      <span>{name}</span>
      <select
        className="input"
        aria-label={name}
        value={value ?? ''}
        onChange={(e) => onPick(e.target.value || undefined)}
      >
        <option value="">{t('tasks.none')}</option>
        {options.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name || t('panel.sketches.unnamed')}
          </option>
        ))}
      </select>
    </label>
  );
}
