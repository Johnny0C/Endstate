// @vitest-environment jsdom
// Component tests for the Layers panel. Dragging with the mouse and the real modal dialog are
// covered by the e2e suite.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { LayersPanel } from './LayersPanel';

afterEach(cleanup);
// jsdom lacks the modal dialog methods.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
  });
});

function Panel({ store, selectedIds = [] }: { store: ProjectStore; selectedIds?: string[] }) {
  const sketch = useProject(store).sketches[0]!;
  const [active, setActive] = useState<string | undefined>(undefined);
  return (
    <LayersPanel
      sketch={sketch}
      store={store}
      activeLayerId={active}
      onActiveLayer={setActive}
      selectedIds={selectedIds}
    />
  );
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const rowName = (text: string) => screen.getByText(text).closest('button')!;
const names = () =>
  [...screen.getByRole('list').querySelectorAll('.layer-row__text')].map((e) => e.textContent);

describe('Layers panel', () => {
  it('lists the tree with the base level last; a new layer becomes the active one', () => {
    const store = createProjectStore(richProject());
    render(<Panel store={store} />);
    expect(names()).toEqual(['Eigen troepen', 'Eenheden', 'Notities', 'Base level']);
    expect(screen.getByTestId('base-row').textContent).toContain('2 objects');
    expect(screen.getByTestId('layer-target').textContent).toBe('New objects go to: Base level');
    fireEvent.click(rowName('Notities'));
    fireEvent.click(button('+ Layer'));
    expect(names()).toEqual(['Eigen troepen', 'Eenheden', 'Layer 3', 'Notities', 'Base level']);
    expect(screen.getByTestId('layer-target').textContent).toBe('New objects go to: Layer 3');
    act(() => void store.undo());
    expect(names()).toHaveLength(4);
  });

  it('says so when the limit is reached, and adds nothing', () => {
    const store = createProjectStore(richProject());
    render(<Panel store={store} />);
    for (let i = 0; i < 8; i++) fireEvent.click(button('+ Layer'));
    expect(screen.getByTestId('layer-count').textContent).toBe('10 of 10 layers');
    expect(screen.queryByTestId('layer-limit')).toBeNull();
    fireEvent.click(button('Duplicate'));
    expect(screen.getByRole('alert').textContent).toMatch(/maximum of 10 layers/);
    expect(screen.getByTestId('layer-count').textContent).toBe('10 of 10 layers');
    act(() => void store.undo());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keys: Alt+arrows move a row and keep its focus, F2 renames, Delete asks first', () => {
    const store = createProjectStore(richProject());
    render(<Panel store={store} />);
    rowName('Notities').focus();
    fireEvent.keyDown(rowName('Notities'), { key: 'ArrowUp', altKey: true });
    expect(names()).toEqual(['Eigen troepen', 'Eenheden', 'Notities', 'Base level']);
    expect(rowName('Notities').closest('li')!.dataset.depth).toBe('1');
    expect(document.activeElement).toBe(rowName('Notities'));
    fireEvent.keyDown(rowName('Notities'), { key: 'F2' });
    const input = screen.getByLabelText('Name');
    fireEvent.change(input, { target: { value: 'Aantekeningen' } });
    fireEvent.blur(input);
    expect(names()).toContain('Aantekeningen');
    fireEvent.keyDown(rowName('Eigen troepen'), { key: 'Delete' });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('layers: 2, objects: 3');
    expect(names()).toHaveLength(4);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(names()).toEqual(['Base level']);
    expect(store.getState().sketches[0]!.objects).toHaveLength(2);
  });

  it('transparency is one undo step per drag; the colour tag shows on the row', () => {
    const store = createProjectStore(richProject());
    render(<Panel store={store} />);
    fireEvent.click(rowName('Notities'));
    const slider = screen.getByLabelText('Notities transparency') as HTMLInputElement;
    expect(slider.value).toBe('40');
    const layer = () => store.getState().sketches[0]!.layerTree[1]!;
    fireEvent.input(slider, { target: { value: '60' } });
    fireEvent.input(slider, { target: { value: '70' } });
    act(() => void slider.dispatchEvent(new Event('change', { bubbles: true })));
    expect(layer()).toMatchObject({ opacity: 0.3 });
    act(() => void store.undo());
    expect(layer()).toMatchObject({ opacity: 0.6 });
    fireEvent.click(button('Colour tag: Red'));
    expect(screen.getAllByTestId('layer-tag').map((e) => e.dataset.color)).toEqual([undefined, '#D00000']);
  });

  it('moves the selected objects to a layer; locked layers cannot be picked', () => {
    const store = createProjectStore(richProject());
    const ids = store.getState().sketches[0]!.objects.filter((o) => o.layerId === undefined).map((o) => o.id);
    render(<Panel store={store} selectedIds={ids} />);
    fireEvent.click(button('Lock "Eigen troepen"'));
    const select = screen.getByTestId('move-to-layer') as HTMLSelectElement;
    expect([...select.options].map((o) => [o.text, o.disabled])).toEqual([
      ['Eenheden (locked)', true],
      ['Notities', false],
      ['Base level', false],
    ]);
    expect(select.value).toBe('base');
    fireEvent.change(select, { target: { value: select.options[1]!.value } });
    expect(screen.getByTestId('base-row').textContent).toContain('0 objects');
  });
});
