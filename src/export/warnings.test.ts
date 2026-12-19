import { describe, expect, it } from 'vitest';
import type { SketchObject } from '../model/schema';
import { richProject } from '../test/fixtures';
import { countWarnings, type Judge } from './warnings';

describe('the export warnings', () => {
  const p = richProject();
  const [first] = p.sketches;
  const sketch = first!;

  it('counts what breaks a rule and what is a placeholder, with the sketches, among what is shown', () => {
    const judge: Judge = (o: SketchObject) =>
      o.kind === 'symbol'
        ? { invalid: true, placeholder: false }
        : o.kind === 'tacticalGraphic'
          ? { invalid: false, placeholder: true }
          : undefined;
    expect(countWarnings(p, [{ kind: 'sketch', sketchId: sketch.id }], judge, 0)).toEqual({
      invalid: 1,
      invalidIn: [sketch.name],
      placeholders: 1,
      missingTasks: 0,
    });
  });

  it('leaves out hidden objects and hidden layers, and sketches not in the export', () => {
    const judge: Judge = () => ({ invalid: true, placeholder: false });
    // In the fixture, the hidden text is the only object on a hidden spot; the rest are shown (4).
    expect(countWarnings(p, [{ kind: 'sketch', sketchId: sketch.id }], judge, 0).invalid).toBe(4);
    const hiddenAll = structuredClone(p);
    for (const o of hiddenAll.sketches[0]!.objects) o.hidden = true;
    expect(countWarnings(hiddenAll, [{ kind: 'sketch', sketchId: sketch.id }], judge, 0)).toMatchObject({
      invalid: 0,
      invalidIn: [],
    });
    const other = p.sketches.find((s) => s.id !== sketch.id);
    if (other)
      expect(countWarnings(p, [{ kind: 'sketch', sketchId: other.id }], judge, 3).invalidIn).not.toContain(
        sketch.name,
      );
  });

  it('passes on the tasks the table has no room for', () => {
    expect(countWarnings(p, [{ kind: 'sheet' }], () => undefined, 3).missingTasks).toBe(3);
  });
});
