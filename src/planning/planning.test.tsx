// @vitest-environment jsdom
// Component tests for the Phases panel, the phase in Properties and the date and time fields. The
// question before deleting is a modal <dialog>, which jsdom lacks: its text is tested here, the rest
// in the e2e suite.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { PhaseDetails, SketchPhases } from './PhaseDetails';
import { deleteBody, PhasesPanel } from './PhasesPanel';

afterEach(cleanup);
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

function Planning({ store }: { store: ProjectStore }) {
  const project = useProject(store);
  const [id, setId] = useState<string | undefined>(undefined);
  const phase = project.phases.find((p) => p.id === id);
  return (
    <>
      <PhasesPanel project={project} store={store} selectedId={id} onSelect={setId} />
      {phase && <PhaseDetails key={phase.id} project={project} store={store} phase={phase} />}
      <SketchPhases project={project} store={store} sketch={project.sketches[1]!} />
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
  const el = field(name);
  fireEvent.focus(el);
  fireEvent.change(el, { target: { value: text } });
  fireEvent.blur(el);
};
const names = (store: ProjectStore) => store.getState().phases.map((p) => p.name);

describe('phases panel', () => {
  it('lists the phases with their times, and adds one and selects it', () => {
    const store = open();
    const rows = within(screen.getByRole('list', { name: 'Phases, in order' })).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual(['Fase 115-12-2026 0600 – 1700', 'Fase 2No time yet']);
    fireEvent.click(screen.getByRole('button', { name: '+ Phase' }));
    expect(names(store)).toEqual(['Fase 1', 'Fase 2', 'Phase 1']);
    expect(field('Phase name').value).toBe('Phase 1');
  });

  it('reorders with the keys and keeps the focus on the moved phase', () => {
    const store = open();
    const row = screen.getByRole('button', { name: /^Fase 1/ });
    row.focus();
    fireEvent.keyDown(row, { key: 'ArrowDown', altKey: true });
    expect(names(store)).toEqual(['Fase 2', 'Fase 1']);
    expect(document.activeElement?.textContent).toContain('Fase 1');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toContain('Fase 2');
    expect(names(store)).toEqual(['Fase 2', 'Fase 1']);
  });

  it('the question before deleting names what is linked', () => {
    const p = richProject();
    expect(deleteBody(p, p.phases[0]!)).toContain('1 sketch, 1 task, 1 milestone or event');
    p.sketches[0]!.phaseIds = [];
    expect(deleteBody(p, p.phases[1]!)).toContain('Nothing is linked to it.');
  });
});

describe('date and time fields', () => {
  const select = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

  it('a date alone gives 0000 and 2359, and the fields show it', () => {
    const store = open();
    select(/^Fase 2/);
    type('Start date', '17-12-2026');
    type('End date', '17-12-26');
    expect(field('Start time').value).toBe('0000');
    expect(field('End time').value).toBe('2359');
    expect(field('End date').value).toBe('17-12-2026');
    type('End time', '1700');
    expect(store.getState().phases[1]!.end).toBe('2026-12-17T17:00:00+01:00');
  });

  it('a time before its date waits for the date', () => {
    const store = open();
    select(/^Fase 2/);
    type('Start time', '0630');
    expect(screen.getByRole('alert').textContent).toBe('Enter a date too.');
    expect(store.canUndo()).toBe(false);
    type('Start date', '17-12-2026');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(store.getState().phases[1]!.start).toBe('2026-12-17T06:30:00+01:00');
  });

  it('text that cannot be read stays, with a message; Escape brings the old value back', () => {
    const store = open();
    select(/^Fase 1/);
    type('Start time', '2500');
    expect(field('Start time').value).toBe('2500');
    expect(screen.getByRole('alert').textContent).toContain('0000 to 2359');
    expect(store.canUndo()).toBe(false);
    act(() => field('Start time').focus());
    fireEvent.keyDown(field('Start time'), { key: 'Escape' });
    expect(field('Start time').value).toBe('0600');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('moves a whole period as one undo step: the end may follow the start', () => {
    const store = open();
    select(/^Fase 1/);
    type('Start date', '16-12-2026');
    expect(screen.getByRole('alert').textContent).toContain('The end is before the start');
    expect(store.canUndo()).toBe(false);
    type('End date', '16-12-2026');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(store.getState().phases[0]).toMatchObject({
      start: '2026-12-16T06:00:00+01:00',
      end: '2026-12-16T17:00:00+01:00',
    });
    act(() => void store.undo());
    expect(field('Start date').value).toBe('15-12-2026');
    expect(field('End date').value).toBe('15-12-2026');
    expect(store.canUndo()).toBe(false);
  });

  it('removes a start with its button', () => {
    const store = open();
    select(/^Fase 1/);
    fireEvent.click(screen.getByRole('button', { name: 'Remove the start' }));
    expect(store.getState().phases[0]!.start).toBeUndefined();
    expect(field('Start time').value).toBe('');
  });

  it('refuses the skipped hour, and says which of the repeated hour it is', () => {
    open();
    select(/^Fase 2/);
    type('Start date', '29-03-2026');
    type('Start time', '0230');
    expect(screen.getByRole('alert').textContent).toContain('does not exist');
    type('Start date', '25-10-2026');
    expect(screen.getByText(/shows this time twice/).textContent).toContain('first one');
  });
});

describe('phases and sketches', () => {
  it('links from the phase and from the sketch, and both show it', () => {
    const store = open();
    fireEvent.click(screen.getByRole('button', { name: /^Fase 2/ }));
    const inPhase = within(screen.getByRole('group', { name: 'Sketches in this phase' }));
    const ofSketch = within(screen.getByRole('group', { name: 'Phases' }));
    fireEvent.click(inPhase.getByLabelText('Kaart'));
    expect(ofSketch.getByLabelText<HTMLInputElement>('Fase 2').checked).toBe(true);
    fireEvent.click(ofSketch.getByLabelText('Fase 1'));
    expect(store.getState().sketches[1]!.phaseIds).toHaveLength(2);
    fireEvent.click(ofSketch.getByLabelText('Fase 2'));
    expect(inPhase.getByLabelText<HTMLInputElement>('Kaart').checked).toBe(false);
  });
});
