// Test fixtures (not part of the app bundle: only tests import this).
import { uuidv7 } from '../model/ids';
import type { Project, SketchObject } from '../model/schema';
import { createProject, newSketch } from '../project/factory';

/** Deterministic, increasing UUIDv7 ids. */
export function idMaker(start = Date.UTC(2026, 11, 14, 16, 0, 0)) {
  let n = 0;
  return () => {
    n++;
    return uuidv7(start + n, (b) => b.fill(n % 256));
  };
}

export const NOW = new Date('2026-12-14T16:00:00Z');

/**
 * A planning-sheet project that uses every stored entity kind: a frame with a sketch that has a
 * folder, layers and all object kinds (some on the base level), a page sketch, phases, a task and
 * timeline entries. Valid by construction.
 */
export function richProject(): Project {
  const id = idMaker();
  const p = createProject({
    mode: 'planningSheet',
    paper: { kind: 'iso', size: 'A3', orientation: 'landscape' },
    title: 'Oefening Noord',
    now: NOW,
    newId: id,
  });
  const phaseA = {
    id: id(),
    name: 'Fase 1',
    start: '2026-12-15T06:00:00+01:00',
    end: '2026-12-15T17:00:00+01:00',
  };
  const phaseB = { id: id(), name: 'Fase 2', color: '#3366cc' };
  p.phases.push(phaseA, phaseB);

  const sketch = newSketch('Initial situation', 120, 80, id());
  sketch.phaseIds.push(phaseA.id, phaseB.id);
  const layer1 = id();
  const layer2 = id();
  const sidc = {
    version: '14',
    context: '0',
    standardIdentity: '3',
    symbolSet: '10',
    status: '0',
    hqTfDummy: '0',
    amplifier: '16',
    entity: '121100',
    sector1: '00',
    sector2: '00',
    commonSector1: '0',
    commonSector2: '0',
  } as const;
  const stroke = { color: '#000000', widthMm: 0.5, dash: 'solid' } as const;
  const objects: SketchObject[] = [
    {
      id: id(),
      kind: 'symbol',
      layerId: layer1,
      hidden: false,
      locked: false,
      sidc,
      x: 40,
      y: 30,
      sizeMm: 12,
      modifiers: { T: '1-11' },
    },
    {
      id: id(),
      kind: 'tacticalGraphic',
      hidden: false,
      locked: false,
      sidc: { ...sidc, symbolSet: '25', amplifier: '00', entity: '140100' },
      points: [
        { x: 0, y: 10 },
        { x: 120, y: 12 },
      ],
      modifiers: {},
    },
    {
      id: id(),
      kind: 'drawing',
      shape: 'rect',
      layerId: layer2,
      hidden: false,
      locked: true,
      x: 5,
      y: 5,
      w: 20,
      h: 10,
      rotation: 0,
      stroke,
      fill: { color: '#ffcc0080' },
    },
    {
      id: id(),
      kind: 'drawing',
      shape: 'line',
      hidden: false,
      locked: false,
      points: [
        { x: 1, y: 1 },
        { x: 9, y: 9 },
      ],
      stroke: { ...stroke, dash: [2, 1] },
      endArrow: 'filled',
    },
    {
      id: id(),
      kind: 'drawing',
      shape: 'text',
      layerId: layer2,
      name: 'note',
      hidden: true,
      locked: false,
      x: 60,
      y: 70,
      rotation: 15,
      text: 'Linie\nNoord',
      color: '#202020',
      font: { family: 'Arimo', sizePt: 10, bold: true, italic: false, underline: false, align: 'left' },
    },
  ];
  sketch.objects = objects;
  sketch.layerTree = [
    {
      kind: 'folder',
      id: id(),
      name: 'Eigen troepen',
      expanded: true,
      visible: true,
      locked: false,
      children: [
        {
          kind: 'layer',
          id: layer1,
          name: 'Eenheden',
          visible: true,
          locked: false,
          opacity: 1,
          objectIds: [objects[0]!.id],
        },
      ],
    },
    {
      kind: 'layer',
      id: layer2,
      name: 'Notities',
      visible: true,
      locked: false,
      opacity: 0.6,
      objectIds: [objects[2]!.id, objects[4]!.id],
    },
  ];
  p.sketches.push(sketch);
  p.sheet.frames.push({ id: id(), sketchId: sketch.id, x: 10, y: 5, w: 120, h: 80 });

  const page = newSketch('Kaart', 420, 297, id());
  p.sketches.push(page);
  p.sheet.pageSketch = { sketchId: page.id };

  p.sheet.blocks.opdracht = { kind: 'text', text: 'Beveilig brug X.\nUiterlijk 1700.' };
  p.sheet.blocks.rolEffectEndstate = {
    kind: 'fields',
    fields: { rol: 'Voorhoede', effect: 'Vertragen', endstate: 'Brug in eigen hand' },
  };
  p.sheet.splitSizes.rows = [0.2, 0.1, 0.4, 0.15, 0.15];
  p.sheet.labels.opdracht = 'Mission';

  p.tasks.push({
    id: id(),
    name: 'Verken route',
    responsible: 'A-Cie',
    start: '2026-12-15T07:00:00+01:00',
    sketchId: sketch.id,
    phaseId: phaseA.id,
  });
  p.timeline = {
    start: '2026-12-15T00:00:00+01:00',
    end: '2026-12-16T00:00:00+01:00',
    entries: [
      {
        id: id(),
        kind: 'milestone',
        time: '2026-12-15T12:00:00+01:00',
        label: 'Brug bereikt',
        phaseId: phaseA.id,
      },
      {
        id: id(),
        kind: 'event',
        time: '2026-12-15T13:00:00+01:00',
        end: '2026-12-15T15:00:00+01:00',
        label: 'Vuursteun',
        sketchId: sketch.id,
      },
    ],
  };
  return p;
}
