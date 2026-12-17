// The Phases part of the left panel (phase 6, stage 6.1); the list itself is in PlanList.tsx.
import { t } from '../i18n/t';
import type { Phase, Project } from '../model/schema';
import type { ProjectStore } from '../project/store';
import {
  addPhase,
  copyPhaseName,
  deletePhase,
  duplicatePhase,
  movePhase,
  nextPhaseName,
  patchPhase,
  phaseLinks,
} from './ops';
import { formatPeriod } from './period';
import { PlanList } from './PlanList';

interface Props {
  project: Project;
  store: ProjectStore;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}

export function PhasesPanel({ project, store, selectedId, onSelect }: Props) {
  const { phases } = project;
  const byId = (id: string) => phases.find((p) => p.id === id);
  return (
    <PlanList
      kind="phases"
      items={phases.map((p) => ({
        id: p.id,
        name: p.name,
        note: formatPeriod(p),
        mark: (
          <span
            className={`layer-row__tag ${p.color ? '' : 'layer-row__tag--none'}`}
            style={p.color ? { background: p.color } : undefined}
          />
        ),
      }))}
      selectedId={selectedId}
      onSelect={onSelect}
      commit={(recipe) => store.commit(recipe)}
      onAdd={(id) => addPhase(id, nextPhaseName(phases))}
      onRename={(id, name) => patchPhase(id, { name })}
      onMove={movePhase}
      onDelete={deletePhase}
      deleteBody={(id) => {
        const phase = byId(id);
        return phase ? deleteBody(project, phase) : '';
      }}
      duplicate={{
        label: t('phases.duplicate'),
        hint: t('phases.duplicateHint'),
        recipe: (id, copyId) => duplicatePhase(id, copyId, copyPhaseName(phases, byId(id)?.name ?? '')),
      }}
    />
  );
}

/** Says how many things lose their link, and that they stay (choice 7). */
export function deleteBody(project: Project, phase: Phase): string {
  const n = phaseLinks(project, phase.id);
  const links = [
    n.sketches && t(n.sketches === 1 ? 'phases.links.sketch' : 'phases.links.sketches', { n: n.sketches }),
    n.tasks && t(n.tasks === 1 ? 'phases.links.task' : 'phases.links.tasks', { n: n.tasks }),
    n.entries && t(n.entries === 1 ? 'phases.links.entry' : 'phases.links.entries', { n: n.entries }),
  ].filter((x): x is string => typeof x === 'string');
  return links.length
    ? t('phases.deleteLinked', { name: phase.name, links: links.join(', ') })
    : t('phases.deleteBody', { name: phase.name });
}
