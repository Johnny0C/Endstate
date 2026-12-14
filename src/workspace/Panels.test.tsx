// @vitest-environment jsdom
// Component tests for the panels: the sketch list (select, rename, which sketches may be deleted)
// and Properties for a selected frame. jsdom has no modal <dialog>, so the delete confirmation
// itself is covered by the e2e suite and deleteSketch() by ops.test.ts.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../project/factory';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import type { Selection } from '../sheet/SheetView';
import { idMaker, NOW, richProject } from '../test/fixtures';
import { LeftPanelBody, RightPanelBody } from './Panels';

afterEach(cleanup);

// jsdom lacks showModal(); ConfirmDialog only calls it when opened.
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

function Left({ store, onSelect }: { store: ProjectStore; onSelect: (s: Selection) => void }) {
  const project = useProject(store);
  return <LeftPanelBody project={project} store={store} selection={null} onSelect={onSelect} />;
}
function Right({ store, selection }: { store: ProjectStore; selection: Selection }) {
  const project = useProject(store);
  return <RightPanelBody project={project} store={store} selection={selection} />;
}

describe('sketch list', () => {
  it('lists the sketches, selects one, and renames it as one undo step', () => {
    const store = createProjectStore(richProject());
    const onSelect = vi.fn();
    render(<Left store={store} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Initial situation' }));
    expect(onSelect).toHaveBeenCalledWith({ kind: 'sketch', id: store.getState().sketches[0]!.id });

    fireEvent.click(screen.getByRole('button', { name: 'Rename sketch "Initial situation"' }));
    const input = screen.getByLabelText('Sketch name');
    fireEvent.change(input, { target: { value: 'Uitgangssituatie' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(store.getState().sketches[0]!.name).toBe('Uitgangssituatie');
    act(() => void store.undo());
    expect(store.getState().sketches[0]!.name).toBe('Initial situation');
  });

  it('an empty name is refused and the old name stays', () => {
    const store = createProjectStore(richProject());
    render(<Left store={store} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename sketch "Kaart"' }));
    const input = screen.getByLabelText('Sketch name');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    expect(store.canUndo()).toBe(false);
    expect(screen.getByRole('button', { name: /^Kaart/ })).toBeTruthy();
  });

  it('a planning sheet’s sketches can be deleted; a blank canvas’s page sketch cannot', () => {
    const rich = createProjectStore(richProject());
    render(<Left store={rich} onSelect={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: /^Delete sketch/ })).toHaveLength(2);
    cleanup();

    const blank = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
      now: NOW,
      newId: idMaker(),
    });
    render(<Left store={createProjectStore(blank)} onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Sketch 1/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Delete sketch/ })).toBeNull();
  });
});

describe('properties', () => {
  it('a frame’s size typed in mm resizes the frame and its sketch; bad values are refused', () => {
    const store = createProjectStore(richProject());
    const frame = store.getState().sheet.frames[0]!;
    render(<Right store={store} selection={{ kind: 'frame', id: frame.id }} />);
    const width = screen.getByLabelText('Width (mm)');
    fireEvent.focus(width);
    fireEvent.change(width, { target: { value: '150' } });
    fireEvent.blur(width);
    const s = store.getState();
    expect(s.sheet.frames[0]!.w).toBe(150);
    expect(s.sketches.find((x) => x.id === frame.sketchId)!.widthMm).toBe(150);

    fireEvent.focus(width);
    fireEvent.change(width, { target: { value: '6000' } });
    fireEvent.blur(width);
    expect(screen.getByRole('alert').textContent).toMatch(/at most 5080 mm/);
    expect(store.getState().sheet.frames[0]!.w).toBe(150);
  });

  it('shows the layer count and base objects of the selected sketch', () => {
    const store = createProjectStore(richProject());
    const sketch = store.getState().sketches[0]!;
    render(<Right store={store} selection={{ kind: 'sketch', id: sketch.id }} />);
    expect(screen.getByTestId('layer-count').textContent).toBe('2 of 10 layers');
    expect(screen.getByText('Base level (not a layer): 2 objects')).toBeTruthy();
  });
});
