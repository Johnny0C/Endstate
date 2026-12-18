// @vitest-environment jsdom
// The timeline editor and the details of a milestone or event (stage 6.3).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSchema } from '../model/schema';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import type { Selection } from '../sheet/SheetView';
import { richProject } from '../test/fixtures';
import { EntryDetails } from './EntryDetails';
import { TimelinePanel } from './TimelinePanel';

afterEach(cleanup);
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

function Timeline({ store, onOpen = () => {} }: { store: ProjectStore; onOpen?: (id: string) => void }) {
  const project = useProject(store);
  const [selection, setSelection] = useState<Selection>(null);
  const entry = selection?.kind === 'entry' && project.timeline.entries.find((x) => x.id === selection.id);
  return (
    <>
      <TimelinePanel
        project={project}
        store={store}
        selection={selection}
        selectedSketchId={selection?.kind === 'sketch' ? selection.id : undefined}
        onSelect={setSelection}
        onOpen={onOpen}
      />
      <output data-testid="selected">{selection ? `${selection.kind}:${selection.id}` : ''}</output>
      {entry && <EntryDetails project={project} store={store} entry={entry} />}
    </>
  );
}

const item = (name: RegExp) => screen.getByRole('listitem', { name });
const selected = () => screen.getByTestId('selected').textContent;

describe('the timeline editor', () => {
  it('shows each item in its group, and lists what has no time', () => {
    const store = createProjectStore(richProject());
    render(<Timeline store={store} />);
    const group = (name: string) => within(screen.getByRole('list', { name }));
    expect(group('Phases').getAllByRole('listitem').map((x) => x.dataset.kind)).toEqual(['phase']);
    expect(group('Milestones and events').getAllByRole('listitem').map((x) => x.dataset.kind)).toEqual([
      'milestone',
      'event',
    ]);
    expect(item(/^Phase "Fase 1", 15-12-2026 0600 – 1700/)).toBeTruthy();
    expect(item(/^Milestone "Brug bereikt", 15-12-2026 1200/)).toBeTruthy();
    expect(item(/^Task "Verken route", From 15-12-2026 0700/)).toBeTruthy();
    const untimed = within(screen.getByTestId('timeline-untimed'));
    expect(untimed.getByRole('button', { name: /Phase\s*Fase 2/ })).toBeTruthy();
    // The axis is in Dutch time, with the date once per day.
    expect(screen.getByTestId('timeline-axis').textContent).toContain('15-12-2026');
  });

  it('selects an item on click and opens a sketch on double-click', () => {
    const store = createProjectStore(richProject());
    const onOpen = vi.fn();
    render(<Timeline store={store} onOpen={onOpen} />);
    const phase = store.getState().phases[0]!;
    fireEvent.click(item(/^Phase "Fase 1"/));
    expect(selected()).toBe(`phase:${phase.id}`);
    expect(item(/^Phase "Fase 1"/).getAttribute('aria-pressed')).toBe('true');
    const sketch = item(/^Sketch "Initial situation"/);
    fireEvent.click(sketch);
    expect(selected()).toBe(`sketch:${sketch.dataset.itemId}`);
    fireEvent.doubleClick(sketch);
    expect(onOpen).toHaveBeenCalledWith(sketch.dataset.itemId);
    fireEvent.click(screen.getByRole('button', { name: /Phase\s*Fase 2/ }));
    expect(selected()).toBe(`phase:${store.getState().phases[1]!.id}`);
  });

  it('zooms with the buttons and keys, and "Show all" goes back to everything', () => {
    const store = createProjectStore(richProject());
    render(<Timeline store={store} />);
    const plot = screen.getByTestId('timeline-plot');
    const zoom = () => Number(plot.dataset.msPerPx);
    const all = zoom();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in on the timeline' }));
    expect(zoom()).toBeCloseTo(all / 2);
    fireEvent.keyDown(plot, { key: '-' });
    fireEvent.keyDown(plot, { key: '-' });
    expect(zoom()).toBeCloseTo(all * 2);
    const start = Number(plot.dataset.start);
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(Number(plot.dataset.start)).toBeGreaterThan(start);
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(zoom()).toBeCloseTo(all);
  });

  it('adds a milestone and an event, selected, with their details', () => {
    const store = createProjectStore(richProject());
    render(<Timeline store={store} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Milestone' }));
    const added = store.getState().timeline.entries[2]!;
    expect(added).toMatchObject({ kind: 'milestone', label: 'Milestone 1' });
    expect(selected()).toBe(`entry:${added.id}`);
    const details = within(screen.getByTestId('entry-details'));
    // A milestone has one time and no end.
    expect(details.getByLabelText('Date')).toBeTruthy();
    expect(details.queryByLabelText('End date')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ Event' }));
    expect(store.getState().timeline.entries[3]).toMatchObject({ kind: 'event', label: 'Event 1' });
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);
  });
});

describe('the details of a milestone or event', () => {
  const setup = () => {
    const store = createProjectStore(richProject());
    render(<Timeline store={store} />);
    fireEvent.click(item(/^Event "Vuursteun"/));
    const details = within(screen.getByTestId('entry-details'));
    const entry = () => store.getState().timeline.entries[1]!;
    return { store, details, entry };
  };
  const type = (field: HTMLElement, text: string) => {
    fireEvent.change(field, { target: { value: text } });
    fireEvent.blur(field);
  };

  it('renames, retimes and links an event', () => {
    const { store, details, entry } = setup();
    type(details.getByLabelText('Name'), 'Artillerie');
    expect(entry().label).toBe('Artillerie');
    type(details.getByLabelText('End time'), '1600');
    expect(entry().end).toBe('2026-12-15T16:00:00+01:00');
    fireEvent.change(details.getByLabelText('Phase'), { target: { value: store.getState().phases[0]!.id } });
    expect(entry().phaseId).toBe(store.getState().phases[0]!.id);
    expect(details.queryByTestId('entry-outside')).toBeNull();
    type(details.getByLabelText('End time'), '1800');
    expect(details.getByTestId('entry-outside').textContent).toContain('Fase 1');
  });

  it('never empties the time, and turning it into a milestone drops the end', () => {
    const { details, entry } = setup();
    expect(details.queryByRole('button', { name: 'Remove the start' })).toBeNull();
    type(details.getByLabelText('Start date'), '');
    expect(details.getByRole('alert').textContent).toContain('needs a date');
    expect(entry().time).toBe('2026-12-15T13:00:00+01:00');
    fireEvent.click(details.getByLabelText('Milestone (one moment)'));
    expect(entry()).not.toHaveProperty('end');
    expect(entry().kind).toBe('milestone');
  });

  it('deletes after a question, and undo brings it back', () => {
    const { store, details } = setup();
    fireEvent.click(details.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.textContent).toContain('Vuursteun');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete', hidden: true }));
    expect(store.getState().timeline.entries.map((x) => x.label)).toEqual(['Brug bereikt']);
    act(() => store.undo());
    expect(store.getState().timeline.entries).toHaveLength(2);
  });
});
