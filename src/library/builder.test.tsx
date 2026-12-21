// @vitest-environment jsdom
// The symbol builder and the card of a placed symbol (plan 4, stage 4.5).
import 'fake-indexeddb/auto'; // the favourites
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addObjects, graphicObject, symbolObject, type NewSymbol } from '../canvas/objectOps';
import type { SymbolObject } from '../canvas/selection';
import type { Sidc, Sketch } from '../model/schema';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { loadCodeList, type CodeList } from '../symbols/codelist';
import { describeSymbol } from '../symbols/describe';
import type { GraphicEngine } from '../symbols/graphicEngine';
import { pt } from '../symbols/graphicGeometry';
import { plainSidc } from '../symbols/sidc';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { changeConfig, normalizeText, validateSymbol } from '../symbols/validate';
import { richProject } from '../test/fixtures';
import { kindsOf, sharedModifiers, sharedTextFields } from './shared';
import { SymbolDetails } from './SymbolDetails';
import { DEFAULT_SYMBOL, INITIAL_LIBRARY_VIEW, SymbolPicker } from './SymbolPicker';
import { cardPlace, onGraphic, symbolAt, useSymbolCard } from './useSymbolCard';

let list: CodeList;
beforeAll(async () => {
  await loadSymbolEngine();
  list = await loadCodeList();
});
afterEach(cleanup);

const INFANTRY = plainSidc('10', '121100');
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const type = (label: string, value: string) => {
  const el = screen.getByLabelText(label);
  fireEvent.focus(el);
  fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
};
const openMore = () => {
  const el = screen.getByText(/^More fields/).closest('details')!;
  el.open = true;
  fireEvent(el, new Event('toggle'));
};

describe('rules behind the builder', () => {
  it('a change drops only what it made invalid; an older problem stays', () => {
    const before = { sidc: { ...INFANTRY, amplifier: '21' }, modifiers: { F: '+', AM: '100 M' } };
    const { config, dropped } = changeConfig(list, before, {
      ...before,
      sidc: { ...before.sidc, amplifier: '22' },
    });
    expect(dropped.map((d) => d.field)).toEqual(['text:F']);
    expect(config.modifiers).toEqual({ AM: '100 M' });
    expect(config.sidc.amplifier).toBe('22');
  });

  it.each([
    ['W', '151700adec26', '151700ADEC26'],
    ['J', 'a1', 'A1'],
    ['Q', '45', '045'],
    ['Q', '400', '400'],
    ['T', '1-11 inf', '1-11 inf'],
    ['W', 'tomorrow', 'tomorrow'],
  ])('field %s: "%s" becomes "%s"', (id, typed, text) => {
    expect(normalizeText(list.textField(id)!, typed)).toBe(text);
  });

  it('several symbols share only what all of them may have', () => {
    const rifle = plainSidc('15', '110100');
    const ids = (kinds: Sidc[]) => sharedTextFields(list, kinds).map((f) => f.id);
    expect(ids([INFANTRY])).toContain('AA');
    expect(ids([INFANTRY, rifle])).not.toContain('AA');
    expect(ids([INFANTRY, rifle])).toContain('T');
    const shared = sharedModifiers(list, 'sector1', [INFANTRY, rifle]);
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.every((c) => c.common)).toBe(true);
    expect(kindsOf([INFANTRY, INFANTRY, rifle].map((sidc) => ({ sidc, modifiers: {} })))).toHaveLength(2);
  });

  it('describes a symbol in words, with only the fields it uses', () => {
    const config = {
      sidc: { ...INFANTRY, amplifier: '16', hqTfDummy: '2' },
      modifiers: { Q: '045', K: 'FO', T: '1-11' },
    };
    const rows = describeSymbol(list, config).map((d) => `${d.label}: ${d.value}`);
    expect(rows).toEqual([
      'Identity: FRIEND',
      'Status: PRESENT',
      'Echelon: BATTALION/SQUADRON',
      'Headquarters, task force, dummy: HEADQUARTERS',
      'Combat Effectiveness (K): Fully operational',
      'Direction of Movement Arrow (Q): 045°',
      'Unique Designation (T): 1-11',
    ]);
  });
});

describe('a new symbol', () => {
  let symbol: NewSymbol;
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
        onPlacing={vi.fn()}
        onDragStart={vi.fn()}
        onDragEnd={vi.fn()}
      />
    );
  }
  const pick = (code: string) => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: code } });
    fireEvent.click(screen.getAllByTestId('library-tile')[0]!);
  };

  it('shows a text in the preview while it is typed', () => {
    render(<Harness />);
    const field = screen.getByLabelText('Unique Designation (T)');
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: '1-11' } });
    expect(screen.getByTestId('symbol-tile').textContent).toContain('1-11');
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.blur(field);
    expect(screen.getByTestId('symbol-tile').textContent).not.toContain('1-11');
  });

  it('keeps what still applies when another symbol is picked, but not the name, and says what was left out', () => {
    render(<Harness />);
    choose('Echelon or mobility', '16');
    type('Unique Designation (T)', '1-11');
    openMore();
    type('Date-Time Group (DTG) (W)', '151700ADEC26');
    pick('15110100');
    expect(symbol.config.sidc).toEqual(plainSidc('15', '110100'));
    expect(symbol.config.modifiers).toEqual({ W: '151700ADEC26' });
    expect(screen.getByTestId('symbol-dropped').textContent).toContain('BATTALION/SQUADRON');
    expect(validateSymbol(list, symbol.config)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all fields' }));
    expect(symbol.config.modifiers).toEqual({});
    expect(screen.queryByTestId('symbol-dropped')).toBeNull();
  });

  it('a wrong text is not applied, stays in the field and says why', () => {
    render(<Harness />);
    openMore();
    const name = 'Date-Time Group (DTG) (W)';
    type(name, '15 december');
    expect(symbol.config.modifiers.W).toBeUndefined();
    expect(screen.getByLabelText<HTMLInputElement>(name).value).toBe('15 december');
    expect(screen.getByRole('alert').textContent).toMatch(/^Not applied\..*151700ADEC2026/);
    type(name, '151700adec26');
    expect(symbol.config.modifiers.W).toBe('151700ADEC26');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says which field the drawing does not show', () => {
    render(<Harness />);
    openMore();
    expect(screen.queryByText(/not drawn on it/)).toBeNull();
    // The library has no place for a special designator on a unit.
    choose(screen.getByLabelText(/\(AR\)$/).getAttribute('aria-label')!, 'NRT');
    expect(screen.getByText(/not drawn on it/)).toBeTruthy();
    expect(screen.getByText('More fields (1 used)')).toBeTruthy();
  });

  it('offers a control point exactly the fields of its own template', () => {
    render(<Harness />);
    pick('25130100');
    const labels = [...document.querySelectorAll('input[aria-label$=")"]')].map((e) =>
      /\((\w+)\)$/.exec(e.getAttribute('aria-label')!)?.[1],
    );
    const template = sharedTextFields(list, [plainSidc('25', '130100')]).map((f) => f.id);
    expect(labels.filter((id) => id !== 'mm')).toEqual(template);
  });
});

describe('placed symbols', () => {
  let store: ProjectStore;
  let unit: SymbolObject;
  let rifle: SymbolObject;
  beforeEach(() => {
    store = createProjectStore(richProject());
    unit = symbolObject(DEFAULT_SYMBOL, { x: 10, y: 10 }, undefined);
    rifle = symbolObject(
      { config: { sidc: plainSidc('15', '110100'), modifiers: { T: 'A' } }, sizeMm: 10 },
      { x: 60, y: 10 },
      undefined,
    );
    store.commit(addObjects(store.getState().sketches[0]!.id, [unit, rifle]));
  });
  const stored = (o: SymbolObject) =>
    store.getState().sketches[0]!.objects.find((x) => x.id === o.id) as SymbolObject;
  function Details({ ids, picked }: { ids: string[]; picked?: NewSymbol }) {
    const project = useProject(store);
    return <SymbolDetails store={store} sketch={project.sketches[0]} selectedIds={ids} picked={picked} />;
  }
  const of = (name: string) => `${name} of the selected symbols`;

  it('each change is one undo step; a dropped field comes back with it', () => {
    render(<Details ids={[unit.id]} />);
    choose(of('Echelon or mobility'), '21');
    openMore();
    choose(of('Reinforced or Reduced (F)'), '+');
    choose(of('Echelon or mobility'), '22');
    expect(stored(unit).modifiers).toEqual({});
    expect(screen.getByTestId('symbol-dropped').textContent).toContain('Reinforced or Reduced');
    act(() => void store.undo());
    expect(stored(unit).sidc.amplifier).toBe('21');
    expect(stored(unit).modifiers).toEqual({ F: '+' });
    expect(screen.queryByTestId('symbol-dropped')).toBeNull();
  });

  it('several symbols: differences show as Mixed, and a shared field changes in one step', () => {
    render(<Details ids={[unit.id, rifle.id]} />);
    // Equipment can be a dummy, but not a headquarters.
    const hq = screen.getByLabelText<HTMLSelectElement>(of('Headquarters, task force, dummy'));
    expect([...hq.options].map((o) => o.value)).toEqual(['0', '1']);
    expect(screen.getByLabelText(of('Unique Designation (T)')).getAttribute('placeholder')).toBe('Mixed');
    choose(of('Identity'), '6');
    expect([stored(unit), stored(rifle)].map((o) => o.sidc.standardIdentity)).toEqual(['6', '6']);
    act(() => void store.undo());
    expect([stored(unit), stored(rifle)].map((o) => o.sidc.standardIdentity)).toEqual(['3', '3']);
  });

  it('changes to the symbol picked in the library', () => {
    const picked = { config: { sidc: plainSidc('10', '120500'), modifiers: {} }, sizeMm: 10 };
    render(<Details ids={[unit.id]} picked={picked} />);
    choose(of('Echelon or mobility'), '16');
    fireEvent.click(screen.getByRole('button', { name: /^Change to/ }));
    expect(stored(unit).sidc).toMatchObject({ entity: '120500', amplifier: '16' });
    expect(screen.queryByRole('button', { name: /^Change to/ })).toBeNull();
  });

  it('a stored field that is not allowed is shown, and only taken away on request', () => {
    const odd = { ...rifle, id: unit.id, modifiers: { AM: '100 M' } };
    store.commit((d) => {
      const s = d.sketches[0]!;
      s.objects[s.objects.findIndex((o) => o.id === unit.id)] = odd;
    });
    render(<Details ids={[unit.id]} />);
    choose(of('Status'), '1');
    expect(stored(unit).modifiers).toEqual({ AM: '100 M' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Distance (AM)' }));
    expect(stored(unit).modifiers).toEqual({});
  });

  describe('card', () => {
    function Canvas({ sketch, enabled }: { sketch: Sketch; enabled: boolean }) {
      const c = useSymbolCard(sketch, 1, enabled);
      return (
        <div data-testid="area" {...c.handlers} onPointerDownCapture={c.onPress}>
          {c.card}
        </div>
      );
    }
    const setup = (enabled = true) => {
      vi.useFakeTimers();
      const sketch = store.getState().sketches[0]!;
      const view = render(<Canvas sketch={sketch} enabled={enabled} />);
      const area = screen.getByTestId('area');
      area.getBoundingClientRect = () => new DOMRect(0, 0, sketch.widthMm, sketch.heightMm);
      const move = (x: number, y: number, buttons = 0) =>
        fireEvent.pointerMove(area, { clientX: x, clientY: y, buttons });
      const rest = () => act(() => void vi.advanceTimersByTime(600));
      const card = () => screen.queryByTestId('placed-card');
      return { ...view, sketch, area, move, rest, card };
    };
    afterEach(() => void vi.useRealTimers());

    it('appears after a rest on a symbol and goes when the pointer leaves it or the symbol changes', () => {
      const { move, rest, card, rerender, sketch } = setup();
      move(10, 10);
      expect(card()).toBeNull();
      rest();
      expect(card()?.textContent).toContain('Infantry');
      expect(card()?.textContent).toContain('FRIEND');
      move(200, 150);
      expect(card()).toBeNull();
      move(10, 10);
      rest();
      const changed = sketch.objects.map((o) => (o.id === unit.id ? { ...unit, x: 11 } : o));
      rerender(<Canvas sketch={{ ...sketch, objects: changed }} enabled />);
      expect(card()).toBeNull();
    });

    it('not with another tool, while a button is down, or after a press', () => {
      const off = setup(false);
      off.move(10, 10);
      off.rest();
      expect(off.card()).toBeNull();
      off.unmount();
      const { area, move, rest, card } = setup();
      move(10, 10, 1);
      rest();
      expect(card()).toBeNull();
      move(10, 10);
      fireEvent.pointerDown(area);
      move(11, 10);
      rest();
      expect(card()).toBeNull();
      move(200, 150);
      move(10, 10);
      rest();
      expect(card()).not.toBeNull();
    });

    it('finds a line or area by its lines and texts, not by the inside of an area', () => {
      const sketch = store.getState().sketches[0]!;
      const area = graphicObject(
        { sidc: plainSidc('25', '150200'), modifiers: {} },
        [pt(50, 50), pt(80, 50), pt(80, 80), pt(50, 80)],
        undefined,
      );
      // In drawing units (0.3 mm) from its first point.
      const drawing = {
        state: 'drawn',
        issues: [],
        parts: [],
        bounds: { x: 0, y: 0, w: 100, h: 100 },
        touch: {
          lines: [[pt(0, 0), pt(100, 0), pt(100, 100), pt(0, 100), pt(0, 0)]],
          boxes: [{ x: 50, y: 50, w: 20, h: 10, angle: 0 }],
        },
      } as const;
      const engine = { drawing: () => drawing } as unknown as GraphicEngine;
      const s = { ...sketch, layerTree: [], objects: [area] };
      const at = (x: number, y: number) =>
        symbolAt(s, pt(x, y), () => ({ x: 0, y: 0, w: 0, h: 0 }), (o) => onGraphic(o, pt(x, y), engine, 1))?.id;
      expect(at(65, 50.8)).toBe(area.id); // near an edge
      expect(at(65, 65)).toBe(area.id); // on the text
      expect(at(55, 55)).toBeUndefined(); // inside
      expect(at(65, 45)).toBeUndefined();
    });

    it('finds the topmost visible symbol, and keeps the card inside the window', () => {
      const sketch = store.getState().sketches[0]!;
      const box = (o: SymbolObject) => ({ x: o.x - 5, y: o.y - 5, w: 10, h: 10 });
      const on = { ...unit, id: 'top' };
      const s = { ...sketch, layerTree: [], objects: [unit, on, { ...on, id: 'hidden', hidden: true }] };
      expect(symbolAt(s, { x: 10, y: 10 }, box)?.id).toBe('top');
      expect(symbolAt(s, { x: 30, y: 10 }, box)).toBeUndefined();
      const view = { w: 1000, h: 800 };
      expect(cardPlace({ x: 100, y: 100, w: 50, h: 40 }, view)).toEqual({ left: 158, top: 100 });
      expect(cardPlace({ x: 900, y: 700, w: 50, h: 40 }, view)).toEqual({ left: 592, bottom: 60 });
      expect(cardPlace({ x: 10, y: -50, w: 980, h: 600 }, view)).toEqual({ left: 692, top: 8 });
    });
  });
});
