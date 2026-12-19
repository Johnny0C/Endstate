// Makes new projects (plan stage 2.2): an operational planning sheet or a blank canvas.
import { t } from '../i18n/t';
import { uuidv7 } from '../model/ids';
import { pageSizeMm, type Paper } from '../model/paper';
import {
  CURRENT_SCHEMA_VERSION,
  ProjectSchema,
  type BlockContent,
  type Project,
  type ProjectMode,
  type Sketch,
} from '../model/schema';
import { blocksOf, validateTemplate, type SheetTemplate } from '../model/template';
import { isoInAmsterdam } from '../model/time';
import { BLANK_CANVAS_TEMPLATE, PLANNING_SHEET_TEMPLATE } from '../templates';

export interface NewProjectOptions {
  mode: ProjectMode;
  paper: Paper;
  title?: string;
  /** Injectable for tests. */
  now?: Date;
  newId?: () => string;
}

/** Every block of the sheet template, empty. Also used for projects from a project template. */
export function emptyContent(template: SheetTemplate): Record<string, BlockContent> {
  const out: Record<string, BlockContent> = {};
  for (const block of blocksOf(template)) {
    switch (block.kind) {
      case 'text':
        out[block.id] = { kind: 'text', text: '' };
        break;
      case 'fields':
        out[block.id] = {
          kind: 'fields',
          fields: Object.fromEntries((block.fields ?? []).map((f) => [f.id, ''])),
        };
        break;
      default:
        out[block.id] = { kind: block.kind };
    }
  }
  return out;
}

export function newSketch(name: string, widthMm: number, heightMm: number, id: string): Sketch {
  // A new sketch starts with no layers (master prompt §8.4, decision 2).
  return { id, name, widthMm, heightMm, layerTree: [], objects: [], phaseIds: [] };
}

/**
 * Planning sheet: a copy of the default template, its Dutch labels, empty blocks and no frames.
 * Blank canvas: the blank template and one page sketch at paper size with no layers.
 * The result is validated before it is returned; a bad template is refused, not used.
 */
export function createProject(options: NewProjectOptions): Project {
  const newId = options.newId ?? (() => uuidv7());
  const stamp = isoInAmsterdam(options.now ?? new Date());
  const template = structuredClone(templateFor(options.mode));

  const project: Project = {
    id: newId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title: options.title?.trim() || t('project.defaultTitle'),
    createdAt: stamp,
    modifiedAt: stamp,
    zone: 'Europe/Amsterdam',
    mode: options.mode,
    paper: structuredClone(options.paper),
    sheet: {
      template,
      splitSizes: {},
      labels: { ...template.labels },
      blocks: emptyContent(template),
      frames: [],
    },
    sketches: [],
    phases: [],
    tasks: [],
    timeline: { entries: [] },
    templateId: template.id,
  };
  if (options.mode === 'blankCanvas') {
    const page = pageSizeMm(options.paper);
    const sketch = newSketch(t('sketch.defaultName', { n: 1 }), page.w, page.h, newId());
    project.sketches.push(sketch);
    project.sheet.pageSketch = { sketchId: sketch.id };
  }
  // Catches bad paper sizes and any factory mistake before anything is stored.
  return ProjectSchema.parse(project);
}

/** The sheet template a new project of this mode uses, validated (sheet-template.md §5). */
export function templateFor(mode: ProjectMode): SheetTemplate {
  const check = validateTemplate(
    mode === 'planningSheet' ? PLANNING_SHEET_TEMPLATE : BLANK_CANVAS_TEMPLATE,
    mode,
  );
  if (!check.ok) throw new Error(`The built-in template is invalid: ${check.issues.join(' ')}`);
  return check.template;
}
