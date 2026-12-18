// The Tasks part of the left panel (phase 6, stage 6.2). The order and the numbers are those of the
// table in the Opgedragen deeltaken block.
import { t } from '../i18n/t';
import type { Project } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { addTask, deleteTask, moveTask, nextTaskName, patchTask } from './ops';
import { formatStart } from './period';
import { PlanList } from './PlanList';

interface Props {
  project: Project;
  store: ProjectStore;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}

export function TasksPanel({ project, store, selectedId, onSelect }: Props) {
  const { tasks } = project;
  return (
    <PlanList
      kind="tasks"
      items={tasks.map((x, i) => ({
        id: x.id,
        name: x.name,
        note: [x.responsible, formatStart(x.start)].filter(Boolean).join(' · '),
        mark: <span className="plan-row__number">{i + 1}</span>,
      }))}
      selectedId={selectedId}
      onSelect={onSelect}
      commit={(recipe) => store.commit(recipe)}
      onAdd={(id) => addTask(id, nextTaskName(tasks))}
      onRename={(id, name) => patchTask(id, { name })}
      onMove={moveTask}
      onDelete={deleteTask}
      deleteBody={(id) => t('tasks.deleteBody', { name: tasks.find((x) => x.id === id)?.name ?? '' })}
    />
  );
}
