// Phase lines (decision 60, stage R2): positions, limits, a new line, order, and the recipes.
import { describe, expect, it } from 'vitest';
import { ProjectSchema, type Project } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { clampLine, linePositions, newLineAt, phaseColumns } from './lines';
import { addPhase, deletePhase, movePhase, setPhaseLine } from './ops';

const NEW = '0193c5a0-0000-7000-8000-000000000001';
const lines = (p: Project) => p.phases.map((x) => x.lineAt);
const names = (p: Project) => p.phases.map((x) => x.name);
const close = (a: readonly (number | undefined)[], b: readonly number[]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 9));
};

describe('where the lines stand', () => {
  it('uses stored positions, and spreads the missing ones evenly', () => {
    expect(linePositions([])).toEqual([]);
    expect(linePositions([{}])).toEqual([0.5]);
    close(linePositions([{}, {}, {}]), [0.25, 0.5, 0.75]);
    close(linePositions([{ lineAt: 0.2 }, {}, { lineAt: 0.8 }]), [0.2, 0.5, 0.8]);
    // After the last stored one, missing ones go towards the right edge.
    close(linePositions([{ lineAt: 0.6 }, {}]), [0.6, 0.8]);
  });

  it('treats a stored position that does not come after the one before as missing', () => {
    close(linePositions([{ lineAt: 0.6 }, { lineAt: 0.3 }, { lineAt: 0.9 }]), [0.6, 0.75, 0.9]);
    close(linePositions([{ lineAt: 0 }, { lineAt: 0.5 }]), [0.25, 0.5]);
  });

  it('puts a new line in the middle, or halfway between the last line and the right edge', () => {
    expect(newLineAt([])).toBe(0.5);
    expect(newLineAt([0.5])).toBe(0.75);
    expect(newLineAt([0.2, 0.6])).toBeCloseTo(0.8, 9);
  });

  it('keeps a line away from its neighbours and the left edge; the last one may reach the right edge', () => {
    const at = [0.2, 0.5, 0.8];
    expect(clampLine(at, 1, 0.1, 0.01)).toBeCloseTo(0.21, 9);
    expect(clampLine(at, 1, 0.95, 0.01)).toBeCloseTo(0.79, 9);
    expect(clampLine(at, 0, -1, 0.01)).toBeCloseTo(0.01, 9);
    expect(clampLine(at, 2, 2, 0.01)).toBe(1);
    expect(clampLine(at, 1, 0.4, 0.01)).toBe(0.4);
    // No room between its neighbours: it stays.
    expect(clampLine([0.5, 0.505, 0.51], 1, 0.6, 0.01)).toBe(0.505);
  });

  it('gives each phase a column from the line before it (or the left edge) to its own line', () => {
    expect(phaseColumns([0.3, 0.7])).toEqual([
      { from: 0, to: 0.3 },
      { from: 0.3, to: 0.7 },
    ]);
  });
});

describe('changes to the lines', () => {
  it('stores every line when a phase is added, so none moves by itself', () => {
    const store = createProjectStore(richProject());
    store.commit(addPhase(NEW, 'Fase 3'));
    close(lines(store.getState()), [1 / 3, 2 / 3, 5 / 6]);
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);
  });

  it('moves a line within its limits, as one undo step', () => {
    const store = createProjectStore(richProject());
    const [a, b] = store.getState().phases.map((p) => p.id);
    store.commit(setPhaseLine(b!, 0.9, 0.01));
    close(lines(store.getState()), [1 / 3, 0.9]);
    store.commit(setPhaseLine(b!, 0.1, 0.01));
    close(lines(store.getState()), [1 / 3, 1 / 3 + 0.01]);
    store.commit(setPhaseLine(a!, -5, 0.01));
    close(lines(store.getState()), [0.01, 1 / 3 + 0.01]);
    store.undo();
    store.undo();
    close(lines(store.getState()), [1 / 3, 0.9]);
    store.undo();
    expect(lines(store.getState())).toEqual([undefined, undefined]);
    expect(store.commit(setPhaseLine('nope', 0.5, 0.01))).toBe(false);
  });

  it('keeps the lines where they are when a phase moves in the list: the name moves to the other column', () => {
    const store = createProjectStore(richProject());
    const [a, b] = store.getState().phases.map((p) => p.id);
    store.commit(setPhaseLine(a!, 0.2, 0.01));
    store.commit(setPhaseLine(b!, 0.7, 0.01));
    store.commit(movePhase(b!, a));
    expect(names(store.getState())).toEqual(['Fase 2', 'Fase 1']);
    close(lines(store.getState()), [0.2, 0.7]);
  });

  it('removes the line of a deleted phase; the others stay', () => {
    const store = createProjectStore(richProject());
    store.commit(addPhase(NEW, 'Fase 3'));
    const id = store.getState().phases[1]!.id;
    store.commit(deletePhase(id));
    close(lines(store.getState()), [1 / 3, 5 / 6]);
  });
});
