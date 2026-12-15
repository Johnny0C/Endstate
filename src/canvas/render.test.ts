// How sketches are drawn (plan 3, stage 3.1).
import { describe, expect, it } from 'vitest';
import type { LayerNode, Sketch, SketchObject } from '../model/schema';
import {
  arrowHead,
  arrowLength,
  dashArray,
  drawOrder,
  layoutText,
  PT_TO_MM,
  shaftPoints,
  splitColor,
  strokeAttrs,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING_MM,
  wrapWords,
} from './render';

const stroke = { color: '#000000', widthMm: 0.5, dash: 'solid' as const };
const line = (id: string, layerId?: string, hidden = false): SketchObject => ({
  id,
  ...(layerId ? { layerId } : {}),
  hidden,
  locked: false,
  kind: 'drawing',
  shape: 'line',
  points: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ],
  stroke,
});
const layer = (id: string, objectIds: string[], visible = true, opacity = 1): LayerNode => ({
  kind: 'layer',
  id,
  name: id,
  visible,
  locked: false,
  opacity,
  objectIds,
});
const sketch = (layerTree: LayerNode[], objects: SketchObject[]): Sketch => ({
  id: 's',
  name: 'S',
  widthMm: 100,
  heightMm: 70,
  layerTree,
  objects,
  phaseIds: [],
});

describe('drawOrder (data model §4)', () => {
  it('draws the base level first, then layers from the bottom of the tree up', () => {
    const s = sketch(
      [layer('top', ['c']), layer('bottom', ['b'])],
      [line('a'), line('b', 'bottom'), line('c', 'top')],
    );
    expect(drawOrder(s).map((g) => [g.key, g.objects.map((o) => o.id)])).toEqual([
      ['base', ['a']],
      ['bottom', ['b']],
      ['top', ['c']],
    ]);
  });

  it('keeps the z-order inside a layer (first = bottom) and base order from Sketch.objects', () => {
    const s = sketch([layer('L', ['y', 'x'])], [line('b2'), line('x', 'L'), line('b1'), line('y', 'L')]);
    const groups = drawOrder(s);
    expect(groups[0]?.objects.map((o) => o.id)).toEqual(['b2', 'b1']);
    expect(groups[1]?.objects.map((o) => o.id)).toEqual(['y', 'x']);
  });

  it('leaves out hidden layers, layers in hidden folders, and hidden objects', () => {
    const folder: LayerNode = {
      kind: 'folder',
      id: 'F',
      name: 'F',
      expanded: true,
      visible: false,
      locked: false,
      children: [layer('inFolder', ['f'])],
    };
    const s = sketch(
      [folder, layer('hiddenLayer', ['h'], false), layer('shown', ['v', 'gone'])],
      [line('f', 'inFolder'), line('h', 'hiddenLayer'), line('v', 'shown'), line('gone', 'shown', true)],
    );
    expect(drawOrder(s).map((g) => [g.key, g.objects.map((o) => o.id)])).toEqual([
      ['base', []],
      ['shown', ['v']],
    ]);
  });

  it('a layer in a visible folder is drawn, at its place in the tree, with its opacity', () => {
    const folder: LayerNode = {
      kind: 'folder',
      id: 'F',
      name: 'F',
      expanded: false,
      visible: true,
      locked: false,
      children: [layer('a', ['1'], true, 0.5), layer('b', ['2'])],
    };
    const s = sketch([layer('top', ['3']), folder], [line('1', 'a'), line('2', 'b'), line('3', 'top')]);
    const groups = drawOrder(s);
    expect(groups.map((g) => g.key)).toEqual(['base', 'b', 'a', 'top']);
    expect(groups.find((g) => g.key === 'a')?.opacity).toBe(0.5);
  });
});

describe('colours and strokes (master prompt §6.3)', () => {
  it('splits an alpha channel into an opacity', () => {
    expect(splitColor('#FF0000')).toEqual({ color: '#FF0000', opacity: 1 });
    expect(splitColor('#0070C080')).toEqual({ color: '#0070C0', opacity: 0.502 });
  });

  it('dash patterns grow with the line width and never get too small', () => {
    expect(dashArray('solid', 1)).toBeUndefined();
    expect(dashArray('dashed', 1)).toBe('3 2');
    expect(dashArray('dashed', 0.1)).toBe('1.5 1');
    expect(dashArray('dotted', 1)).toBe('0 2');
    expect(dashArray([2, 1], 1)).toBe('2 1');
  });

  it('dotted lines get round caps so the dots show', () => {
    expect(strokeAttrs({ ...stroke, dash: 'dotted' }).strokeLinecap).toBe('round');
    expect(strokeAttrs(stroke).strokeLinecap).toBe('butt');
    expect(strokeAttrs({ ...stroke, color: '#00000080' }).strokeOpacity).toBe(0.502);
  });
});

describe('arrowheads (master prompt §6.1)', () => {
  it('points along the last segment, sized by the line width', () => {
    const head = arrowHead({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.5);
    expect(head?.[0]).toEqual({ x: 10, y: 0 });
    const l = arrowLength(0.5);
    expect(head?.[1].x).toBeCloseTo(10 - l);
    expect(head?.[2].x).toBeCloseTo(10 - l);
    expect(Math.abs((head?.[1].y ?? 0) - (head?.[2].y ?? 0))).toBeCloseTo(l * 0.9);
  });

  it('has no head when the segment has no length', () => {
    expect(arrowHead({ x: 1, y: 1 }, { x: 1, y: 1 }, 0.5)).toBeUndefined();
  });

  it('pulls the line back under filled heads only', () => {
    const p = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ];
    const pull = arrowLength(0.5) * 0.6;
    expect(shaftPoints(p, 'none', 'filled', 0.5)[1]?.x).toBeCloseTo(20 - pull);
    expect(shaftPoints(p, 'filled', 'open', 0.5)[0]?.x).toBeCloseTo(pull);
    expect(shaftPoints(p, 'filled', 'open', 0.5)[1]?.x).toBe(20);
    expect(p[1]?.x).toBe(20); // the stored points are not changed
  });
});

describe('text layout (master prompt §6.6)', () => {
  // A fake measure: 0.5 em per character.
  const measure = (s: string, f: { sizePt: number }) => s.length * 0.5 * f.sizePt * PT_TO_MM;
  const font = { family: 'Roboto', sizePt: 10, bold: false, italic: false, align: 'left' as const };
  const em = 10 * PT_TO_MM;

  it('wraps words to the width; a word wider than the line gets a line of its own', () => {
    const width = (s: string) => s.length;
    expect(wrapWords('aa bb cc', 5, width)).toEqual(['aa bb', 'cc']);
    expect(wrapWords('aaaaaaaa b', 5, width)).toEqual(['aaaaaaaa', 'b']);
  });

  it('without a box, only typed line breaks start new lines, and the box fits the widest line', () => {
    const l = layoutText('one two\nthree', font, undefined, measure);
    expect(l.lines).toEqual(['one two', 'three']);
    expect(l.w).toBeCloseTo(7 * 0.5 * em);
    expect(l.h).toBeCloseTo(2 * em * TEXT_LINE_HEIGHT);
    expect(l.anchor).toBe('start');
  });

  it('with a box, lines wrap inside the padding and alignment sets the anchor', () => {
    const boxW = 4 * 0.5 * em + 2 * TEXT_PADDING_MM + 0.01; // room for 4 characters
    const l = layoutText('ab cd ef', { ...font, align: 'right' }, boxW, measure);
    expect(l.lines).toEqual(['ab', 'cd', 'ef']);
    expect(l.anchor).toBe('end');
    expect(l.anchorX).toBeCloseTo(boxW - TEXT_PADDING_MM);
    const c = layoutText('ab', { ...font, align: 'center' }, 20, measure);
    expect(c.anchor).toBe('middle');
    expect(c.anchorX).toBe(10);
  });
});
