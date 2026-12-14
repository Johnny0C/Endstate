// Sheet template: the planning-sheet layout as data (CLAUDE.md decision 3, sheet-template.md).
// The Zod schema checks the structure; templateRuleIssues() checks rules 2, 3, 5, 6 and 7 of
// sheet-template.md §5 and names the rule and the node id in every message. Rule 1 is in the
// schema (format literals), rule 4 too (kind enum), rule 8 depends on the use (checkRule8).
import { z } from 'zod';
import { t } from '../i18n/t';
import { SMALLEST_SIDE_MM } from './paper';

export const BLOCK_KINDS = ['text', 'fields', 'timeline', 'sketchArea', 'tasks'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** Template node ids and label keys: readable names such as "opdracht". */
export const NodeId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/);

const MinMm = z.strictObject({ w: z.number().nonnegative(), h: z.number().nonnegative() });

export const BlockNodeSchema = z.strictObject({
  type: z.literal('block'),
  id: NodeId,
  kind: z.enum(BLOCK_KINDS, { error: () => t('template.rule4') }),
  labelKey: NodeId.optional(),
  fields: z.array(z.strictObject({ id: NodeId, labelKey: NodeId })).optional(),
  labelPosition: z.enum(['top', 'inline', 'left-vertical']),
  minMm: MinMm,
});
export type BlockNode = z.infer<typeof BlockNodeSchema>;

export interface SplitNode {
  type: 'split';
  id: string;
  direction: 'row' | 'column';
  sizes: number[];
  children: LayoutNode[];
}
export type LayoutNode = SplitNode | BlockNode;

export const LayoutNodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('split'),
      id: NodeId,
      direction: z.enum(['row', 'column']),
      sizes: z.array(z.number()),
      children: z.array(LayoutNodeSchema),
    }),
    BlockNodeSchema,
  ]),
);

const Margin = z.number().nonnegative();

export const SheetTemplateSchema = z
  .strictObject({
    format: z.literal('nato-sketch-sheet-template', { error: () => t('template.rule1.format') }),
    formatVersion: z.literal(1, { error: () => t('template.rule1.version') }),
    id: NodeId,
    nameKey: z.string().min(1),
    suggestedOrientation: z.enum(['portrait', 'landscape']).optional(),
    marginsMm: z.strictObject({ top: Margin, right: Margin, bottom: Margin, left: Margin }),
    labels: z.record(NodeId, z.string()),
    /** Absent only in the Blank canvas template (rule 8). */
    root: LayoutNodeSchema.optional(),
  })
  .superRefine((tpl, ctx) => {
    for (const issue of templateRuleIssues(tpl)) ctx.addIssue({ code: 'custom', ...issue });
  });
export type SheetTemplate = z.infer<typeof SheetTemplateSchema>;

export interface RuleIssue {
  path: (string | number)[];
  message: string;
}

/** Every node with its path from the template root, depth first. */
export function walkLayout(
  root: LayoutNode | undefined,
  base: (string | number)[] = ['root'],
): { node: LayoutNode; path: (string | number)[] }[] {
  if (!root) return [];
  const out = [{ node: root, path: base }];
  if (root.type === 'split') {
    root.children.forEach((child, i) => out.push(...walkLayout(child, [...base, 'children', i])));
  }
  return out;
}

export function blocksOf(tpl: Pick<SheetTemplate, 'root'>): BlockNode[] {
  return walkLayout(tpl.root).flatMap(({ node }) => (node.type === 'block' ? [node] : []));
}

/** Minimum width and height a node needs, from the blocks' minMm. */
export function minSizeMm(node: LayoutNode): { w: number; h: number } {
  if (node.type === 'block') return { ...node.minMm };
  const kids = node.children.map(minSizeMm);
  const sum = (k: 'w' | 'h') => kids.reduce((a, s) => a + s[k], 0);
  const max = (k: 'w' | 'h') => kids.reduce((a, s) => Math.max(a, s[k]), 0);
  return node.direction === 'row' ? { w: sum('w'), h: max('h') } : { w: max('w'), h: sum('h') };
}

export const SIZE_SUM_TOLERANCE = 0.001;

/** Checks one split's fractions (rule 3). Also used for the user's divider sizes in a project. */
export function splitSizeProblem(sizes: number[], childCount: number): string | undefined {
  if (sizes.length !== childCount)
    return t('template.rule3.count', { sizes: sizes.length, children: childCount });
  if (sizes.some((s) => !(s > 0) || !Number.isFinite(s))) return t('template.rule3.positive');
  const total = sizes.reduce((a, b) => a + b, 0);
  if (Math.abs(total - 1) > SIZE_SUM_TOLERANCE) return t('template.rule3.sum', { sum: total.toFixed(4) });
  return undefined;
}

const SINGLE_KINDS: BlockKind[] = ['sketchArea', 'timeline', 'tasks'];

export function templateRuleIssues(tpl: SheetTemplate): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const nodes = walkLayout(tpl.root);

  // Rule 2: every node id is unique.
  const seen = new Set<string>();
  for (const { node, path } of nodes) {
    if (seen.has(node.id))
      issues.push({ path: [...path, 'id'], message: t('template.rule2', { id: node.id }) });
    seen.add(node.id);
  }

  for (const { node, path } of nodes) {
    // Rule 3: splits have at least 2 children and valid fractions.
    if (node.type === 'split') {
      if (node.children.length < 2) {
        issues.push({ path, message: t('template.rule3.children', { id: node.id }) });
      }
      const problem = splitSizeProblem(node.sizes, node.children.length);
      if (problem) issues.push({ path: [...path, 'sizes'], message: `${problem} (split "${node.id}")` });
      continue;
    }
    // Rule 6: label keys exist; a fields block has at least one field; fields only on fields blocks.
    const keys = [node.labelKey, ...(node.fields ?? []).map((f) => f.labelKey)];
    for (const key of keys) {
      if (key !== undefined && !(key in tpl.labels)) {
        issues.push({ path, message: t('template.rule6.label', { id: node.id, key }) });
      }
    }
    if (node.kind === 'fields') {
      if (!node.fields || node.fields.length === 0) {
        issues.push({ path, message: t('template.rule6.noFields', { id: node.id }) });
      } else if (new Set(node.fields.map((f) => f.id)).size !== node.fields.length) {
        issues.push({ path, message: t('template.rule6.fieldIds', { id: node.id }) });
      }
    } else if (node.fields !== undefined) {
      issues.push({ path, message: t('template.rule6.fieldsOnly', { id: node.id }) });
    }
  }

  // Rule 5: at most one sketch area, one timeline and one tasks block.
  const blocks = blocksOf(tpl);
  for (const kind of SINGLE_KINDS) {
    const ofKind = blocks.filter((b) => b.kind === kind);
    if (ofKind.length > 1) {
      issues.push({
        path: ['root'],
        message: t('template.rule5', { kind, ids: ofKind.map((b) => b.id).join(', ') }),
      });
    }
  }

  // Rule 7: the minimum sizes fit A6 inside the margins, in either orientation.
  if (tpl.root) {
    const m = tpl.marginsMm;
    const availW = SMALLEST_SIDE_MM - m.left - m.right;
    const availH = SMALLEST_SIDE_MM - m.top - m.bottom;
    const need = minSizeMm(tpl.root);
    if (need.w > availW || need.h > availH) {
      issues.push({
        path: ['root'],
        message: t('template.rule7', {
          needW: need.w,
          needH: need.h,
          availW,
          availH,
        }),
      });
    }
  }
  return issues;
}

export type TemplatePurpose = 'planningSheet' | 'blankCanvas';

/** Rule 8: a template with no blocks is valid only as the Blank canvas template, and vice versa. */
export function checkRule8(tpl: Pick<SheetTemplate, 'root'>, purpose: TemplatePurpose): string | undefined {
  const hasBlocks = blocksOf(tpl).length > 0;
  if (purpose === 'planningSheet' && !hasBlocks) return t('template.rule8.empty');
  if (purpose === 'blankCanvas' && hasBlocks) return t('template.rule8.blank');
  return undefined;
}

export type TemplateCheck = { ok: true; template: SheetTemplate } | { ok: false; issues: string[] };

/** Validates a template as loaded or imported. Refuses it with messages naming rule and node id. */
export function validateTemplate(raw: unknown, purpose: TemplatePurpose): TemplateCheck {
  const parsed = SheetTemplateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: formatIssues(parsed.error.issues, raw) };
  const rule8 = checkRule8(parsed.data, purpose);
  if (rule8) return { ok: false, issues: [rule8] };
  return { ok: true, template: parsed.data };
}

/**
 * Turns Zod issues into readable lines: "sheet.template.root.children[1].kind (node "tijdlijn"): ...".
 * The node hint is the nearest nested object on the path with a string id, looked up in the raw input.
 */
export function formatIssues(issues: readonly z.core.$ZodIssue[], raw: unknown): string[] {
  return issues.map((issue) => {
    let where = '';
    let id: string | undefined;
    let cursor: unknown = raw;
    const check = (value: unknown) => {
      if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string') id = value.id;
    };
    // The top-level object's own id is not a useful hint; ids of nested nodes are.
    for (const key of issue.path) {
      where += typeof key === 'number' ? `[${key}]` : where ? `.${String(key)}` : String(key);
      cursor =
        cursor && typeof cursor === 'object' ? (cursor as Record<PropertyKey, unknown>)[key] : undefined;
      check(cursor);
    }
    const hint = id !== undefined ? ` (id "${id}")` : '';
    return `${where || '(top level)'}${hint}: ${issue.message}`;
  });
}
