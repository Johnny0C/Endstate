// Cross-entity rules of the stored format, checked on every load after the structure is valid.
// Nothing here repairs data: every problem is reported, with a path, and the load is refused.
import { t } from '../i18n/t';
import { pageSizeMm } from './paper';
import type { LayerNode, Project, ProjectTemplate } from './schema';
import { blocksOf, checkRule8, splitSizeProblem, walkLayout, type RuleIssue } from './template';

/** At most 10 layers per sketch; folders do not count (decision 2). */
export const MAX_LAYERS_PER_SKETCH = 10;

/** Size equality tolerance in mm (floating point only; sizes are typed or dragged in mm). */
const MM_EPS = 1e-6;
const same = (a: number, b: number) => Math.abs(a - b) <= MM_EPS;

export function countLayers(tree: readonly LayerNode[]): number {
  return tree.reduce((n, node) => n + (node.kind === 'layer' ? 1 : countLayers(node.children)), 0);
}

function walkLayers(tree: readonly LayerNode[], path: (string | number)[]) {
  const out: { node: LayerNode; path: (string | number)[] }[] = [];
  tree.forEach((node, i) => {
    const p = [...path, i];
    out.push({ node, path: p });
    if (node.kind === 'folder') out.push(...walkLayers(node.children, [...p, 'children']));
  });
  return out;
}

/** Checks the sheet against its own template: rule 8, divider sizes, labels, block contents. */
function sheetIssues(p: Project, issues: RuleIssue[]) {
  const { sheet } = p;
  const tpl = sheet.template;
  const rule8 = checkRule8(tpl, p.mode);
  if (rule8) issues.push({ path: ['sheet', 'template'], message: rule8 });

  const splits = new Map(
    walkLayout(tpl.root).flatMap(({ node }) => (node.type === 'split' ? [[node.id, node] as const] : [])),
  );
  for (const [id, sizes] of Object.entries(sheet.splitSizes)) {
    const split = splits.get(id);
    if (!split) {
      issues.push({ path: ['sheet', 'splitSizes', id], message: t('validation.splitUnknown', { id }) });
      continue;
    }
    const problem = splitSizeProblem(sizes, split.children.length);
    if (problem) issues.push({ path: ['sheet', 'splitSizes', id], message: problem });
  }

  const blocks = blocksOf(tpl);
  for (const block of blocks) {
    for (const key of [block.labelKey, ...(block.fields ?? []).map((f) => f.labelKey)]) {
      if (key !== undefined && !(key in sheet.labels)) {
        issues.push({ path: ['sheet', 'labels'], message: t('validation.labelMissing', { key }) });
      }
    }
    const content = sheet.blocks[block.id];
    const path = ['sheet', 'blocks', block.id];
    if (!content) {
      issues.push({ path, message: t('validation.blockMissing', { id: block.id }) });
    } else if (content.kind !== block.kind) {
      issues.push({ path, message: t('validation.blockKind', { id: block.id, kind: block.kind }) });
    } else if (content.kind === 'fields') {
      const expected = (block.fields ?? []).map((f) => f.id).sort();
      const actual = Object.keys(content.fields).sort();
      if (expected.join('|') !== actual.join('|')) {
        issues.push({
          path,
          message: t('validation.blockFields', { id: block.id, fields: expected.join(', ') }),
        });
      }
    }
  }
  const blockIds = new Set(blocks.map((b) => b.id));
  for (const id of Object.keys(sheet.blocks)) {
    if (!blockIds.has(id))
      issues.push({ path: ['sheet', 'blocks', id], message: t('validation.blockUnknown', { id }) });
  }

  // Frames and the page sketch.
  const sketches = new Map(p.sketches.map((s) => [s.id, s]));
  const shown = new Set<string>();
  // A blank canvas's sketch area is the whole page (decision 21), so its frames are allowed.
  const hasArea = blocks.some((b) => b.kind === 'sketchArea') || p.mode === 'blankCanvas';
  sheet.frames.forEach((frame, i) => {
    const path = ['sheet', 'frames', i];
    if (!hasArea) issues.push({ path, message: t('validation.frameNoArea') });
    const sketch = sketches.get(frame.sketchId);
    if (!sketch) {
      issues.push({ path, message: t('validation.sketchMissing', { id: frame.sketchId }) });
      return;
    }
    if (shown.has(frame.sketchId))
      issues.push({ path, message: t('validation.sketchShownTwice', { id: frame.sketchId }) });
    shown.add(frame.sketchId);
    // A frame shows its sketch at 1:1, so their sizes are the same thing (decision 18).
    if (!same(frame.w, sketch.widthMm) || !same(frame.h, sketch.heightMm)) {
      issues.push({ path, message: t('validation.frameSize', { id: sketch.id }) });
    }
  });
  if (sheet.pageSketch) {
    const path = ['sheet', 'pageSketch'];
    const { sketchId } = sheet.pageSketch;
    const sketch = sketches.get(sketchId);
    if (!sketch) {
      issues.push({ path, message: t('validation.sketchMissing', { id: sketchId }) });
    } else {
      if (shown.has(sketchId))
        issues.push({ path, message: t('validation.sketchShownTwice', { id: sketchId }) });
      const page = pageSizeMm(p.paper);
      if (!same(sketch.widthMm, page.w) || !same(sketch.heightMm, page.h)) {
        issues.push({ path, message: t('validation.pageSketchSize', { id: sketchId }) });
      }
    }
  } else if (p.mode === 'blankCanvas') {
    issues.push({ path: ['sheet'], message: t('validation.blankNeedsPage') });
  }
}

function sketchIssues(p: Project, issues: RuleIssue[]) {
  const phaseIds = new Set(p.phases.map((ph) => ph.id));
  p.sketches.forEach((sketch, si) => {
    const base = ['sketches', si];
    const layers = walkLayers(sketch.layerTree, [...base, 'layerTree']);
    const count = countLayers(sketch.layerTree);
    if (count > MAX_LAYERS_PER_SKETCH) {
      issues.push({
        path: [...base, 'layerTree'],
        message: t('validation.tooManyLayers', { count, max: MAX_LAYERS_PER_SKETCH }),
      });
    }
    const objects = new Map(sketch.objects.map((o) => [o.id, o]));
    const placed = new Set<string>();
    for (const { node, path } of layers) {
      if (node.kind !== 'layer') continue;
      // Each problem points at its entry in the list, so a report (and the read-only view) names it.
      node.objectIds.forEach((objectId, k) => {
        const at = [...path, 'objectIds', k];
        const obj = objects.get(objectId);
        if (!obj) issues.push({ path: at, message: t('validation.layerObjectMissing', { id: objectId }) });
        else if (obj.layerId !== node.id)
          issues.push({ path: at, message: t('validation.layerObjectMismatch', { id: objectId }) });
        if (placed.has(objectId))
          issues.push({ path: at, message: t('validation.objectTwice', { id: objectId }) });
        placed.add(objectId);
      });
    }
    const layerIds = new Set(layers.flatMap(({ node }) => (node.kind === 'layer' ? [node.id] : [])));
    sketch.objects.forEach((obj, oi) => {
      if (obj.kind === 'symbol' && obj.attach && objects.get(obj.attach.to)?.kind !== 'tacticalGraphic')
        issues.push({ path: [...base, 'objects', oi], message: t('validation.attachMissing', { id: obj.id }) });
      if (obj.layerId === undefined) return; // the base level
      const path = [...base, 'objects', oi];
      if (!layerIds.has(obj.layerId))
        issues.push({ path, message: t('validation.objectLayerMissing', { id: obj.layerId }) });
      else if (!placed.has(obj.id))
        issues.push({ path, message: t('validation.objectNotInLayer', { id: obj.id }) });
    });
    sketch.phaseIds.forEach((id, i) => {
      if (!phaseIds.has(id))
        issues.push({ path: [...base, 'phaseIds', i], message: t('validation.phaseMissing', { id }) });
    });
  });
}

function referenceAndTimeIssues(p: Project, issues: RuleIssue[]) {
  const phaseIds = new Set(p.phases.map((ph) => ph.id));
  const sketchIds = new Set(p.sketches.map((s) => s.id));
  const ref = (path: (string | number)[], phaseId?: string, sketchId?: string) => {
    if (phaseId !== undefined && !phaseIds.has(phaseId))
      issues.push({ path, message: t('validation.phaseMissing', { id: phaseId }) });
    if (sketchId !== undefined && !sketchIds.has(sketchId))
      issues.push({ path, message: t('validation.sketchMissing', { id: sketchId }) });
  };
  const order = (path: (string | number)[], start?: string, end?: string) => {
    if (start !== undefined && end !== undefined && Date.parse(end) < Date.parse(start)) {
      issues.push({ path, message: t('validation.endBeforeStart') });
    }
  };
  const oneStart = (path: (string | number)[], item: { start?: string | undefined; startTime?: string | undefined }) => {
    if (item.start !== undefined && item.startTime !== undefined)
      issues.push({ path, message: t('validation.startTwice') });
  };
  p.phases.forEach((ph, i) => {
    order(['phases', i], ph.start, ph.end);
    oneStart(['phases', i], ph);
  });
  p.tasks.forEach((task, i) => {
    ref(['tasks', i], task.phaseId, task.sketchId);
    order(['tasks', i], task.start, task.end);
    oneStart(['tasks', i], task);
  });
  order(['timeline'], p.timeline.start, p.timeline.end);
  p.timeline.entries.forEach((e, i) => {
    const path = ['timeline', 'entries', i];
    ref(path, e.phaseId, e.sketchId);
    if (e.kind === 'milestone' && e.end !== undefined)
      issues.push({ path, message: t('validation.milestoneEnd') });
    order(path, e.time, e.end);
  });
}

/** Every entity id in the project is unique (UUIDv7 never collides, so a repeat means damage). */
function uniqueIdIssues(p: Project, issues: RuleIssue[]) {
  const seen = new Set<string>();
  const add = (id: string, path: (string | number)[]) => {
    if (seen.has(id)) issues.push({ path, message: t('validation.duplicateId', { id }) });
    seen.add(id);
  };
  add(p.id, ['id']);
  p.sheet.frames.forEach((f, i) => add(f.id, ['sheet', 'frames', i]));
  p.sketches.forEach((s, si) => {
    add(s.id, ['sketches', si]);
    for (const { node, path } of walkLayers(s.layerTree, ['sketches', si, 'layerTree'])) add(node.id, path);
    s.objects.forEach((o, oi) => add(o.id, ['sketches', si, 'objects', oi]));
  });
  p.phases.forEach((x, i) => add(x.id, ['phases', i]));
  p.tasks.forEach((x, i) => add(x.id, ['tasks', i]));
  p.timeline.entries.forEach((x, i) => add(x.id, ['timeline', 'entries', i]));
}

export function projectIntegrityIssues(p: Project): RuleIssue[] {
  const issues: RuleIssue[] = [];
  uniqueIdIssues(p, issues);
  sheetIssues(p, issues);
  sketchIssues(p, issues);
  referenceAndTimeIssues(p, issues);
  return issues;
}

/** A project template keeps structure only: no objects in its layers (data model §9). */
export function projectTemplateIssues(tpl: ProjectTemplate): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const rule8 = checkRule8(tpl.sheet.template, tpl.mode);
  if (rule8) issues.push({ path: ['sheet', 'template'], message: rule8 });
  const n = tpl.sketches.length;
  const used = new Set<number>();
  const claimIndex = (index: number, path: (string | number)[]) => {
    if (index >= n) issues.push({ path, message: t('validation.templateSketchIndex', { index }) });
    if (used.has(index)) issues.push({ path, message: t('validation.templateSketchTwice', { index }) });
    used.add(index);
  };
  tpl.sheet.frames.forEach((f, i) => claimIndex(f.sketchIndex, ['sheet', 'frames', i]));
  if (tpl.sheet.pageSketchIndex !== undefined)
    claimIndex(tpl.sheet.pageSketchIndex, ['sheet', 'pageSketchIndex']);
  tpl.sketches.forEach((s, si) => {
    if (countLayers(s.layerTree) > MAX_LAYERS_PER_SKETCH) {
      issues.push({
        path: ['sketches', si, 'layerTree'],
        message: t('validation.tooManyLayers', {
          count: countLayers(s.layerTree),
          max: MAX_LAYERS_PER_SKETCH,
        }),
      });
    }
    for (const { node, path } of walkLayers(s.layerTree, ['sketches', si, 'layerTree'])) {
      if (node.kind === 'layer' && node.objectIds.length > 0) {
        issues.push({ path, message: t('validation.templateHasObjects') });
      }
    }
  });
  return issues;
}
