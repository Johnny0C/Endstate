// @vitest-environment jsdom
// Tasks (stage 6.2): the changes, the panel, the details in Properties and the table on the sheet.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSchema } from '../model/schema';
import { blocksOf } from '../model/template';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { TaskTable } from '../sheet/TaskTable';
import { richProject } from '../test/fixtures';
import { addTask, deletePhase, deleteTask, moveTask, nextTaskName, patchTask } from './ops';
import { outsidePeriod } from './period';
import { TaskDetails } from './TaskDetails';
import { TasksPanel } from './TasksPanel';

afterEach(cleanup);
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

const NEW = '0193c5a0-0000-7000-8000-000000000001';
const names = (store: ProjectStore) => store.getState().tasks.map((x) => x.name);
const valid = (store: ProjectStore) => ProjectSchema.safeParse(store.getState()).success;

describe('changes to tasks', () => {
  it('adds, changes and deletes; an emptied field is removed', () => {
    const store = createProjectStore(richProject());
    expect(nextTaskName([{ name: 'Task 1' }])).toBe('Task 2');
    store.commit(addTask(NEW, 'Task 1'));
    store.commit(patchTask(NEW, { responsible: 'B-Cie', description: 'Snel' }));
    expect(store.getState().tasks[1]).toEqual({ id: NEW, name: 'Task 1', responsible: 'B-Cie', description: 'Snel' });
    store.commit(patchTask(NEW, { responsible: '', description: '' }));
    expect(store.getState().tasks[1]).toStrictEqual({ id: NEW, name: 'Task 1' });
    expect(store.commit(patchTask(NEW, { responsible: '' }))).toBe(false);
    store.commit(deleteTask(NEW));
    expect(names(store)).toEqual(['Verken route']);
    expect(valid(store)).toBe(true);
  });

  it('refuses an end before the start, and a link to what does not exist', () => {
    const store = createProjectStore(richProject());
    const { id } = store.getState().tasks[0]!;
    expect(store.commit(patchTask(id, { end: '2026-12-14T00:00:00+01:00' }))).toBe(false);
    expect(store.commit(patchTask(id, { sketchId: NEW }))).toBe(false);
    expect(store.commit(patchTask(id, { phaseId: NEW }))).toBe(false);
    store.commit(patchTask(id, { sketchId: undefined, phaseId: undefined }));
    expect(store.getState().tasks[0]).not.toHaveProperty('phaseId');
    expect(valid(store)).toBe(true);
  });

  it('moves a task; a move to the same place is no undo step', () => {
    const store = createProjectStore(richProject());
    const { id } = store.getState().tasks[0]!;
    store.commit(addTask(NEW, 'Tweede'));
    store.commit(moveTask(NEW, id));
    expect(names(store)).toEqual(['Tweede', 'Verken route']);
    expect(store.commit(moveTask(NEW, id))).toBe(false);
    store.commit(moveTask(NEW, undefined));
    expect(names(store)).toEqual(['Verken route', 'Tweede']);
  });

  it('knows when a task is outside its phase; an open end sets no limit', () => {
    const phase = { start: '2026-12-15T06:00:00+01:00', end: '2026-12-15T17:00:00+01:00' };
    expect(outsidePeriod(phase, phase)).toBe(false);
    expect(outsidePeriod({ start: '2026-12-15T05:59:00+01:00' }, phase)).toBe(true);
    expect(outsidePeriod({ end: '2026-12-15T17:01:00+01:00' }, phase)).toBe(true);
    expect(outsidePeriod({ end: '2026-12-15T17:01:00+01:00' }, { start: phase.start })).toBe(false);
    expect(outsidePeriod({}, phase)).toBe(false);
  });
});

function Planning({ store }: { store: ProjectStore }) {
  const project = useProject(store);
  const [id, setId] = useState<string | undefined>(undefined);
  const task = project.tasks.find((x) => x.id === id);
  const block = blocksOf(project.sheet.template).find((b) => b.kind === 'tasks')!;
  return (
    <>
      <TasksPanel project={project} store={store} selectedId={id} onSelect={setId} />
      {task && <TaskDetails key={task.id} project={project} store={store} task={task} />}
      <TaskTable
        project={project}
        block={block}
        rect={{ x: 8, y: 100, w: 281, h: 30 }}
        label="Opgedragen deeltaken"
        scale={2}
        selectedId={id}
        onSelect={setId}
      />
    </>
  );
}
const open = () => {
  const store = createProjectStore(richProject());
  render(<Planning store={store} />);
  return store;
};
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, text: string) => {
  fireEvent.focus(field(name));
  fireEvent.change(field(name), { target: { value: text } });
  fireEvent.blur(field(name));
};
const pick = (name: string, option: string) => {
  const value = within(field(name)).getByRole<HTMLOptionElement>('option', { name: option }).value;
  fireEvent.change(field(name), { target: { value } });
};
const rows = () =>
  within(screen.getByRole('table', { name: 'Opgedragen deeltaken' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent?.replaceAll(' ', ' ')));

describe('the Tasks panel, the details and the table', () => {
  it('a new task is selected, and what is filled in shows in the panel and in the table', () => {
    const store = open();
    fireEvent.click(screen.getByRole('button', { name: '+ Task' }));
    type('Task name', 'Beveilig brug');
    type('Unit or person', 'B-Cie');
    type('Start date', '15-12-2026');
    type('Start time', '0800');
    pick('Phase', 'Fase 2');
    pick('Sketch', 'Kaart');
    expect(rows()).toEqual([
      ['1', 'Verken route', 'A-Cie', '15-12-2026 0700 –', 'Fase 1'],
      ['2', 'Beveilig brug', 'B-Cie', '15-12-2026 0800 –', 'Fase 2'],
    ]);
    expect(screen.getByRole('button', { name: /Beveilig brug/ }).textContent).toContain('B-Cie · From 15-12-2026 0800');
    expect(store.getState().tasks[1]!.sketchId).toBe(store.getState().sketches[1]!.id);
    expect(valid(store)).toBe(true);
    pick('Phase', 'None');
    expect(store.getState().tasks[1]).not.toHaveProperty('phaseId');
  });

  it('a row of the table selects its task, with the pointer and with Enter', () => {
    open();
    const row = screen.getByRole('row', { name: /Verken route/ });
    fireEvent.pointerDown(row, { button: 0 });
    expect(field('Task name').value).toBe('Verken route');
    expect(screen.getByRole('row', { name: /Verken route/ }).getAttribute('aria-selected')).toBe('true');
    cleanup();
    open();
    fireEvent.keyDown(screen.getByRole('row', { name: /Verken route/ }), { key: 'Enter' });
    expect(field('Task name').value).toBe('Verken route');
  });

  it('says that a task is outside its phase, and stores it anyway', () => {
    const store = open();
    fireEvent.click(screen.getByRole('button', { name: /Verken route/ }));
    expect(screen.queryByTestId('task-outside')).toBeNull();
    type('End date', '16-12-2026');
    expect(screen.getByTestId('task-outside').textContent).toContain('"Fase 1"');
    expect(store.getState().tasks[0]!.end).toBe('2026-12-16T23:59:00+01:00');
  });

  it('deleting the phase empties its cell and keeps the task', () => {
    const store = open();
    act(() => void store.commit(deletePhase(store.getState().phases[0]!.id)));
    expect(rows()).toEqual([['1', 'Verken route', 'A-Cie', '15-12-2026 0700 –', '']]);
  });

  it('reordering changes the numbers in both', () => {
    const store = open();
    fireEvent.click(screen.getByRole('button', { name: '+ Task' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move task up' }));
    expect(names(store)).toEqual(['Task 1', 'Verken route']);
    expect(rows().map((r) => r.slice(0, 2))).toEqual([
      ['1', 'Task 1'],
      ['2', 'Verken route'],
    ]);
  });

  it('marks how many tasks do not fit', () => {
    const store = open();
    act(() => {
      for (let i = 0; i < 12; i++) store.commit(addTask(NEW.slice(0, -2) + String(10 + i), `Taak ${i}`));
    });
    const missing = 13 - rows().length;
    expect(missing).toBeGreaterThan(0);
    expect(screen.getByTestId('tasks-missing').textContent).toBe(`${missing} tasks do not fit`);
  });
});
