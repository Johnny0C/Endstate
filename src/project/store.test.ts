import { describe, expect, it } from 'vitest';
import { richProject } from '../test/fixtures';
import { createProjectStore, type ChangeKind } from './store';

function setup() {
  let clock = Date.parse('2026-12-14T16:00:00Z');
  const store = createProjectStore(richProject(), { now: () => new Date((clock += 60_000)) });
  const events: ChangeKind[] = [];
  store.subscribe((k) => events.push(k));
  return { store, events };
}

const frame = (s: ReturnType<typeof setup>['store']) => s.getState().sheet.frames[0]!;

describe('project store: undo and redo', () => {
  it('one commit is one undo step; undo and redo restore exactly', () => {
    const { store } = setup();
    const before = store.getState();
    store.commit((d) => {
      d.title = 'Nieuw';
      d.sheet.blocks.opdracht = { kind: 'text', text: 'Houd de brug.' };
    });
    const after = store.getState();
    expect(after.title).toBe('Nieuw');
    expect(store.undo()).toBe(true);
    expect({ ...store.getState(), modifiedAt: '' }).toEqual({ ...before, modifiedAt: '' });
    expect(store.redo()).toBe(true);
    expect({ ...store.getState(), modifiedAt: '' }).toEqual({ ...after, modifiedAt: '' });
  });

  it('keeps the old state untouched (immutable) and shares unchanged parts', () => {
    const { store } = setup();
    const before = store.getState();
    store.commit((d) => {
      d.title = 'X';
    });
    expect(before.title).toBe('Oefening Noord');
    expect(store.getState().sketches).toBe(before.sketches);
    expect(Object.isFrozen(store.getState())).toBe(true);
  });

  it('a commit that changes nothing is not an undo step', () => {
    const { store, events } = setup();
    expect(store.commit((d) => void d)).toBe(false);
    expect(store.canUndo()).toBe(false);
    expect(events).toEqual([]);
  });

  it('a new commit clears redo', () => {
    const { store } = setup();
    store.commit((d) => void (d.title = 'A'));
    store.undo();
    expect(store.canRedo()).toBe(true);
    store.commit((d) => void (d.title = 'B'));
    expect(store.canRedo()).toBe(false);
    expect(store.redo()).toBe(false);
  });

  it('undo and redo work through many steps in order', () => {
    const { store } = setup();
    for (const t of ['1', '2', '3']) store.commit((d) => void (d.title = t));
    store.undo();
    store.undo();
    expect(store.getState().title).toBe('1');
    store.redo();
    expect(store.getState().title).toBe('2');
    store.undo();
    store.undo();
    expect(store.getState().title).toBe('Oefening Noord');
    expect(store.undo()).toBe(false);
  });

  it('modifiedAt moves forward on commit, undo and redo, and is never undone', () => {
    const { store } = setup();
    const t0 = store.getState().modifiedAt;
    store.commit((d) => void (d.title = 'A'));
    const t1 = store.getState().modifiedAt;
    store.undo();
    const t2 = store.getState().modifiedAt;
    expect(Date.parse(t1)).toBeGreaterThan(Date.parse(t0));
    expect(Date.parse(t2)).toBeGreaterThan(Date.parse(t1));
  });

  it('drops the oldest steps past the history limit', () => {
    const store = createProjectStore(richProject(), { historyLimit: 2 });
    for (const t of ['1', '2', '3']) store.commit((d) => void (d.title = t));
    expect(store.undo() && store.undo()).toBe(true);
    expect(store.undo()).toBe(false);
    expect(store.getState().title).toBe('1');
  });
});

describe('project store: gestures (a drag is one step on release)', () => {
  it('many previews become one undo step', () => {
    const { store, events } = setup();
    const x0 = frame(store).x;
    for (let i = 1; i <= 5; i++) store.preview((d) => void (d.sheet.frames[0]!.x = x0 + i));
    expect(frame(store).x).toBe(x0 + 5);
    expect(store.endGesture()).toBe(true);
    expect(events).toEqual(['preview', 'preview', 'preview', 'preview', 'preview', 'change']);
    store.undo();
    expect(frame(store).x).toBe(x0);
    store.redo();
    expect(frame(store).x).toBe(x0 + 5);
  });

  it('a gesture over several fields undoes all of them in the right order', () => {
    const { store } = setup();
    const before = structuredClone(frame(store));
    store.preview((d) => void Object.assign(d.sheet.frames[0]!, { x: 1, w: 50 }));
    store.preview((d) => void Object.assign(d.sheet.frames[0]!, { x: 2, y: 3 }));
    store.endGesture();
    store.undo();
    expect(frame(store)).toEqual(before);
  });

  it('repeated previews of the same values, mixed with others, undo and redo exactly', () => {
    const { store } = setup();
    const before = structuredClone(frame(store));
    const set = (v: object) => store.preview((d) => void Object.assign(d.sheet.frames[0]!, v));
    set({ x: 1 });
    set({ x: 2, y: 2 });
    set({ x: 3, y: 3 });
    set({ x: 4, y: 4 });
    set({ w: 60 });
    set({ x: 5, y: 5 });
    store.endGesture();
    const after = structuredClone(frame(store));
    expect(after).toMatchObject({ x: 5, y: 5, w: 60 });
    store.undo();
    expect(frame(store)).toEqual(before);
    store.redo();
    expect(frame(store)).toEqual(after);
    expect(store.canRedo()).toBe(false);
  });

  it('cancel puts everything back and leaves no step', () => {
    const { store } = setup();
    const before = store.getState();
    store.preview((d) => void (d.sheet.frames[0]!.x = 99));
    store.cancelGesture();
    expect(store.getState()).toEqual(before);
    expect(store.canUndo()).toBe(false);
  });

  it('a commit or undo during a gesture first closes the gesture as its own step', () => {
    const { store } = setup();
    store.preview((d) => void (d.sheet.frames[0]!.x = 99));
    store.commit((d) => void (d.title = 'A'));
    store.undo();
    expect(store.getState().title).toBe('Oefening Noord');
    expect(frame(store).x).toBe(99);
    store.undo();
    expect(frame(store).x).toBe(10);
  });
});
