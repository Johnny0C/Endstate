// The list of phases or tasks in the left panel (phase 6): in their own order, with no maximum. Picking
// one shows its details in Properties. Every action is one undo step.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import type { Recipe } from '../project/store';
import { CommitField } from '../shell/CommitField';
import { ConfirmDialog } from '../shell/ConfirmDialog';

export interface PlanItem {
  id: string;
  name: string;
  /** In front of the name: the colour of a phase, the number of a task. */
  mark: ReactNode;
  /** The small line below the name. */
  note: string;
}

interface Props {
  /** Also the first part of the keys of its texts. */
  kind: 'phases' | 'tasks';
  items: readonly PlanItem[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** Stores a change as one undo step; false when nothing changed. */
  commit: (recipe: Recipe) => boolean;
  onAdd: (id: string) => Recipe;
  onRename: (id: string, name: string) => Recipe;
  /** Puts an item before another one, or at the end. */
  onMove: (id: string, beforeId: string | undefined) => Recipe;
  onDelete: (id: string) => Recipe;
  /** The question before deleting. */
  deleteBody: (id: string) => string;
  /** Left out where copying is not offered. */
  duplicate?: { label: string; hint: string; recipe: (id: string, copyId: string) => Recipe };
}

export function PlanList({
  kind,
  items,
  selectedId,
  onSelect,
  commit,
  onAdd,
  onRename,
  onMove,
  onDelete,
  deleteBody,
  duplicate,
}: Props) {
  const [renaming, setRenaming] = useState<string | undefined>(undefined);
  const [toDelete, setToDelete] = useState<PlanItem | undefined>(undefined);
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

  const index = items.findIndex((x) => x.id === selectedId);
  const selected = items[index];

  const add = () => {
    const id = uuidv7();
    if (commit(onAdd(id))) onSelect(id);
  };
  const copy = (of: string) => {
    const id = uuidv7();
    if (duplicate && commit(duplicate.recipe(of, id))) onSelect(id);
  };
  /** One place up or down; false at the end of the list. */
  const step = (i: number, dir: -1 | 1): boolean => {
    const item = items[i];
    if (!item || !items[i + dir]) return false;
    return commit(onMove(item.id, items[dir < 0 ? i - 1 : i + 2]?.id));
  };
  const confirmDelete = () => {
    if (toDelete) {
      const i = items.findIndex((x) => x.id === toDelete.id);
      focusNext.current = (items[i + 1] ?? items[i - 1])?.id;
      commit(onDelete(toDelete.id));
    }
    setToDelete(undefined);
  };

  const onRowKey = (e: KeyboardEvent, i: number) => {
    const item = items[i];
    if (!item || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : undefined;
    if (dir !== undefined) {
      if (!e.altKey) {
        const next = items[i + dir];
        if (next) focusRow(next.id);
      } else if (step(i, dir)) focusNext.current = item.id;
    } else if (e.altKey) return;
    else if (e.key === 'F2') setRenaming(item.id);
    else if (e.key === 'Delete') setToDelete(item);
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
      {items.length === 0 ? (
        <p className="panel-note">{t(`${kind}.empty`)}</p>
      ) : (
        <ul ref={listRef} className="layers__list" aria-label={t(`${kind}.list`)}>
          {items.map((item, i) => (
            <li
              key={item.id}
              className={[
                'layer-row',
                selectedId === item.id ? 'layer-row--picked layer-row--active' : '',
                dragId === item.id ? 'layer-row--dragged' : '',
                over?.id === item.id ? `layer-row--drop-${over.after ? 'after' : 'before'}` : '',
              ].join(' ')}
              data-plan-id={item.id}
              draggable={renaming !== item.id}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.name); // Firefox needs data to start a drag.
                setDragId(item.id);
              }}
              onDragEnd={endDrag}
              onDragOver={(e) => {
                if (dragId === undefined) return;
                e.preventDefault(); // Allows the drop.
                e.dataTransfer.dropEffect = 'move';
                const after = isAfter(e);
                if (over?.id !== item.id || over.after !== after) setOver({ id: item.id, after });
              }}
              onDrop={(e) => {
                if (dragId === undefined) return;
                e.preventDefault();
                commit(onMove(dragId, isAfter(e) ? items[i + 1]?.id : item.id));
                endDrag();
              }}
            >
              {item.mark}
              {renaming === item.id ? (
                <CommitField
                  className="input item-list__input"
                  label={t(`${kind}.name`)}
                  value={item.name}
                  allowEmpty={false}
                  autoFocus
                  onCommit={(name) => commit(onRename(item.id, name))}
                  onDone={() => setRenaming(undefined)}
                />
              ) : (
                <button
                  type="button"
                  className="layer-row__name plan-row"
                  data-row-name={item.id}
                  aria-pressed={selectedId === item.id}
                  title={t(`${kind}.rowHint`)}
                  onClick={() => onSelect(item.id)}
                  onDoubleClick={() => setRenaming(item.id)}
                  onKeyDown={(e) => onRowKey(e, i)}
                >
                  <span className="plan-row__name">{item.name}</span>
                  <span className="plan-row__time">{item.note}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="layers__buttons">
        <button type="button" className="btn btn--small" onClick={add}>
          {t(`${kind}.add`)}
        </button>
        {selected && (
          <>
            {duplicate && (
              <button
                type="button"
                className="btn btn--small"
                title={duplicate.hint}
                onClick={() => copy(selected.id)}
              >
                {duplicate.label}
              </button>
            )}
            <button type="button" className="btn btn--small" onClick={() => setToDelete(selected)}>
              {t(`${kind}.delete`)}
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t(`${kind}.up`)}
              title={t(`${kind}.up`)}
              disabled={index === 0}
              onClick={() => step(index, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn--small"
              aria-label={t(`${kind}.down`)}
              title={t(`${kind}.down`)}
              disabled={index === items.length - 1}
              onClick={() => step(index, 1)}
            >
              ↓
            </button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={toDelete !== undefined}
        title={t(`${kind}.deleteTitle`)}
        body={toDelete ? deleteBody(toDelete.id) : ''}
        confirmLabel={t(`${kind}.delete`)}
        cancelLabel={t('home.delete.cancel')}
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(undefined)}
      />
    </div>
  );
}
