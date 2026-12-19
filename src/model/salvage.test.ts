// The read-only view of a damaged project (stage 7.4, owner 2026-12-19): what fails is left out.
import { describe, expect, it } from 'vitest';
import { richProject } from '../test/fixtures';
import { salvageProject } from './salvage';

const frameSketch = (p: ReturnType<typeof richProject>) => p.sketches.find((s) => s.objects.length > 0)!;

describe('salvage for the read-only view', () => {
  it('leaves a valid project as it is', () => {
    const p = richProject();
    expect(salvageProject(p)).toEqual({ project: p, leftOut: 0 });
  });

  it('leaves out one broken object, and its id in its layer, and keeps the rest', () => {
    const p = richProject();
    const sketch = frameSketch(p);
    const broken = sketch.objects[2]!;
    (broken as unknown as Record<string, unknown>).shape = 'bogus';
    const s = salvageProject(p)!;
    const kept = s.project.sketches.find((x) => x.id === sketch.id)!;
    expect(kept.objects.map((o) => o.id)).toEqual(sketch.objects.filter((o) => o !== broken).map((o) => o.id));
    expect(JSON.stringify(kept.layerTree)).not.toContain(broken.id);
    expect(s.leftOut).toBe(2);
    expect(s.project.title).toBe(p.title);
  });

  it('leaves out a frame whose sketch is missing, and keeps the other sketches', () => {
    const p = richProject();
    p.sheet.frames[0]!.sketchId = 'gone';
    const s = salvageProject(p)!;
    expect(s.project.sheet.frames).toEqual([]);
    expect(s.project.sketches.length).toBe(p.sketches.length);
    expect(s.leftOut).toBe(1);
  });

  it('leaves out the whole-page sketch whose sketch is gone, and gives up on a broken paper', () => {
    const p = richProject();
    const sketch = frameSketch(p);
    p.sheet.frames = [];
    p.sheet.pageSketch = { sketchId: sketch.id };
    const raw = JSON.parse(JSON.stringify(p));
    delete raw.sketches.find((x: { id: string }) => x.id === sketch.id).objects;
    const s = salvageProject(raw)!;
    expect(s.project.sheet.pageSketch).toBeUndefined();
    expect(s.project.sketches.some((x) => x.id === sketch.id)).toBe(false);
    expect(s.leftOut).toBeGreaterThanOrEqual(2); // also the links to it from phases and tasks
    expect(salvageProject({ ...raw, paper: 'A9' })).toBeUndefined();
    const noTitle = JSON.parse(JSON.stringify(p));
    delete noTitle.title;
    expect(salvageProject(noTitle)).toBeUndefined();
  });

  it('leaves out a sketch whose objects are missing, then the frame that showed it', () => {
    const p = richProject();
    const sketch = frameSketch(p);
    const raw = JSON.parse(JSON.stringify(p));
    delete raw.sketches.find((x: { id: string }) => x.id === sketch.id).objects;
    const s = salvageProject(raw)!;
    expect(s.project.sketches.some((x) => x.id === sketch.id)).toBe(false);
    expect(s.project.sheet.frames.some((f) => f.sketchId === sketch.id)).toBe(false);
  });

  it('shows nothing when the paper, title or layout is broken, or the version is another', () => {
    expect(salvageProject({ ...richProject(), paper: 'A4' })).toBeUndefined();
    expect(salvageProject({ ...richProject(), title: 5 })).toBeUndefined();
    expect(salvageProject({ ...richProject(), schemaVersion: 3 })).toBeUndefined();
    expect(salvageProject('nonsense')).toBeUndefined();
  });

  it('migrates older stored data first (version 1, stage 8.4)', () => {
    const raw = { ...richProject(), schemaVersion: 1 };
    expect(salvageProject(raw)?.project.schemaVersion).toBe(2);
    expect(raw.schemaVersion).toBe(1);
  });

  it('never changes the stored data it was given', () => {
    const p = richProject();
    frameSketch(p).objects[0]!.id = '';
    const before = JSON.stringify(p);
    salvageProject(p);
    expect(JSON.stringify(p)).toBe(before);
  });
});
