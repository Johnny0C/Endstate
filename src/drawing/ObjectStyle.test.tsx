// @vitest-environment jsdom
// Component tests for the style part of the Properties panel (plan 3, stage 3.4): styling the
// selection as undo steps, dragging a slider as one step, refused values, mixed selections, and the
// style for new objects.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addObjects, toObject } from '../canvas/objectOps';
import { dragShape, textShape, type NewShape, type ToolId } from '../canvas/tools';
import type { SketchObject } from '../model/schema';
import { createProjectStore, useProject, type ProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { ObjectStyle } from './ObjectStyle';
import { DEFAULT_STYLE, type DrawStyle } from './presets';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
const a = { x: 10, y: 10 };
const b = { x: 40, y: 30 };
const measure = (s: string) => s.length;
let store: ProjectStore;
let line: Drawing;
let rect: Drawing;
let text: Drawing;
let style: DrawStyle;

beforeEach(() => {
  store = createProjectStore(richProject());
  const obj = (s: NewShape | null) => toObject(s as NewShape, undefined) as Drawing;
  line = obj(dragShape('line', a, b, false, DEFAULT_STYLE, 1));
  rect = obj(dragShape('rect', a, b, false, DEFAULT_STYLE, 1));
  text = obj(textShape(a, 'Doel', DEFAULT_STYLE, measure));
  store.commit(addObjects(store.getState().sketches[0]!.id, [line, rect, text]));
});
afterEach(cleanup);

function Harness({ ids, tool }: { ids: string[]; tool: ToolId }) {
  const project = useProject(store);
  const [current, setCurrent] = useState(DEFAULT_STYLE);
  useEffect(() => {
    style = current;
  });
  return (
    <ObjectStyle
      store={store}
      drawing={{ sketch: project.sketches[0]!, tool, style: current, onStyle: setCurrent, selectedIds: ids }}
    >
      <p>sketch properties</p>
    </ObjectStyle>
  );
}
const show = (ids: string[], tool: ToolId = 'select') => render(<Harness ids={ids} tool={tool} />);
const stored = (o: Drawing) => store.getState().sketches[0]!.objects.find((x) => x.id === o.id) as Drawing;
const type = (label: string, value: string) => {
  const el = screen.getByLabelText(label);
  fireEvent.focus(el);
  fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('styling the selection', () => {
  it('shows the sketch’s own properties when nothing is selected', () => {
    show([]);
    expect(screen.getByText('sketch properties')).toBeTruthy();
    expect(screen.queryByTestId('style-fields')).toBeNull();
  });

  it('sets colour, width and dash of a line, each as one undo step', () => {
    show([line.id]);
    press('Line colour: Red');
    type('Line width (mm)', '1,5');
    fireEvent.change(screen.getByLabelText('Line style'), { target: { value: 'dotted' } });
    expect(stored(line)).toMatchObject({ stroke: { color: '#D00000', widthMm: 1.5, dash: 'dotted' } });
    act(() => void store.undo());
    act(() => void store.undo());
    expect(stored(line)).toMatchObject({ stroke: { color: '#D00000', widthMm: 0.5, dash: 'solid' } });
    expect(screen.queryByRole('button', { name: 'Line colour: None' })).toBeNull();
  });

  it('refuses a width out of range, with a message', () => {
    show([line.id]);
    type('Line width (mm)', '0');
    expect(screen.getByRole('alert').textContent).toBe('Enter a number from 0.05 to 50.');
    expect(stored(line)).toEqual(line);
  });

  it('dragging the transparency slider is one undo step', () => {
    show([line.id]);
    const slider = screen.getByLabelText('Line transparency');
    for (const v of ['20', '40', '60']) fireEvent.input(slider, { target: { value: v } });
    expect(stored(line)).toMatchObject({ stroke: { color: '#00000066' } });
    fireEvent(slider, new Event('change', { bubbles: true }));
    act(() => void store.undo());
    expect(stored(line)).toEqual(line);
  });

  it('a mixed selection changes only what applies to each object, in one step', () => {
    show([line.id, rect.id, text.id]);
    expect(screen.getByTestId('style-target').textContent).toBe('3 objects selected.');
    press('Fill colour: Yellow');
    expect(stored(line)).toEqual(line);
    expect(stored(rect)).toMatchObject({ fill: { color: '#E6B800' } });
    press('Line colour: Blue');
    expect(stored(line)).toMatchObject({ stroke: { color: '#0070C0' } });
    expect(stored(rect)).toMatchObject({ stroke: { color: '#0070C0' } });
    expect(stored(text)).toEqual(text);
    act(() => void store.undo());
    expect(stored(line)).toEqual(line);
  });

  it('formats text and gives it a background', () => {
    show([text.id]);
    fireEvent.change(screen.getByLabelText('Font'), { target: { value: 'Arimo' } });
    type('Size (pt)', '18');
    press('Bold');
    press('Underline');
    press('Centre');
    press('Text background colour: White');
    expect(stored(text)).toMatchObject({
      font: { family: 'Arimo', sizePt: 18, bold: true, italic: false, underline: true, align: 'center' },
      box: { fill: { color: '#FFFFFF' } },
    });
    expect(screen.getByRole('button', { name: 'Bold' }).getAttribute('aria-pressed')).toBe('true');
    type('Box width (mm)', '60');
    expect(stored(text)).toMatchObject({ box: { w: 60 } });
    type('Box width (mm)', '');
    expect((stored(text) as { box: { w: number } }).box.w).toBeLessThan(60);
  });
});

describe('turning (decision 52)', () => {
  it('sets the angle of one rectangle, as one undo step; it cannot be out of range', () => {
    show([rect.id]);
    type('Angle (degrees)', '30');
    expect(stored(rect)).toEqual({ ...rect, rotation: 30 });
    type('Angle (degrees)', '-45');
    expect(stored(rect)).toEqual({ ...rect, rotation: -45 });
    type('Angle (degrees)', '400');
    expect(screen.getByRole('alert').textContent).toBe('Enter a number from -360 to 360.');
    act(() => void store.undo());
    act(() => void store.undo());
    expect(stored(rect)).toEqual(rect);
  });

  it('turns a line, or several drawings, by an angle, as one undo step', () => {
    show([line.id]);
    type('Turn by (degrees)', '90');
    expect(stored(line)).toMatchObject({ points: [{ x: 35, y: 5 }, { x: 15, y: 35 }] });
    expect((screen.getByLabelText('Turn by (degrees)') as HTMLInputElement).value).toBe('0');
    act(() => void store.undo());
    cleanup();
    show([line.id, rect.id]);
    type('Turn by (degrees)', '90');
    expect(stored(line)).toMatchObject({ points: [{ x: 35, y: 5 }, { x: 15, y: 35 }] });
    expect(stored(rect)).toMatchObject({ rotation: 90 });
    act(() => void store.undo());
    expect([stored(line), stored(rect)]).toEqual([line, rect]);
  });

  it('is not offered while a drawing tool is picked', () => {
    show([rect.id], 'rect');
    expect(screen.queryByLabelText('Angle (degrees)')).toBeNull();
  });
});

describe('the style for new objects', () => {
  it('is changed while a tool is picked, without an undo step', () => {
    show([line.id], 'rect');
    expect(screen.getByTestId('style-target').textContent).toBe('New objects: Rectangle');
    const before = store.getState();
    expect((screen.getByRole('button', { name: 'Border colour: None' }) as HTMLButtonElement).disabled).toBe(true);
    press('Fill colour: Green');
    press('Border colour: None');
    expect(style).toMatchObject({ shapeFill: { color: '#008A3E' }, shapeBorder: false });
    expect(store.getState()).toBe(before);
  });

  it('a filled area cannot lose its fill', () => {
    show([], 'area');
    press('Border colour: Black');
    expect(style.areaBorder).toBe(true);
    expect((screen.getByRole('button', { name: 'Fill colour: None' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
