// @vitest-environment jsdom
// Component tests for the favourites in the symbol library (plan 4, stage 4.6).
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { addObjects, symbolObject, type NewSymbol } from '../canvas/objectOps';
import { createProjectStore, useProject } from '../project/store';
import { getDb } from '../storage/db';
import { addFavorite, listFavorites } from '../storage/favorites';
import { plainSidc } from '../symbols/sidc';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { SymbolDetails } from './SymbolDetails';
import { richProject } from '../test/fixtures';
import { DEFAULT_SYMBOL, INITIAL_LIBRARY_VIEW, SymbolPicker } from './SymbolPicker';

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  return loadSymbolEngine();
});
beforeEach(async () => {
  await getDb().favorites.clear();
  symbol = DEFAULT_SYMBOL;
});
afterEach(cleanup);

let symbol: NewSymbol = DEFAULT_SYMBOL;
const onPlacing = vi.fn();
function Library() {
  const [s, set] = useState(DEFAULT_SYMBOL);
  const [view, onView] = useState(INITIAL_LIBRARY_VIEW);
  return (
    <SymbolPicker
      symbol={s}
      onSymbol={(next) => {
        symbol = next;
        set(next);
      }}
      view={view}
      onView={onView}
      placing={false}
      onPlacing={onPlacing}
      onDragStart={vi.fn()}
      onDragEnd={vi.fn()}
    />
  );
}

const rows = () => screen.queryAllByTestId('favorite');
const names = () => rows().map((r) => r.querySelector('.lib-tile__name')!.textContent);
const button = (name: string) => screen.getByRole('button', { name });
const hasRows = (...expected: string[]) => waitFor(() => expect(names()).toEqual(expected));
const company: NewSymbol = {
  config: { sidc: { ...plainSidc('10', '121102'), amplifier: '15' }, modifiers: { T: 'A/11' } },
  sizeMm: 14,
};

it('saves the filled-in symbol under a name, and brings all of it back later', async () => {
  render(<Library />);
  await screen.findByText(/No favourites yet/);
  fireEvent.change(screen.getByLabelText('Echelon or mobility'), { target: { value: '16' } });
  const saved = symbol;
  fireEvent.click(button('Save as favourite'));
  const name = screen.getByLabelText('Name of the favourite');
  expect((name as HTMLInputElement).value).toBe('Infantry');
  fireEvent.change(name, { target: { value: ' My battalion ' } });
  fireEvent.click(button('Save'));
  await hasRows('My battalion');
  expect(screen.getByText('Saved in the favourites as "My battalion".')).toBeTruthy();
  expect(rows()[0]!.getAttribute('aria-pressed')).toBe('true');

  fireEvent.click(button('Clear all fields'));
  expect(rows()[0]!.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(rows()[0]!);
  expect(symbol).toEqual(saved);
  fireEvent.doubleClick(rows()[0]!);
  expect(onPlacing).toHaveBeenCalledWith(true);
});

it('Cancel saves nothing, and an empty name cannot be saved', async () => {
  render(<Library />);
  fireEvent.click(button('Save as favourite'));
  fireEvent.change(screen.getByLabelText('Name of the favourite'), { target: { value: ' ' } });
  expect((button('Save') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(screen.getByRole('form')).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('form')).toBeNull();
  expect(await getDb().favorites.count()).toBe(0);
});

it('saves a symbol that is already on a sketch, with its designation, echelon and size', async () => {
  const store = createProjectStore(richProject());
  const sketchId = store.getState().sketches[0]!.id;
  const heading = { config: { sidc: plainSidc('25', '160200'), modifiers: {} }, sizeMm: 10 };
  const placed = [company, heading].map((s) => symbolObject(s, { x: 10, y: 10 }, undefined));
  store.commit(addObjects(sketchId, placed));
  function Details({ ids }: { ids: string[] }) {
    const sketch = useProject(store).sketches.find((s) => s.id === sketchId);
    return <SymbolDetails store={store} sketch={sketch} selectedIds={ids} />;
  }
  const [first, second] = placed.map((o) => o.id) as [string, string];
  const { rerender } = render(<Details ids={[first]} />);
  fireEvent.click(button('Save as favourite'));
  const name = screen.getByLabelText('Name of the favourite') as HTMLInputElement;
  expect(name.value).toMatch(/A\/11$/);
  fireEvent.click(button('Save'));
  await screen.findByText(/Saved in the favourites as/);
  expect((await listFavorites(getDb())).map((f) => f.symbol)).toEqual([company]);
  // One that breaks a rule cannot be saved; several at once have no button.
  rerender(<Details ids={[second]} />);
  expect((button('Save as favourite') as HTMLButtonElement).disabled).toBe(true);
  rerender(<Details ids={[first, second]} />);
  expect(screen.queryByRole('button', { name: 'Save as favourite' })).toBeNull();
});

it('renames, reorders and deletes', async () => {
  for (const n of ['a', 'b', 'c']) await addFavorite(getDb(), n, company);
  render(<Library />);
  await hasRows('a', 'b', 'c');
  fireEvent.click(rows()[2]!);
  expect((button('Move down') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(button('Move up'));
  await hasRows('a', 'c', 'b');
  fireEvent.keyDown(rows()[0]!, { key: 'ArrowDown', altKey: true });
  await hasRows('c', 'a', 'b');
  fireEvent.keyDown(rows()[0]!, { key: 'F2' });
  const field = screen.getByLabelText('Name of the favourite');
  fireEvent.change(field, { target: { value: 'C' } });
  fireEvent.blur(field);
  await hasRows('C', 'a', 'b');
  fireEvent.keyDown(rows()[1]!, { key: 'Delete' });
  const dialog = document.querySelector<HTMLElement>('dialog[open]')!;
  expect(dialog.textContent).toContain('"a" will be deleted');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await hasRows('C', 'b');
});

it('one that is not valid, or damaged, says why and cannot be picked or dragged, only deleted', async () => {
  const heading = { config: { sidc: plainSidc('25', '160200'), modifiers: {} }, sizeMm: 10 };
  await addFavorite(getDb(), 'Old outpost', heading);
  await getDb().favorites.add({ id: 'x', name: 'Broken', order: 9 });
  render(<Library />);
  await hasRows('Old outpost', 'Broken');
  expect(rows()[0]!.textContent).toContain('no symbol of its own');
  expect(rows()[1]!.textContent).toContain('damaged');
  onPlacing.mockClear();
  for (const row of rows()) {
    expect(row.draggable).toBe(false);
    fireEvent.click(row);
    fireEvent.doubleClick(row);
    expect(button('Delete')).toBeTruthy();
  }
  expect(symbol).toBe(DEFAULT_SYMBOL);
  expect(onPlacing).not.toHaveBeenCalled();
});
