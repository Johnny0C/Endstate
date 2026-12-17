// @vitest-environment jsdom
// Component tests for the panels: the sketch list (select, rename, open, which sketches may be
// deleted, new frames and the whole-page sketch) and Properties for a selected frame. jsdom has no modal <dialog>, so the delete confirmation
// itself is covered by the e2e suite and deleteSketch() by ops.test.ts.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../project/factory';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import type { Selection } from '../sheet/SheetView';
import { idMaker, NOW, richProject } from '../test/fixtures';
import { LeftPanelBody, RightPanelBody, ToolsPanelBody } from './Panels';

afterEach(cleanup);

// jsdom lacks showModal(); ConfirmDialog only calls it when opened.
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

function Left({
  store,
  onSelect,
  onOpen = vi.fn(),
}: {
  store: ProjectStore;
  onSelect: (s: Selection) => void;
  onOpen?: (id: string) => void;
}) {
  const project = useProject(store);
  return (
    <LeftPanelBody project={project} store={store} selection={null} onSelect={onSelect} onOpen={onOpen} />
  );
}
function Right({
  store,
  selection,
  onOpen,
  onDuplicate,
}: {
  store: ProjectStore;
  selection: Selection;
  onOpen?: (id: string) => void;
  onDuplicate?: (id: string) => void;
}) {
  const project = useProject(store);
  return (
    <RightPanelBody
      project={project}
      store={store}
      selection={selection}
      onOpen={onOpen}
      onDuplicate={onDuplicate}
      activeLayerOf={() => undefined}
      onActiveLayer={vi.fn()}
    />
  );
}
const a4 = { kind: 'iso', size: 'A4', orientation: 'portrait' } as const;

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

describe('frames and the whole-page sketch', () => {
  it('"+ New sketch" adds a frame with its own sketch, selects it, and undoes in one step', () => {
    const store = createProjectStore(createProject({ mode: 'planningSheet', paper: a4 }));
    const onSelect = vi.fn();
    render(<Left store={store} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: '+ New sketch' }));
    fireEvent.click(screen.getByRole('button', { name: '+ New sketch' }));
    const s = store.getState();
    expect(s.sketches.map((x) => x.name)).toEqual(['Sketch 1', 'Sketch 2']);
    expect(s.sheet.frames).toHaveLength(2);
    expect(s.sheet.frames[1]!.x).toBeGreaterThan(s.sheet.frames[0]!.x);
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'frame', id: s.sheet.frames[1]!.id });
    act(() => void store.undo());
    expect(store.getState().sketches).toHaveLength(1);
  });

  it('a whole-page sketch can be added once; then the button offers to remove it', () => {
    const store = createProjectStore(createProject({ mode: 'planningSheet', paper: a4 }));
    render(<Left store={store} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Whole-page sketch' }));
    expect(store.getState().sheet.pageSketch).toBeDefined();
    expect(screen.queryByRole('button', { name: '+ Whole-page sketch' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove whole-page sketch' })).toBeTruthy();
  });

  it('a blank canvas adds frames (decision 21) but has no whole-page sketch controls', () => {
    const store = createProjectStore(createProject({ mode: 'blankCanvas', paper: a4 }));
    render(<Left store={store} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '+ New sketch' }));
    expect(store.getState().sheet.frames).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Whole-page sketch/i })).toBeNull();
  });

  it('Open in the list and in Properties opens that sketch', () => {
    const store = createProjectStore(richProject());
    const sketch = store.getState().sketches[0]!;
    const onOpen = vi.fn();
    render(<Left store={store} onSelect={vi.fn()} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sketch "Initial situation" full-size' }));
    expect(onOpen).toHaveBeenCalledWith(sketch.id);
    cleanup();
    const frame = store.getState().sheet.frames[0]!;
    render(<Right store={store} selection={{ kind: 'frame', id: frame.id }} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open full-size' }));
    expect(onOpen).toHaveBeenLastCalledWith(sketch.id);
  });

  it('a frame that does not fit the sketch area is flagged, in Properties and in the list', () => {
    const store = createProjectStore(richProject());
    const frame = store.getState().sheet.frames[0]!;
    render(<Right store={store} selection={{ kind: 'frame', id: frame.id }} />);
    expect(screen.queryByTestId('frame-clipped')).toBeNull();
    const x = screen.getByLabelText('X (mm)');
    fireEvent.focus(x);
    fireEvent.change(x, { target: { value: '-20' } });
    fireEvent.blur(x);
    expect(screen.getByTestId('frame-clipped').textContent).toMatch(/does not fit/);
    cleanup();
    render(<Left store={store} onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Initial situation.*clipped$/ })).toBeTruthy();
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
    expect(screen.getByTestId('base-row').textContent).toBe('Base level2 objects');
  });
});

describe('Tools panel', () => {
  it('shows the 11 tools with their keys; the picked one is pressed; a refusal is shown', () => {
    const onTool = vi.fn();
    const { rerender } = render(<ToolsPanelBody tool="select" onTool={onTool} />);
    const bar = screen.getByRole('toolbar', { name: 'Drawing tools' });
    expect(bar.querySelectorAll('button')).toHaveLength(11);
    fireEvent.click(screen.getByRole('button', { name: /Rectangle/ }));
    expect(onTool).toHaveBeenCalledWith('rect');
    rerender(<ToolsPanelBody tool="rect" onTool={onTool} />);
    expect(screen.getByRole('button', { name: /Rectangle/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('tool-hint')).toBeNull();
    rerender(<ToolsPanelBody tool="rect" onTool={onTool} message="The active layer is locked." />);
    expect(screen.getByTestId('tool-hint').textContent).toBe('The active layer is locked.');
  });

  it('explains a tool in a card while the pointer rests on it, until it leaves or presses', () => {
    vi.useFakeTimers();
    try {
      render(<ToolsPanelBody tool="rect" onTool={vi.fn()} idle />);
      const rect = screen.getByRole('button', { name: /Rectangle/ });
      fireEvent.pointerEnter(rect);
      expect(screen.queryByTestId('hover-help')).toBeNull();
      act(() => void vi.advanceTimersByTime(400));
      const card = screen.getByRole('tooltip');
      expect(card.textContent).toContain('Shift makes a square');
      expect(card.textContent).toContain('Properties sets the style');
      expect(rect.getAttribute('aria-describedby')).toBe(card.id);
      fireEvent.pointerLeave(rect);
      expect(screen.queryByTestId('hover-help')).toBeNull();

      const select = screen.getByRole('button', { name: /Select/ });
      fireEvent.pointerEnter(select);
      act(() => void vi.advanceTimersByTime(400));
      expect(screen.getByRole('tooltip').textContent).toContain('Double-click a sketch');
      fireEvent.pointerDown(select);
      expect(screen.queryByTestId('hover-help')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('on the sheet: shows which sketch is being edited, with a way out', () => {
    const onDone = vi.fn();
    const { rerender } = render(<ToolsPanelBody tool="select" onTool={vi.fn()} idle />);
    expect(screen.queryByTestId('tool-hint')).toBeNull();
    expect(screen.queryByTestId('selection-count')).toBeNull();
    rerender(<ToolsPanelBody tool="select" onTool={vi.fn()} editing={{ name: 'Sketch 1', onDone }} />);
    expect(screen.getByTestId('editing-sketch').textContent).toContain('Editing "Sketch 1" on the sheet.');
    expect(screen.getByTestId('selection-count').textContent).toBe('Nothing selected.');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledOnce();
  });
});

describe('duplicating a sketch', () => {
  it('is offered for a frame and for a sketch, and only where a copy can be placed', () => {
    const store = createProjectStore(richProject());
    const p = store.getState();
    const onDuplicate = vi.fn();
    const frame = p.sheet.frames[0]!;
    render(<Right store={store} selection={{ kind: 'frame', id: frame.id }} onDuplicate={onDuplicate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate sketch' }));
    expect(onDuplicate).toHaveBeenLastCalledWith(frame.sketchId);
    cleanup();
    const pageId = p.sheet.pageSketch!.sketchId;
    render(<Right store={store} selection={{ kind: 'sketch', id: pageId }} onDuplicate={onDuplicate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate sketch' }));
    expect(onDuplicate).toHaveBeenLastCalledWith(pageId);
    cleanup();
    render(<Right store={store} selection={{ kind: 'sketch', id: pageId }} />);
    expect(screen.queryByRole('button', { name: 'Duplicate sketch' })).toBeNull();
  });
});
