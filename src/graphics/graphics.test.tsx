// @vitest-environment jsdom
// Component tests for the Tactical graphics panel and the details of lines and areas (plan 5, stage 5.4).
// The drawings themselves are tested in src/symbols/graphicEngine.test.ts.
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addObjects, graphicObject, type NewGraphic } from '../canvas/objectOps';
import type { GraphicObject } from '../canvas/selection';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { plainSidc } from '../symbols/sidc';
import { loadSymbolEngine } from '../symbols/useSymbolEngine';
import { getDb } from '../storage/db';
import { graphicStore } from '../storage/favorites';
import { richProject } from '../test/fixtures';
import { DEFAULT_GRAPHIC, INITIAL_GRAPHICS_VIEW } from './defaults';
import { GraphicDetails } from './GraphicDetails';
import { GraphicPicker } from './GraphicPicker';

vi.mock('../symbols/useGraphicEngine', () => ({ useGraphicEngine: () => ({ status: 'loading' }) }));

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

describe('tactical graphics panel', () => {
  let graphic: NewGraphic = DEFAULT_GRAPHIC;
  const onPlacing = vi.fn();
  function Harness() {
    const [g, set] = useState(DEFAULT_GRAPHIC);
    const [view, onView] = useState(INITIAL_GRAPHICS_VIEW);
    return (
      <GraphicPicker
        graphic={g}
        onGraphic={(next) => {
          graphic = next;
          set(next);
        }}
        view={view}
        onView={onView}
        placing={false}
        onPlacing={onPlacing}
      />
    );
  }
  const field = (name: string) => `${name} of the line or area`;
  const search = (text: string) =>
    fireEvent.change(screen.getByLabelText('Search lines and areas'), { target: { value: text } });
  const pick = (code: string) => {
    search(code);
    fireEvent.click(screen.getByTestId('graphic-tile'));
  };

  it('opens on the phase line in its category, without a row for the symbol set', () => {
    render(<Harness />);
    expect(screen.getByTestId('graphic-picked').textContent).toBe('Phase Line');
    expect(screen.getByRole('button', { name: 'Phase Line (140300)' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.queryByRole('button', { name: /^CONTROL MEASURES/ })).toBeNull();
  });

  it('tells two graphics of one name apart, in the tree, the results and the picked name', () => {
    render(<Harness />);
    search('main attack');
    const names = screen.getAllByTestId('graphic-tile').map((el) => el.getAttribute('aria-label'));
    expect(names).toEqual([
      'Main Attack (Direction of Attack) (140602)',
      'Main Attack (Axis of Advance) (151403)',
    ]);
    fireEvent.click(screen.getAllByTestId('graphic-tile')[1]!);
    expect(screen.getByTestId('graphic-picked').textContent).toBe('Main Attack (Axis of Advance)');
    search('');
    fireEvent.click(screen.getByRole('button', { name: /^Direction of Attack/ }));
    const tile = screen.getByRole('button', { name: 'Main Attack (Direction of Attack) (140602)' });
    expect(tile.textContent).toBe('Main AttackDirection of Attack');
  });

  it('cannot be dragged; a double-click starts drawing; says how many single symbols match too', () => {
    render(<Harness />);
    search('infantry');
    expect(screen.getByTestId('graphic-count').textContent).toMatch(/Also \d+ among single symbols/);
    search('150200');
    const tile = screen.getByTestId('graphic-tile');
    expect(tile.getAttribute('draggable')).toBe('false');
    fireEvent.doubleClick(tile);
    expect(onPlacing).toHaveBeenCalledWith(true);
  });

  it('offers the texts of the template and only present and planned', () => {
    render(<Harness />);
    const status = screen.getByLabelText<HTMLSelectElement>(field('Status'));
    expect([...status.options].map((o) => o.value)).toEqual(['0', '1']);
    pick('150200');
    expect(screen.getByLabelText(field('Name (T)'))).toBeTruthy();
    expect(screen.queryByLabelText(field('Higher Formation (M)'))).toBeNull();
    expect(screen.queryByLabelText(field('Echelon or mobility'))).toBeNull();
  });

  it('another graphic keeps what still applies and says what was left out', () => {
    render(<Harness />);
    choose(field('Identity'), '6');
    pick('110100');
    choose(field('Echelon or mobility'), '18');
    pick('150200');
    expect(graphic.sidc).toMatchObject({ entity: '150200', standardIdentity: '6', amplifier: '00' });
    expect(screen.getByTestId('symbol-dropped').textContent).toContain('no place for an echelon');
    type(field('Name (T)'), 'Raven');
    expect(graphic.modifiers).toEqual({ T: 'Raven' });
    fireEvent.click(screen.getByLabelText(field('Tactical assembly area (TAA)')));
    expect(graphic.tactical).toBe(true);
    pick('140300');
    expect(graphic.tactical).toBeUndefined();
    expect(graphic.modifiers).toEqual({}); // a name belongs to one line or area
    fireEvent.click(screen.getByRole('button', { name: 'Clear all fields' }));
    expect(graphic.modifiers).toEqual({});
    expect(graphic.sidc.standardIdentity).toBe('6');
  });

  it('a boundary keeps neither of its two names for the next line', () => {
    render(<Harness />);
    pick('110100');
    for (const id of ['T', 'T1']) type(screen.getByLabelText(new RegExp(`\\(${id}\\)`)).getAttribute('aria-label')!, 'A');
    expect(graphic.modifiers).toEqual({ T: 'A', T1: 'A' });
    pick('140300');
    expect(graphic.modifiers).toEqual({});
  });

  it('a mobility corridor always has an echelon', () => {
    render(<Harness />);
    pick('142100');
    expect(graphic.sidc.amplifier).not.toBe('00');
    const echelon = screen.getByLabelText<HTMLSelectElement>(field('Echelon or mobility'));
    expect([...echelon.options].map((o) => o.value)).not.toContain('00');
  });

  it('the text height is kept for the next one; 3 mm is not stored; a new object gets it', () => {
    render(<Harness />);
    type(field('Text height (mm)'), '4,5');
    expect(graphic.labelMm).toBe(4.5);
    expect(graphicObject(graphic, [{ x: 0, y: 0 }], undefined).labelMm).toBe(4.5);
    type(field('Text height (mm)'), '3');
    expect('labelMm' in graphicObject(graphic, [{ x: 0, y: 0 }], undefined)).toBe(false);
  });

  it('"Smooth" is offered where the shape is free, and is on at first for the axes of advance', () => {
    render(<Harness />);
    const label = field('Smooth');
    expect(screen.getByLabelText<HTMLInputElement>(label).checked).toBe(false);
    pick('151403');
    expect(screen.getByLabelText<HTMLInputElement>(label).checked).toBe(true);
    expect(graphicObject(graphic, [{ x: 0, y: 0 }], undefined).smooth).toBe(true);
    fireEvent.click(screen.getByLabelText(label));
    expect('smooth' in graphicObject(graphic, [{ x: 0, y: 0 }], undefined)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all fields' }));
    expect(graphic.smooth).toBe(true);
    pick('240804');
    expect(screen.queryByLabelText(label)).toBeNull();
  });

  it('saves a favourite with its fields, and brings them back', async () => {
    await getDb().graphicFavorites.clear();
    render(<Harness />);
    pick('150200');
    type(field('Name (T)'), 'Raven');
    fireEvent.click(screen.getByLabelText(field('Smooth')));
    fireEvent.click(screen.getByLabelText(field('Tactical assembly area (TAA)')));
    const saved = graphic;
    fireEvent.click(screen.getByRole('button', { name: 'Save as favourite' }));
    expect(screen.getByLabelText<HTMLInputElement>('Name of the favourite').value).toBe(
      'Assembly Area (AA) Raven',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const row = await screen.findByTestId('graphic-favorite');
    expect(row.getAttribute('aria-pressed')).toBe('true');
    expect(row.draggable).toBe(false);
    pick('140300');
    expect(row.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('graphic-favorite'));
    expect(graphicObject(graphic, [], undefined, 'x')).toEqual(graphicObject(saved, [], undefined, 'x'));
    fireEvent.doubleClick(screen.getByTestId('graphic-favorite'));
    expect(onPlacing).toHaveBeenLastCalledWith(true);
  });

  it('"About" gives the points, the fields and the page of the standard', () => {
    render(<Harness />);
    pick('151403');
    const about = within(screen.getByTestId('graphic-about'));
    expect(about.getByText('3 to 50')).toBeTruthy();
    expect(about.getByText('Symbol set 25, code 151403')).toBeTruthy();
    expect(about.getByText(/^APP-6\(E\) Ver 1, p\. \d+$/)).toBeTruthy();
  });
});

describe('details of lines and areas', () => {
  let store: ProjectStore;
  let line: GraphicObject;
  let area: GraphicObject;
  const points = [
    { x: 10, y: 10 },
    { x: 30, y: 10 },
    { x: 30, y: 30 },
  ];
  beforeEach(() => {
    store = createProjectStore(richProject());
    line = graphicObject(DEFAULT_GRAPHIC, points, undefined);
    area = graphicObject({ sidc: plainSidc('25', '150200'), modifiers: {} }, points, undefined);
    store.commit(addObjects(store.getState().sketches[0]!.id, [line, area]));
  });
  function Details({ ids }: { ids: string[] }) {
    const project = useProject(store);
    return (
      <GraphicDetails store={store} sketch={project.sketches[0]} selectedIds={ids}>
        <p>symbols</p>
      </GraphicDetails>
    );
  }
  const stored = (o: GraphicObject) =>
    store.getState().sketches[0]!.objects.find((x) => x.id === o.id) as GraphicObject;
  const field = (name: string) => `${name} of the selected lines and areas`;

  it('changes identity, status, name and text height, each as one undo step', () => {
    render(<Details ids={[area.id]} />);
    choose(field('Identity'), '6');
    choose(field('Status'), '1');
    type(field('Name (T)'), 'Raven');
    type(field('Text height (mm)'), '5');
    expect(stored(area)).toMatchObject({
      sidc: { standardIdentity: '6', status: '1' },
      modifiers: { T: 'Raven' },
      labelMm: 5,
      points,
    });
    act(() => void store.undo());
    expect('labelMm' in stored(area)).toBe(false);
    act(() => void store.undo());
    expect(stored(area).modifiers).toEqual({});
  });

  it('a name that is too long is not applied, with the reason', () => {
    render(<Details ids={[area.id]} />);
    type(field('Name (T)'), 'x'.repeat(40));
    expect(screen.getByRole('alert').textContent).toContain('Not applied.');
    expect(stored(area).modifiers).toEqual({});
  });

  it('several are changed together; only what all of them have is offered', () => {
    render(<Details ids={[line.id, area.id]} />);
    expect(screen.getByTestId('graphic-name').textContent).toBe('2 lines and areas');
    expect(screen.queryByRole('button', { name: 'Reverse direction' })).toBeNull();
    choose(field('Status'), '1');
    type(field('Text height (mm)'), '2');
    expect([stored(line), stored(area)].map((o) => [o.sidc.status, o.labelMm])).toEqual([
      ['1', 2],
      ['1', 2],
    ]);
  });

  it('"Smooth" for one or several, one undo step; a placed one can be a favourite', async () => {
    await getDb().graphicFavorites.clear();
    const { rerender } = render(<Details ids={[line.id]} />);
    const box = () => screen.getByLabelText<HTMLInputElement>(field('Smooth'));
    fireEvent.click(box());
    expect(stored(line).smooth).toBe(true);
    rerender(<Details ids={[line.id, area.id]} />);
    expect(box().indeterminate).toBe(true);
    fireEvent.click(box());
    expect([stored(line), stored(area)].map((o) => o.smooth)).toEqual([true, true]);
    act(() => void store.undo());
    act(() => void store.undo());
    expect('smooth' in stored(line)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Save as favourite' })).toBeNull();
    rerender(<Details ids={[area.id]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as favourite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Saved in the favourites as/);
    expect((await graphicStore.list(getDb()))[0]?.item).toEqual({ sidc: area.sidc, modifiers: {} });
  });

  it('shows the details of symbols when there is no line or area', () => {
    render(<Details ids={[]} />);
    expect(screen.getByText('symbols')).toBeTruthy();
  });
});
