// @vitest-environment jsdom
// Component tests for the symbol library and the Symbol details panel (plan 4, stage 4.3).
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
import { DEFAULT_SYMBOL, SymbolPicker } from './SymbolPicker';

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
    return (
      <SymbolPicker
        symbol={s}
        onSymbol={(next) => {
          symbol = next;
          set(next);
        }}
        placing={false}
        onPlacing={onPlacing}
        onDragStart={vi.fn()}
        onDragEnd={vi.fn()}
      />
    );
  }

  it('picks a set, a symbol, an identity and a size; the identity is kept', () => {
    render(<Harness />);
    choose('Identity', '6');
    choose('Symbol set', '15');
    expect(symbol.config.sidc).toMatchObject({ symbolSet: '15', standardIdentity: '6' });
    expect(symbol.config.sidc.entity).not.toBe('000000');
    choose('Symbol', '110100');
    expect(symbol.config.sidc.entity).toBe('110100');
    type('Size (mm)', '12,5');
    expect(symbol.sizeMm).toBe(12.5);
    type('Size (mm)', '1');
    expect(symbol.sizeMm).toBe(12.5);
    expect(screen.getByRole('alert').textContent).toContain('2');
    fireEvent.click(screen.getByRole('button', { name: 'Place on sketch' }));
    expect(onPlacing).toHaveBeenCalledWith(true);
  });

  it('a symbol without a checked drawing can be picked, and says so', () => {
    render(<Harness />);
    choose('Symbol', '140701');
    expect(screen.getByTestId('symbol-tile').textContent).toContain('Symbol not available');
    expect(screen.getByText(/No checked drawing/)).toBeTruthy();
  });

  it('lists no lines, areas or headings', () => {
    render(<Harness />);
    choose('Symbol set', '25');
    const codes = [...screen.getByLabelText<HTMLSelectElement>('Symbol').options].map((o) => o.value);
    expect(codes).toContain('281300');
    expect(codes).toContain('130400');
    expect(codes).not.toContain('110100'); // Boundary, a heading
    expect(codes).not.toContain('110200'); // Light Line, a line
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
    expect(screen.queryByLabelText('Rotation (degrees)')).toBeNull();
    type('Size of the selected symbols (mm)', '15');
    expect(stored(unit).sizeMm).toBe(15);
    act(() => void store.undo());
    expect(stored(unit).sizeMm).toBe(10);
  });

  it('rotates a chemical event in steps of 90°; upright is stored without rotation', () => {
    render(<Details ids={[event.id]} />);
    const field = screen.getByLabelText<HTMLSelectElement>('Rotation (degrees)');
    expect([...field.options].map((o) => o.value)).toEqual(['0', '90', '180', '270']);
    choose('Rotation (degrees)', '90');
    expect(stored(event).rotation).toBe(90);
    choose('Rotation (degrees)', '0');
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
