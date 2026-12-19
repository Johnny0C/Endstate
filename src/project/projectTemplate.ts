// Project templates (data model §9, decision 19, stage 7.5): the structure of a project without
// its content, and new projects made from one. Pure.
// Kept: mode, paper, the sheet's layout, divider sizes and labels, the frames and the page sketch,
// each sketch's name, size and layer structure, and the phases' names, descriptions and line places.
// Never kept: objects, block texts, tasks, timeline entries, times, phase links of sketches.
import { t } from '../i18n/t';
import {
  CURRENT_SCHEMA_VERSION,
  TEMPLATE_SCHEMA_VERSION,
  ProjectSchema,
  ProjectTemplateSchema,
  type LayerNode,
  type Project,
  type ProjectTemplate,
} from '../model/schema';
import { isoInAmsterdam } from '../model/time';
import { emptyContent, newSketch } from './factory';

/** The layer and folder structure, with every layer emptied. */
function emptyLayers(nodes: LayerNode[]): LayerNode[] {
  return nodes.map((n) =>
    n.kind === 'layer' ? { ...n, objectIds: [] } : { ...n, children: emptyLayers(n.children) },
  );
}

/** A template from a project (what is on screen). Validated before it is returned. */
export function templateFromProject(
  project: Project,
  name: string,
  newId: () => string,
  now: Date = new Date(),
): ProjectTemplate {
  const index = new Map(project.sketches.map((s, i) => [s.id, i]));
  const at = (sketchId: string) => {
    const i = index.get(sketchId);
    // A valid project has no frame without its sketch (integrity), so this cannot happen.
    if (i === undefined) throw new Error(`Sketch ${sketchId} is missing.`);
    return i;
  };
  const { sheet } = project;
  const template: ProjectTemplate = {
    id: newId(),
    name: name.trim(),
    createdAt: isoInAmsterdam(now),
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    mode: project.mode,
    paper: structuredClone(project.paper),
    sheet: {
      template: structuredClone(sheet.template),
      splitSizes: structuredClone(sheet.splitSizes),
      labels: { ...sheet.labels },
      frames: sheet.frames.map(({ sketchId, x, y, w, h }) => ({ sketchIndex: at(sketchId), x, y, w, h })),
      ...(sheet.pageSketch ? { pageSketchIndex: at(sheet.pageSketch.sketchId) } : {}),
    },
    phases: project.phases.map((p) => ({
      name: p.name,
      ...(p.description !== undefined ? { description: p.description } : {}),
      ...(p.lineAt !== undefined ? { lineAt: p.lineAt } : {}),
    })),
    sketches: project.sketches.map((s) => ({
      name: s.name,
      widthMm: s.widthMm,
      heightMm: s.heightMm,
      layerTree: emptyLayers(structuredClone(s.layerTree)),
    })),
  };
  return ProjectTemplateSchema.parse(template);
}

export interface FromTemplateOptions {
  title?: string;
  now?: Date;
  newId: () => string;
}

/**
 * A new project from a template: new ids for the project, its sketches, frames and phases; empty
 * blocks, no objects, tasks or timeline entries. Layer ids stay: they only need to be unique in
 * their sketch. Validated before it is returned.
 */
export function projectFromTemplate(tpl: ProjectTemplate, options: FromTemplateOptions): Project {
  const { newId } = options;
  const stamp = isoInAmsterdam(options.now ?? new Date());
  const sketches = tpl.sketches.map((s) => ({
    ...newSketch(s.name, s.widthMm, s.heightMm, newId()),
    layerTree: emptyLayers(structuredClone(s.layerTree)),
  }));
  const idAt = (i: number) => {
    const sketch = sketches[i];
    // ProjectTemplateSchema checks the indexes, so this cannot happen with a stored template.
    if (!sketch) throw new Error(`The template has no sketch ${i}.`);
    return sketch.id;
  };
  const template = structuredClone(tpl.sheet.template);
  const project: Project = {
    id: newId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title: options.title?.trim() || t('project.defaultTitle'),
    createdAt: stamp,
    modifiedAt: stamp,
    zone: 'Europe/Amsterdam',
    mode: tpl.mode,
    paper: structuredClone(tpl.paper),
    sheet: {
      template,
      splitSizes: structuredClone(tpl.sheet.splitSizes),
      labels: { ...tpl.sheet.labels },
      blocks: emptyContent(template),
      frames: tpl.sheet.frames.map(({ sketchIndex, x, y, w, h }) => ({
        id: newId(),
        sketchId: idAt(sketchIndex),
        x,
        y,
        w,
        h,
      })),
      ...(tpl.sheet.pageSketchIndex !== undefined
        ? { pageSketch: { sketchId: idAt(tpl.sheet.pageSketchIndex) } }
        : {}),
    },
    sketches,
    phases: tpl.phases.map((p) => ({ id: newId(), ...structuredClone(p) })),
    tasks: [],
    timeline: { entries: [] },
    templateId: template.id,
  };
  return ProjectSchema.parse(project);
}
