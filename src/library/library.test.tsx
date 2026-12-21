// @vitest-environment jsdom
// Component tests for the symbol library and the Symbol details panel (plan 4, stages 4.3 and 4.4).
import 'fake-indexeddb/auto'; // the favourites
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addObjects, symbolObject } from '../canvas/objectOps';
import type { SymbolObject } from '../canvas/selection';
import { ObjectStyle } from '../drawing/ObjectStyle';
import { DEFAULT_STYLE } from '../drawing/presets';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { plainSidc } from '../symbols/sidc';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { richProject } from '../test/fixtures';
import { SymbolDetails } from './SymbolDetails';
import { DEFAULT_SYMBOL, INITIAL_LIBRARY_VIEW, SymbolPicker } from './SymbolPicker';

beforeAll(() => loadSymbolEngine());
afterEach(cleanup);

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const type = (label: string, value: string) => {
  const el = screen.getByLabelText(label);
  fireEvent.focus(el);
  fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
};

describe('symbol library', () => {
  let symbol = DEFAULT_SYMBOL;
  const onPlacing = vi.fn();
  function Harness() {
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

  const search = (text: string) =>
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
  const tile = (name: string) => screen.getByRole('button', { name });
  const category = (name: RegExp) => screen.getByRole('button', { name });

  it('picks a symbol from the tree; the identity is kept; sets the size', () => {
    render(<Harness />);
    choose('Identity', '6');
    fireEvent.click(category(/^LAND EQUIPMENT/));
    fireEvent.click(category(/^Weapons\/Weapon System/));
    fireEvent.click(tile('Rifle (110100)'));
    expect(symbol.config.sidc).toMatchObject({ symbolSet: '15', entity: '110100', standardIdentity: '6' });
    expect(screen.getByTestId('picked-name').textContent).toBe('Rifle');
    expect(tile('Rifle (110100)').getAttribute('aria-pressed')).toBe('true');
    type('Size (mm)', '12,5');
    expect(symbol.sizeMm).toBe(12.5);
    type('Size (mm)', '1');
    expect(symbol.sizeMm).toBe(12.5);
    expect(screen.getByRole('alert').textContent).toContain('2');
    fireEvent.click(screen.getByRole('button', { name: 'Place on sketch' }));
    expect(onPlacing).toHaveBeenCalledWith(true);
  });

  it('a category opens and closes, also with the arrow keys', () => {
    render(<Harness />);
    const row = category(/^Movement and Manoeuvre/);
    expect(screen.queryByRole('button', { name: 'Infantry (121100)' })).toBeNull();
    fireEvent.keyDown(row, { key: 'ArrowRight' });
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(tile('Infantry (121100)')).toBeTruthy();
    fireEvent.keyDown(row, { key: 'ArrowLeft' });
    expect(screen.queryByRole('button', { name: 'Infantry (121100)' })).toBeNull();
  });

  it('only one item of the list is in the Tab order; the arrows move it', () => {
    render(<Harness />);
    search('infantry');
    const tiles = screen.getAllByTestId('library-tile');
    const inTabOrder = () => tiles.filter((el) => el.tabIndex === 0);
    expect(inTabOrder()).toEqual([tiles[0]]);
    act(() => tiles[0]!.focus());
    fireEvent.keyDown(tiles[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tiles[1]);
    expect(inTabOrder()).toEqual([tiles[1]]);
  });

  it('searches by name and code, with the category; clearing brings the tree back', () => {
    render(<Harness />);
    search('281300');
    expect(screen.getByTestId('library-count').textContent).toBe('1 symbol found.');
    const found = screen.getByTestId('library-tile');
    expect(found.textContent).toContain('281300 · CONTROL MEASURES › Protection Points');
    fireEvent.doubleClick(found);
    expect(onPlacing).toHaveBeenCalledWith(true);
    search('');
    expect(screen.getByRole('group', { name: 'Symbol categories' })).toBeTruthy();
  });

  it('understands abbreviations and says what they stand for', () => {
    render(<Harness />);
    search('apc');
    expect(screen.getAllByTestId('library-tile')[0]!.textContent).toContain('Armoured Personnel Carrier');
    expect(screen.getByTestId('library-abbreviations').textContent).toBe('APC = armoured personnel carrier');
    search('infantry');
    expect(screen.queryByTestId('library-abbreviations')).toBeNull();
  });

  it('shows many results in steps', () => {
    render(<Harness />);
    search('10');
    expect(screen.getAllByTestId('library-tile')).toHaveLength(40);
    fireEvent.click(screen.getByRole('button', { name: /^Show \d+ more$/ }));
    expect(screen.getAllByTestId('library-tile')).toHaveLength(80);
  });

  it('lists no lines, areas or headings, and says where lines and areas are', () => {
    render(<Harness />);
    search('light line');
    expect(screen.queryByRole('button', { name: 'Light Line (110200)' })).toBeNull();
    expect(screen.getByTestId('library-count').textContent).toContain('Tactical graphics');
  });

  it('a symbol without a checked drawing can be picked, and says so', () => {
    render(<Harness />);
    search('165400');
    fireEvent.click(screen.getAllByTestId('library-tile')[0]!);
    expect(screen.getByTestId('symbol-tile').textContent).toContain('Symbol not available');
    expect(screen.getAllByText(/No checked drawing/).length).toBeGreaterThan(0);
  });

  it('draws a tile only once it is in view', () => {
    const observed: { show: () => void }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(report: (changes: { isIntersecting: boolean }[]) => void) {
          observed.push({ show: () => report([{ isIntersecting: true }]) });
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Harness />);
    observed.length = 0; // Those of the tree.
    search('infantry');
    const drawn = () => screen.getByTestId('library-list').querySelectorAll('[data-symbol-state]').length;
    expect(drawn()).toBe(0);
    act(() => observed[0]!.show());
    expect(drawn()).toBe(1);
    vi.unstubAllGlobals();
  });

  it('the card and "About this symbol" give name, code, category, modifiers and the state of the drawing', () => {
    vi.useFakeTimers();
    render(<Harness />);
    search('281300');
    fireEvent.pointerEnter(screen.getByTestId('library-tile'));
    expect(screen.queryByTestId('symbol-card')).toBeNull();
    act(() => void vi.advanceTimersByTime(400));
    const card = screen.getByRole('tooltip');
    expect(card.textContent).toContain('Symbol set 25, code 281300');
    expect(card.textContent).toContain('CONTROL MEASURES › Protection Points');
    expect(card.textContent).toContain('no separate meaning');
    expect(screen.getByTestId('library-tile').getAttribute('aria-describedby')).toBe(card.id);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('symbol-card')).toBeNull();
    vi.useRealTimers();
    const about = screen.getByTestId('symbol-about').textContent;
    expect(about).toContain('Symbol set 10, code 121100');
    expect(about).toContain('Sector 1 modifiers');
    expect(about).toMatch(/Text fields.* and \d+ more/);
  });
});

describe('symbol details', () => {
  let store: ProjectStore;
  let unit: SymbolObject;
  let event: SymbolObject;
  beforeEach(() => {
    store = createProjectStore(richProject());
    unit = symbolObject(DEFAULT_SYMBOL, { x: 10, y: 10 }, undefined);
    event = symbolObject(
      { config: { sidc: plainSidc('25', '281300'), modifiers: {} }, sizeMm: 20 },
      { x: 30, y: 10 },
      undefined,
    );
    store.commit(addObjects(store.getState().sketches[0]!.id, [unit, event]));
  });
  function Details({ ids }: { ids: string[] }) {
    const project = useProject(store);
    return <SymbolDetails store={store} sketch={project.sketches[0]} selectedIds={ids} />;
  }
  const stored = (o: SymbolObject) =>
    store.getState().sketches[0]!.objects.find((x) => x.id === o.id) as SymbolObject;

  it('shows name and code; a size is one undo step; a unit cannot be rotated', () => {
    render(<Details ids={[unit.id]} />);
    expect(screen.getByTestId('symbol-name').textContent).toBe('Infantry');
    expect(screen.getByText('Symbol set 10, code 121100')).toBeTruthy();
    expect(screen.queryByLabelText('Rotation (degrees) of the selected symbols')).toBeNull();
    type('Size of the selected symbols (mm)', '15');
    expect(stored(unit).sizeMm).toBe(15);
    act(() => void store.undo());
    expect(stored(unit).sizeMm).toBe(10);
  });

  it('rotates a chemical event in steps of 90°; upright is stored without rotation', () => {
    render(<Details ids={[event.id]} />);
    const field = screen.getByLabelText<HTMLSelectElement>('Rotation (degrees) of the selected symbols');
    expect([...field.options].map((o) => o.value)).toEqual(['0', '90', '180', '270']);
    choose('Rotation (degrees) of the selected symbols', '90');
    expect(stored(event).rotation).toBe(90);
    choose('Rotation (degrees) of the selected symbols', '0');
    expect('rotation' in stored(event)).toBe(false);
  });

  it('several symbols get one size together', () => {
    render(<Details ids={[unit.id, event.id]} />);
    expect(screen.getByTestId('symbol-name').textContent).toBe('2 symbols');
    expect(screen.getByLabelText('Size of the selected symbols (mm)').getAttribute('placeholder')).toBe(
      'Mixed',
    );
    type('Size of the selected symbols (mm)', '8');
    expect([stored(unit).sizeMm, stored(event).sizeMm]).toEqual([8, 8]);
  });

  it('offers no colours for a symbol (decision 13)', () => {
    render(
      <ObjectStyle
        store={store}
        drawing={{
          sketch: store.getState().sketches[0],
          tool: 'select',
          style: DEFAULT_STYLE,
          onStyle: vi.fn(),
          selectedIds: [unit.id],
        }}
      >
        <p>sketch</p>
      </ObjectStyle>,
    );
    expect(screen.getByText(/colours of the standard/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
