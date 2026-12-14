// Every rule of sheet-template.md §5, with good and bad templates.
import { describe, expect, it } from 'vitest';
import { BLANK_CANVAS_TEMPLATE, PLANNING_SHEET_TEMPLATE } from '../templates';
import { minSizeMm, validateTemplate, type LayoutNode, type SheetTemplate } from './template';

type Mutable = SheetTemplate & { root: LayoutNode };
const base = () => structuredClone(PLANNING_SHEET_TEMPLATE) as Mutable;
/** The root split's children: header split, tijdlijn, operatieschets, deeltaken. */
const kids = (tpl: Mutable) => (tpl.root as Extract<LayoutNode, { type: 'split' }>).children;

function issuesOf(
  mutate: (tpl: Mutable) => void,
  purpose: 'planningSheet' | 'blankCanvas' = 'planningSheet',
) {
  const tpl = base();
  mutate(tpl);
  const res = validateTemplate(tpl, purpose);
  return res.ok ? [] : res.issues;
}

describe('the shipped templates', () => {
  it('the default planning sheet passes every rule', () => {
    expect(validateTemplate(PLANNING_SHEET_TEMPLATE, 'planningSheet')).toMatchObject({ ok: true });
  });
  it('the blank canvas template passes as a blank canvas', () => {
    expect(validateTemplate(BLANK_CANVAS_TEMPLATE, 'blankCanvas')).toMatchObject({ ok: true });
  });
  it('rule 7 arithmetic from sheet-template.md: the default needs 75 × 77 mm', () => {
    expect(minSizeMm(base().root)).toEqual({ w: 75, h: 77 });
  });
});

describe('rule 1: known format and version', () => {
  it('refuses an unknown format', () => {
    expect(issuesOf((t) => Object.assign(t, { format: 'other' }))).toEqual([
      expect.stringMatching(/^format: Rule 1/),
    ]);
  });
  it('refuses an unknown format version', () => {
    expect(issuesOf((t) => Object.assign(t, { formatVersion: 2 }))).toEqual([
      expect.stringMatching(/^formatVersion: Rule 1/),
    ]);
  });
});

describe('rule 2: unique node ids', () => {
  it('refuses a repeated id and names it', () => {
    expect(issuesOf((t) => (kids(t)[1]!.id = 'opdracht'))).toEqual([
      expect.stringContaining('Rule 2: the node id "opdracht"'),
    ]);
  });
});

describe('rule 3: splits', () => {
  it('refuses a split with one child', () => {
    const issues = issuesOf((t) => {
      const header = kids(t)[0] as Extract<LayoutNode, { type: 'split' }>;
      header.children.pop();
      header.sizes = [1];
    });
    expect(issues).toEqual([expect.stringContaining('Rule 3: split "header" must have at least 2 children')]);
  });
  it('refuses a size count that does not match the children', () => {
    const issues = issuesOf((t) => ((t.root as { sizes: number[] }).sizes = [0.5, 0.5]));
    expect(issues).toEqual([expect.stringMatching(/Rule 3: 2 sizes for 5 children.*split "rows"/)]);
  });
  it('refuses a zero or negative size', () => {
    expect(issuesOf((t) => ((t.root as { sizes: number[] }).sizes = [0, 0.25, 0.45, 0.13, 0.17]))).toEqual([
      expect.stringContaining('Rule 3: every size must be a number greater than 0'),
    ]);
  });
  it('refuses sizes that do not sum to 1, and allows a 0.001 tolerance', () => {
    expect(issuesOf((t) => ((t.root as { sizes: number[] }).sizes = [0.16, 0.09, 0.45, 0.13, 0.12]))).toEqual(
      [expect.stringContaining('add up to 0.9500')],
    );
    expect(
      issuesOf((t) => ((t.root as { sizes: number[] }).sizes = [0.16, 0.09, 0.45, 0.13, 0.1705])),
    ).toEqual([]);
  });
});

describe('rule 4: known block kinds', () => {
  it('refuses an unknown kind instead of ignoring it, and names the node', () => {
    const issues = issuesOf((t) => Object.assign(kids(t)[1]!, { kind: 'map' }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/^root\.children\[1\]\.kind \(id "tijdlijn"\): Rule 4/);
  });
});

describe('rule 5: at most one sketch area, timeline and tasks block', () => {
  it.each(['sketchArea', 'timeline', 'tasks'])('refuses two %s blocks', (kind) => {
    const issues = issuesOf((t) => {
      const target = kids(t).find(
        (n) => n.type === 'block' && n.kind !== kind && n.kind !== 'fields' && n.kind !== 'text',
      );
      Object.assign(target!, { kind });
    });
    expect(issues).toEqual([expect.stringContaining(`Rule 5: only one "${kind}" block`)]);
  });
  it('allows several text and fields blocks', () => {
    const issues = issuesOf((t) => {
      const header = kids(t)[0] as Extract<LayoutNode, { type: 'split' }>;
      // Small minimums, so rule 7 still holds with four blocks side by side.
      const small = { minMm: { w: 10, h: 15 } };
      header.children.push({
        ...structuredClone(header.children[0]!),
        id: 'opdracht2',
        ...small,
      } as LayoutNode);
      header.children.push({ ...structuredClone(header.children[1]!), id: 'rees2', ...small } as LayoutNode);
      header.sizes = [0.25, 0.25, 0.25, 0.25];
    });
    expect(issues).toEqual([]);
  });
});

describe('rule 6: labels and fields', () => {
  it('refuses a label key that is not in labels', () => {
    expect(issuesOf((t) => delete (t.labels as Record<string, string>).tijdlijn)).toEqual([
      expect.stringContaining('Rule 6: block "tijdlijn" uses label key "tijdlijn"'),
    ]);
  });
  it('checks the label keys of fields too', () => {
    expect(issuesOf((t) => delete (t.labels as Record<string, string>).effect)).toEqual([
      expect.stringContaining('label key "effect"'),
    ]);
  });
  it('refuses a fields block without fields', () => {
    const issues = issuesOf((t) => {
      const header = kids(t)[0] as Extract<LayoutNode, { type: 'split' }>;
      Object.assign(header.children[1]!, { fields: [] });
    });
    expect(issues).toEqual([
      expect.stringContaining('Rule 6: fields block "rolEffectEndstate" needs at least one field'),
    ]);
  });
  it('refuses fields on a block that is not a fields block', () => {
    const issues = issuesOf((t) => Object.assign(kids(t)[1]!, { fields: [{ id: 'x', labelKey: 'rol' }] }));
    expect(issues).toEqual([expect.stringContaining('Rule 6: block "tijdlijn" has "fields"')]);
  });
});

describe('rule 7: minimum sizes fit A6 in either orientation', () => {
  it('refuses blocks that are too tall for A6 landscape', () => {
    const issues = issuesOf((t) => Object.assign(kids(t)[2]!, { minMm: { w: 60, h: 60 } }));
    expect(issues).toEqual([expect.stringContaining('Rule 7: the blocks need at least 75 × 107 mm')]);
  });
  it('refuses blocks that are too wide for A6 portrait', () => {
    expect(issuesOf((t) => Object.assign(kids(t)[3]!, { minMm: { w: 90, h: 12 } }))).toEqual([
      expect.stringContaining('only 89 × 89 mm'),
    ]);
  });
  it('counts the margins', () => {
    expect(issuesOf((t) => (t.marginsMm = { top: 25, right: 8, bottom: 25, left: 8 }))).toEqual([
      expect.stringContaining('Rule 7'),
    ]);
  });
});

describe('rule 8: no blocks only for the blank canvas', () => {
  it('refuses a planning-sheet template without blocks', () => {
    expect(validateTemplate(BLANK_CANVAS_TEMPLATE, 'planningSheet')).toEqual({
      ok: false,
      issues: [expect.stringContaining('Rule 8')],
    });
  });
  it('refuses a blank canvas template with blocks', () => {
    expect(issuesOf(() => {}, 'blankCanvas')).toEqual([expect.stringContaining('Rule 8')]);
  });
});

describe('structure', () => {
  it('refuses unknown properties instead of dropping them', () => {
    expect(issuesOf((t) => Object.assign(kids(t)[1]!, { colour: 'red' }))).toEqual([
      expect.stringMatching(/^root\.children\[1\] \(id "tijdlijn"\): Unrecognized key/),
    ]);
  });
});
