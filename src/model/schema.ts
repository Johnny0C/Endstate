// Types and Zod schemas for the whole stored format (docs/phase1/data-model.md §3–9).
// Parts that later phases fill in (objects, phases, tasks, timeline, project templates) are defined
// now, so the stored format is fixed from the start. The types are derived from the schemas.
// Cross-entity rules (references, sizes, the 10-layer limit) are in integrity.ts.
import { z } from 'zod';
import { t } from '../i18n/t';
import { UUID_PATTERN } from './ids';
import { CUSTOM_MAX_MM, CUSTOM_MIN_MM, ISO_SIZES, type Paper } from './paper';
import { NodeId, SheetTemplateSchema } from './template';
import { projectIntegrityIssues, projectTemplateIssues } from './integrity';

/**
 * The stored format version of projects (data model §10.3). 1 from stage 7.1; 2 from stage 8.4, which
 * added the optional classification marking (decision 67).
 */
export const CURRENT_SCHEMA_VERSION = 3;
/** The stored format version of project templates: they have no marking, so they stay at 1. */
export const TEMPLATE_SCHEMA_VERSION = 1;

// ---- Shared value types (data model §1) ----

export const EntityId = z.string().regex(UUID_PATTERN, { error: () => t('validation.id') });
/** ISO 8601 with an offset, e.g. 2026-12-14T17:00:00+01:00 (decision 6). */
export const DateTime = z.iso.datetime({ offset: true });
/** A time of day without a date, "HH:MM" in Dutch time (decision 61). */
export const ClockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const Color = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, { error: () => t('validation.color') });
const Mm = z.number();
/** A page or frame side: positive and at most the PDF page limit. */
const SideMm = z.number().positive().max(CUSTOM_MAX_MM);
const Point = z.strictObject({ x: Mm, y: Mm });

// ---- Paper (§3.1, decision 10) ----

const CustomSide = z
  .number()
  .min(CUSTOM_MIN_MM, { error: () => t('paper.custom.range') })
  .max(CUSTOM_MAX_MM, { error: () => t('paper.custom.range') });

export const PaperSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('iso'),
    size: z.enum(ISO_SIZES),
    orientation: z.enum(['portrait', 'landscape']),
  }),
  z.strictObject({ kind: z.literal('custom'), widthMm: CustomSide, heightMm: CustomSide }),
]);
// The hand-written Paper type in paper.ts and the schema must agree.
PaperSchema satisfies z.ZodType<Paper>;

// ---- Sheet (§3.2, §3.3) ----

export const BlockContentSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string() }),
  z.strictObject({ kind: z.literal('fields'), fields: z.record(NodeId, z.string()) }),
  z.strictObject({ kind: z.literal('timeline') }),
  z.strictObject({ kind: z.literal('tasks') }),
  z.strictObject({ kind: z.literal('sketchArea') }),
]);
export type BlockContent = z.infer<typeof BlockContentSchema>;

export const SketchFrameSchema = z.strictObject({
  id: EntityId,
  sketchId: EntityId,
  /** mm, relative to the sketch area's top-left */
  x: Mm,
  y: Mm,
  w: SideMm,
  h: SideMm,
});
export type SketchFrame = z.infer<typeof SketchFrameSchema>;

export const SheetSchema = z.strictObject({
  template: SheetTemplateSchema,
  splitSizes: z.record(NodeId, z.array(z.number())),
  labels: z.record(NodeId, z.string()),
  blocks: z.record(NodeId, BlockContentSchema),
  frames: z.array(SketchFrameSchema),
  pageSketch: z.strictObject({ sketchId: EntityId }).optional(),
});
export type Sheet = z.infer<typeof SheetSchema>;

// ---- Layers (§4, decision 2) ----

export const LayerSchema = z.strictObject({
  kind: z.literal('layer'),
  id: EntityId,
  name: z.string(),
  visible: z.boolean(),
  locked: z.boolean(),
  opacity: z.number().min(0).max(1),
  /** A tag in the Layers panel to recognise the layer; never changes object colours (decision 25). */
  color: Color.optional(),
  /** z-order inside the layer, first = bottom */
  objectIds: z.array(EntityId),
});
export type Layer = z.infer<typeof LayerSchema>;

export interface Folder {
  kind: 'folder';
  id: string;
  name: string;
  expanded: boolean;
  visible: boolean;
  locked: boolean;
  children: LayerNode[];
}
export type LayerNode = Folder | Layer;

export const LayerNodeSchema: z.ZodType<LayerNode> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    LayerSchema,
    z.strictObject({
      kind: z.literal('folder'),
      id: EntityId,
      name: z.string(),
      expanded: z.boolean(),
      visible: z.boolean(),
      locked: z.boolean(),
      children: z.array(LayerNodeSchema),
    }),
  ]),
);

// ---- Objects (§5) ----

const objectBase = {
  id: EntityId,
  /** undefined = the sketch's base level (decision 18) */
  layerId: EntityId.optional(),
  name: z.string().optional(),
  hidden: z.boolean(),
  locked: z.boolean(),
};

/** Symbol sets in scope (decision 1). Widened later without redesign. */
export const SYMBOL_SETS = ['10', '11', '15', '20', '25', '27', '40'] as const;

/**
 * SIDC fields (§5.1). Only the digit format is checked here. Whether entity and sectors exist in
 * the APP-6(E) Ver 1 code list is checked in Phase 4, against data/app6e-v1/codelist.json.
 */
export const SidcSchema = z.strictObject({
  version: z.literal('14'),
  context: z.string().regex(/^\d$/),
  standardIdentity: z.string().regex(/^\d$/),
  symbolSet: z.enum(SYMBOL_SETS),
  status: z.string().regex(/^\d$/),
  hqTfDummy: z.string().regex(/^\d$/),
  amplifier: z.string().regex(/^\d{2}$/),
  entity: z.string().regex(/^\d{6}$/),
  sector1: z.string().regex(/^\d{2}$/),
  sector2: z.string().regex(/^\d{2}$/),
  commonSector1: z.string().regex(/^\d$/),
  commonSector2: z.string().regex(/^\d$/),
});
export type Sidc = z.infer<typeof SidcSchema>;

const Modifiers = z.record(z.string(), z.string());

export const SymbolObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('symbol'),
  sidc: SidcSchema,
  x: Mm,
  y: Mm,
  /** uniform size only (decision 14) */
  sizeMm: z.number().positive(),
  /** only for codes the standard lets rotate (checked in Phase 4) */
  rotation: z.number().optional(),
  /**
   * Attached to an attack arrow of the same sketch (version 3): its place along the arrow's centre line, from
   * the tip (0) to the rear (1), `offset` mm to the right of it, and `ahead` mm further on where the line
   * bends or ends. x and y are always what is drawn.
   */
  attach: z
    .strictObject({ to: EntityId, t: z.number().min(0).max(1), offset: z.number(), ahead: z.number().optional() })
    .optional(),
  modifiers: Modifiers,
});

/** Point count per code is checked against the code list in Phase 5. */
export const TacticalGraphicObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('tacticalGraphic'),
  sidc: SidcSchema,
  points: z.array(Point).min(1),
  /** text height; arrowheads and other marks scale with it. Missing = 3 mm. */
  labelMm: z.number().positive().optional(),
  /** An assembly area written as "TAA", tactical assembly area (decision 53). The code stays the same. */
  tactical: z.boolean().optional(),
  /** Drawn as a curve through its points (decision 48). Only where the shape between them is free. */
  smooth: z.boolean().optional(),
  modifiers: Modifiers,
});

export const StrokeSchema = z.strictObject({
  color: Color,
  widthMm: z.number().positive(),
  dash: z.union([z.enum(['solid', 'dashed', 'dotted']), z.array(z.number().positive()).min(1)]),
  cap: z.enum(['butt', 'round']).optional(),
});
const Fill = z.strictObject({ color: Color });
const Arrow = z.enum(['none', 'open', 'filled']);
export const FontSchema = z.strictObject({
  family: z.enum(['Roboto', 'Open Sans', 'Arimo']),
  sizePt: z.number().positive(),
  bold: z.boolean(),
  italic: z.boolean(),
  underline: z.boolean(),
  align: z.enum(['left', 'center', 'right']),
});

const drawing = { ...objectBase, kind: z.literal('drawing') };
export const DrawingObjectSchema = z.discriminatedUnion('shape', [
  z.strictObject({
    ...drawing,
    shape: z.literal('line'),
    points: z.tuple([Point, Point]),
    /** Degrees the line turns through as a circular arc (decision 50); missing = straight. */
    bend: z.number().min(-270).max(270).optional(),
    stroke: StrokeSchema,
    startArrow: Arrow.optional(),
    endArrow: Arrow.optional(),
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('polyline'),
    points: z.array(Point).min(2),
    stroke: StrokeSchema,
    startArrow: Arrow.optional(),
    endArrow: Arrow.optional(),
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('freehand'),
    points: z.array(Point).min(2),
    stroke: StrokeSchema,
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('polygon'),
    points: z.array(Point).min(3),
    stroke: StrokeSchema.optional(),
    fill: Fill.optional(),
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('rect'),
    x: Mm,
    y: Mm,
    w: z.number().positive(),
    h: z.number().positive(),
    rotation: z.number(),
    cornerMm: z.number().nonnegative().optional(),
    stroke: StrokeSchema.optional(),
    fill: Fill.optional(),
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('ellipse'),
    cx: Mm,
    cy: Mm,
    rx: z.number().positive(),
    ry: z.number().positive(),
    rotation: z.number(),
    stroke: StrokeSchema.optional(),
    fill: Fill.optional(),
  }),
  z.strictObject({
    ...drawing,
    shape: z.literal('text'),
    x: Mm,
    y: Mm,
    rotation: z.number(),
    text: z.string(),
    font: FontSchema,
    color: Color,
    box: z
      .strictObject({ w: z.number().positive(), stroke: StrokeSchema.optional(), fill: Fill.optional() })
      .optional(),
  }),
]);

export const SketchObjectSchema = z.discriminatedUnion('kind', [
  SymbolObjectSchema,
  TacticalGraphicObjectSchema,
  DrawingObjectSchema,
]);
export type SketchObject = z.infer<typeof SketchObjectSchema>;

// ---- Sketch (§4) ----

export const SketchSchema = z.strictObject({
  id: EntityId,
  name: z.string(),
  widthMm: SideMm,
  heightMm: SideMm,
  /** top level, in display order (first = top) */
  layerTree: z.array(LayerNodeSchema),
  objects: z.array(SketchObjectSchema),
  phaseIds: z.array(EntityId),
  notes: z.string().optional(),
});
export type Sketch = z.infer<typeof SketchSchema>;

// ---- Phases, tasks, timeline (§6–8) ----

export const PhaseSchema = z.strictObject({
  id: EntityId,
  name: z.string(),
  description: z.string().optional(),
  start: DateTime.optional(),
  /** A start of only a time, without a date (decision 61); never together with `start`. */
  startTime: ClockTime.optional(),
  end: DateTime.optional(),
  color: Color.optional(),
  /** Where its line (the end of the phase) stands, as a share of the Tijdlijn's width (decision 60). */
  lineAt: z.number().min(0).max(1).optional(),
});
export type Phase = z.infer<typeof PhaseSchema>;

export const TaskSchema = z.strictObject({
  id: EntityId,
  name: z.string(),
  description: z.string().optional(),
  responsible: z.string().optional(),
  start: DateTime.optional(),
  /** A start of only a time, without a date (decision 61); never together with `start`. */
  startTime: ClockTime.optional(),
  end: DateTime.optional(),
  sketchId: EntityId.optional(),
  phaseId: EntityId.optional(),
});
export type Task = z.infer<typeof TaskSchema>;

export const TimelineEntrySchema = z.strictObject({
  id: EntityId,
  kind: z.enum(['milestone', 'event']),
  time: DateTime,
  end: DateTime.optional(),
  label: z.string(),
  phaseId: EntityId.optional(),
  sketchId: EntityId.optional(),
});
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;

export const TimelineSchema = z.strictObject({
  start: DateTime.optional(),
  end: DateTime.optional(),
  entries: z.array(TimelineEntrySchema),
});
export type Timeline = z.infer<typeof TimelineSchema>;

// ---- Classification marking (§3, decision 67) ----

export const CLASSIFICATION_LEVELS = [
  'NATO UNCLASSIFIED',
  'NATO RESTRICTED',
  'NATO CONFIDENTIAL',
  'NATO SECRET',
  'COSMIC TOP SECRET',
] as const;
export type ClassificationLevel = (typeof CLASSIFICATION_LEVELS)[number];
/** The longest free text after the level, e.g. "REL TO NLD". */
export const CAVEAT_MAX = 60;

/** Printed top and bottom centre of every exported page. No marking = the field is absent. */
export const ClassificationSchema = z.strictObject({
  level: z.enum(CLASSIFICATION_LEVELS),
  /** Free text after the level; absent when empty. Stored as typed, printed in capitals. */
  caveat: z.string().min(1).max(CAVEAT_MAX).optional(),
});
export type Classification = z.infer<typeof ClassificationSchema>;

// ---- Project (§3) ----

export const PROJECT_MODES = ['planningSheet', 'blankCanvas'] as const;
export type ProjectMode = (typeof PROJECT_MODES)[number];

export const ProjectShapeSchema = z.strictObject({
  id: EntityId,
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  title: z.string(),
  createdAt: DateTime,
  modifiedAt: DateTime,
  zone: z.literal('Europe/Amsterdam'),
  mode: z.enum(PROJECT_MODES),
  paper: PaperSchema,
  sheet: SheetSchema,
  sketches: z.array(SketchSchema),
  phases: z.array(PhaseSchema),
  tasks: z.array(TaskSchema),
  timeline: TimelineSchema,
  templateId: z.string().optional(),
  classification: ClassificationSchema.optional(),
});
export type Project = z.infer<typeof ProjectShapeSchema>;

/** The full check used on every load: structure plus the cross-entity rules. */
export const ProjectSchema = ProjectShapeSchema.superRefine((p, ctx) => {
  for (const issue of projectIntegrityIssues(p)) ctx.addIssue({ code: 'custom', ...issue });
});

// ---- Project template (§9): structure only, never content ----

export const ProjectTemplateShapeSchema = z.strictObject({
  id: EntityId,
  name: z.string(),
  createdAt: DateTime,
  schemaVersion: z.literal(TEMPLATE_SCHEMA_VERSION),
  mode: z.enum(PROJECT_MODES),
  paper: PaperSchema,
  sheet: z.strictObject({
    template: SheetTemplateSchema,
    splitSizes: z.record(NodeId, z.array(z.number())),
    labels: z.record(NodeId, z.string()),
    // Template sketches have no ids, so frames and the page sketch point at them by index
    // (data model §9, clarified in stage 2.2).
    frames: z.array(
      SketchFrameSchema.omit({ id: true, sketchId: true }).extend({
        sketchIndex: z.number().int().nonnegative(),
      }),
    ),
    pageSketchIndex: z.number().int().nonnegative().optional(),
  }),
  // Names, order and where their lines stand (layout, stage 7.5); never times.
  phases: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string().optional(),
      lineAt: z.number().min(0).max(1).optional(),
    }),
  ),
  sketches: z.array(
    z.strictObject({
      name: z.string(),
      widthMm: SideMm,
      heightMm: SideMm,
      layerTree: z.array(LayerNodeSchema),
    }),
  ),
});
export type ProjectTemplate = z.infer<typeof ProjectTemplateShapeSchema>;

export const ProjectTemplateSchema = ProjectTemplateShapeSchema.superRefine((p, ctx) => {
  for (const issue of projectTemplateIssues(p)) ctx.addIssue({ code: 'custom', ...issue });
});
