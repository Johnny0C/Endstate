// The Phases part of the left panel (phase 6, stage 6.1): the phases in their own order, with no
// maximum. Picking one shows its details in Properties. Every action is one undo step.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import type { Phase, Project } from '../model/schema';
import type { ProjectStore } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';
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

interface Props {
  project: Project;
  store: ProjectStore;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}

export function PhasesPanel({ project, store, selectedId, onSelect }: Props) {
  const { phases } = project;
  const [renaming, setRenaming] = useState<string | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Phase | undefined>(undefined);
  const [dragId, setDragId] = useState<string | undefined>(undefined);
  const [over, setOver] = useState<{ id: string; after: boolean } | undefined>(undefined);
  const listRef = useRef<HTMLUListElement>(null);
  // Moving or deleting a row drops the focus. It is put back in an effect, not a layout effect: the
  // question before deleting has to be closed first, because nothing behind it can take the focus.
  const focusNext = useRef<string | undefined>(undefined);
  const focusRow = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-row-name="${id}"]`)?.focus();
  useEffect(() => {
    if (focusNext.current === undefined) return;
    focusRow(focusNext.current);
    focusNext.current = undefined;
  });

  const index = phases.findIndex((p) => p.id === selectedId);
  const selected = phases[index];

  const add = () => {
    const id = uuidv7();
    if (store.commit(addPhase(id, nextPhaseName(phases)))) onSelect(id);
  };
  const duplicate = (phase: Phase) => {
    const id = uuidv7();
    if (store.commit(duplicatePhase(phase.id, id, copyPhaseName(phases, phase.name)))) onSelect(id);
  };
  /** One place up or down; false at the end of the list. */
  const step = (i: number, dir: -1 | 1): boolean => {
    const phase = phases[i];
    if (!phase || !phases[i + dir]) return false;
    return store.commit(movePhase(phase.id, phases[dir < 0 ? i - 1 : i + 2]?.id));
  };
  const confirmDelete = () => {
    if (toDelete) {
      const i = phases.findIndex((p) => p.id === toDelete.id);
      focusNext.current = (phases[i + 1] ?? phases[i - 1])?.id;
      store.commit(deletePhase(toDelete.id));
    }
    setToDelete(undefined);
  };

  const onRowKey = (e: KeyboardEvent, i: number) => {
    const phase = phases[i];
    if (!phase || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : undefined;
    if (dir !== undefined) {
      if (!e.altKey) {
        const next = phases[i + dir];
        if (next) focusRow(next.id);
      } else if (step(i, dir)) focusNext.current = phase.id;
    } else if (e.altKey) return;
    else if (e.key === 'F2') setRenaming(phase.id);
    else if (e.key === 'Delete') setToDelete(phase);
    else return;
    e.preventDefault();
  };

  const endDrag = () => {
    setDragId(undefined);
    setOver(undefined);
  };
  const isAfter = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };

  return (
    // data-own-keys: arrows and Delete here are for the list, not for the selected objects.
    <div className="layers" data-own-keys>
      {phases.length === 0 ? (
        <p className="panel-note">{t('phases.empty')}</p>
      ) : (
        <ul ref={listRef} className="layers__list" aria-label={t('phases.list')}>
          {phases.map((phase, i) => (
            <li
              key={phase.id}
              className={[
                'layer-row',
                selectedId === phase.id ? 'layer-row--picked layer-row--active' : '',
                dragId === phase.id ? 'layer-row--dragged' : '',
                over?.id === phase.id ? `layer-row--drop-${over.after ? 'after' : 'before'}` : '',
              ].join(' ')}
              data-phase-id={phase.id}
              draggable={renaming !== phase.id}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', phase.name); // Firefox needs data to start a drag.
                setDragId(phase.id);
              }}
              onDragEnd={endDrag}
              onDragOver={(e) => {
                if (dragId === undefined) return;
                e.preventDefault(); // Allows the drop.
                e.dataTransfer.dropEffect = 'move';
                const after = isAfter(e);
                if (over?.id !== phase.id || over.after !== after) setOver({ id: phase.id, after });
              }}
              onDrop={(e) => {
                if (dragId === undefined) return;
                e.preventDefault();
                store.commit(movePhase(dragId, isAfter(e) ? phases[i + 1]?.id : phase.id));
                endDrag();
              }}
            >
              <span
                className={`layer-row__tag ${phase.color ? '' : 'layer-row__tag--none'}`}
                style={phase.color ? { background: phase.color } : undefined}
              />
              {renaming === phase.id ? (
                <CommitField
                  className="input item-list__input"
                  label={t('phases.name')}
                  value={phase.name}
                  allowEmpty={false}
                  autoFocus
                  onCommit={(name) => store.commit(patchPhase(phase.id, { name }))}
                  onDone={() => setRenaming(undefined)}
                />
              ) : (
                <button
                  type="button"
                  className="layer-row__name plan-row"
                  data-row-name={phase.id}
                  aria-pressed={selectedId === phase.id}
                  title={t('phases.rowHint')}
                  onClick={() => onSelect(phase.id)}
                  onDoubleClick={() => setRenaming(phase.id)}
                  onKeyDown={(e) => onRowKey(e, i)}
                >
                  <span className="plan-row__name">{phase.name}</span>
                  <span className="plan-row__time">{formatPeriod(phase)}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="layers__buttons">
        <button type="button" className="btn btn--small" onClick={add}>
          {t('phases.add')}
        </button>
        {selected && (
          <>
            <button
              type="button"
              className="btn btn--small"
              title={t('phases.duplicateHint')}
              onClick={() => duplicate(selected)}
            >
              {t('phases.duplicate')}
            </button>
            <button type="button" className="btn btn--small" onClick={() => setToDelete(selected)}>
              {t('phases.delete')}
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t('phases.up')}
              title={t('phases.up')}
              disabled={index === 0}
              onClick={() => step(index, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t('phases.down')}
              title={t('phases.down')}
              disabled={index === phases.length - 1}
              onClick={() => step(index, 1)}
            >
              ↓
            </button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={toDelete !== undefined}
        title={t('phases.deleteTitle')}
        body={toDelete ? deleteBody(project, toDelete) : ''}
        confirmLabel={t('phases.delete')}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(undefined)}
      />
    </div>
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
