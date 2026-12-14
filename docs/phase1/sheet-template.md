# Planning-sheet template definition

NATO Operational Sketch Tool · Phase 1 · 2026-12-14 · Status: **draft for owner approval**

The "Operational planning sheet" layout is **data, not code** (CLAUDE.md decision 3), so the owner can refine it later without a program change. The default template is [`sheet-template.default.json`](sheet-template.default.json). It follows `docs/sketch.pdf`. The data model that uses it is in [`data-model.md`](data-model.md), section 3.2.

## 1. How the default follows the sketch

| Area in `docs/sketch.pdf` | Block id | Kind | Default share |
|---|---|---|---|
| Opdracht (top left) | `opdracht` | `text` | 19% of the height, 47% of the width |
| Rol / Effect / Endstate (top right) | `rolEffectEndstate` | `fields` (3 fields) | 19% of the height, 53% of the width |
| Tijdlijn (horizontal bar) | `tijdlijn` | `timeline` | 11% |
| Operatieschets (large middle area) | `operatieschets` | `sketchArea` | 52% |
| Opgedragen deeltaken (bottom) | `deeltaken` | `tasks` | 18% |

- The sketch shows the labels Tijdlijn, Operatieschets and Opgedragen deeltaken written vertically along the left edge. The template keeps that with `labelPosition: "left-vertical"`.
- **Interpretation to confirm:** in the sketch the "Opgedragen deeltaken" label sits beside the large area, above the bottom line. I read the bottom line as the border between the sketch area and the task area, with the tasks below it. If the tasks belong elsewhere, only the JSON changes.
- The sketch is landscape, so the template suggests landscape. The user still picks any paper size and orientation in the new-project dialog (decision 10).

## 2. Structure

The layout is a tree. Each node is either a **split** or a **block**.

```ts
interface SheetTemplate {
  format: "nato-sketch-sheet-template";
  formatVersion: 1;
  id: string;
  nameKey: string;                           // UI string key for the template name
  suggestedOrientation?: "portrait" | "landscape";
  marginsMm: { top: number; right: number; bottom: number; left: number };
  labels: Record<string, string>;            // labelKey -> default text (Dutch)
  root: SplitNode | BlockNode;
}

interface SplitNode {
  type: "split";
  id: string;
  direction: "row" | "column";               // row = side by side, column = stacked
  sizes: number[];                           // fractions, one per child, sum = 1
  children: (SplitNode | BlockNode)[];       // at least 2
}

interface BlockNode {
  type: "block";
  id: string;                                // unique in the template; content is stored under this id
  kind: "text" | "fields" | "timeline" | "sketchArea" | "tasks";
  labelKey?: string;                         // for "fields", each field has its own labelKey
  fields?: { id: string; labelKey: string }[];  // only for kind "fields"
  labelPosition: "top" | "inline" | "left-vertical";
  minMm: { w: number; h: number };
}
```

- **Dividers:** every border between two children of a split is a divider the user can drag. Dragging changes that split's `sizes` in the project (`Sheet.splitSizes`), never in the template. A divider stops where a neighbour would go below its `minMm`.
- **Sizes are fractions** of the space inside the margins, so the same template works on A6 and A0, portrait and landscape.
- **Labels:** blocks refer to label keys. The project stores the label text (`Sheet.labels`), starting with the template's Dutch defaults, and the user can rename them per project (decision 5). The UI around the sheet stays English.

## 3. Sketch frames in the sketch area

- The `sketchArea` block holds any number of **sketch frames**, each placed freely with a position and a size in mm (decision 4). Frames may overlap; the last one is on top.
- Each frame is its own sketch, with its own layers. It shows that sketch at 1:1 scale **[confirm]**. Resizing the frame changes the sketch's page size.
- Double-clicking a frame opens the sketch full-size.
- When the sketch area becomes smaller (divider dragged, smaller paper), frames are not moved or shrunk automatically. Frames that no longer fit are clipped at the area's edge and marked in the editor, so the user decides.

## 4. One sketch for the whole page (decision 4, open)

The owner asked that one sketch can also cover the whole page. This is stored outside the block tree, as `Sheet.pageSketch` (data model 3.3), with the full paper size. The wireframe shows the two ways it can behave:

- **A. Under the blocks:** the sketch fills the page and the blocks sit on top with a semi-transparent background. Useful for a map-style overview with the order text on top.
- **B. Instead of the blocks:** the blocks are hidden and the page shows only the sketch.

A **Blank canvas** project uses the same mechanism: a template with no blocks and one page sketch.

## 5. Validation rules for a template

Checked when a template is loaded or imported. A template that fails is refused with a message naming the rule and the node id.

1. `format` and `formatVersion` are known.
2. Every node `id` is unique.
3. Every split has at least 2 children, one `size` per child, each size > 0, and the sizes sum to 1 (within 0.001).
4. `kind` is one of the five known kinds. Unknown kinds are refused, not ignored.
5. At most one `sketchArea` block, at most one `timeline` block and at most one `tasks` block. Several `text` and `fields` blocks are allowed.
6. Every `labelKey` exists in `labels`. A `fields` block has at least one field.
7. The minimum sizes fit the smallest supported paper (A6, either orientation) inside the margins. For the default template: stacked minimum height is 15 + 8 + 30 + 12 = 65 mm, which fits the 89 mm available on A6 landscape; the widest minimum is 60 mm, which fits the 89 mm available on A6 portrait.
8. A template with no blocks at all is valid only as the Blank canvas template.

## 6. Not decided here

- Template editing inside the app (adding, removing or moving blocks) is not in the current scope. For now the owner changes the JSON file. Saving a whole project as a template (master prompt §10.3) is a different feature and is covered in the data model, section 9.
- Fonts and font sizes on the sheet follow the Phase 2 design.
