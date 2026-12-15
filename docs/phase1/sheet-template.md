# Planning-sheet template definition

NATO Operational Sketch Tool · Phase 1 · 2026-12-14 · Status: **accepted by the owner, 2026-12-14**

The "Operational planning sheet" layout is **data, not code** (CLAUDE.md decision 3), so the owner can refine it later without a program change. The default template is [`src/templates/sheet-template.default.json`](../../src/templates/sheet-template.default.json) (moved there in Phase 2 stage 2.2; it is the single source). It follows `docs/sketch.pdf`. The data model that uses it is in [`data-model.md`](data-model.md), section 3.2.

## 1. How the default follows the sketch

| Area in `docs/sketch.pdf` | Block id | Kind | Default share |
|---|---|---|---|
| Opdracht (top left) | `opdracht` | `text` | 16% of the height, 47% of the width |
| Rol / Effect / Endstate (top right) | `rolEffectEndstate` | `fields` (3 fields) | 16% of the height, 53% of the width |
| Tijdlijn (horizontal bar) | `tijdlijn` | `timeline` | 9% |
| Operatieschets (large middle area) | `operatieschets` | `sketchArea` | 45% |
| Opgedragen deeltaken | `deeltaken` | `tasks` | 13% |
| Bottom row of five boxes (added 2026-12-14, decision 20) | split `considerations` | 5 × `fields`, labels on top | 17% of the height, each 20% of the width |

The five boxes, left to right: `verplichtingenBeperkingen` (Verplichtingen, Beperkingen), `aannamesFeiten` (Aannames/veronderstellingen, Feiten), `randvoorwaardenKritiekePunten` (Randvoorwaarden, Kritieke punten), `kansenRisicos` (Kansen, Risico's/bedreigingen, Coördinatie: wie), `inlichtingen` (Inlichtingenbehoefte, Vragen). In a `fields` block with `labelPosition: "top"` each field's label stands above its text; with any other position it stands beside it. The boxes share borders with the rest of the sheet (no gaps); the vertical line at the right of the owner's second sketch is a drawing line only.

- The sketch shows the labels Tijdlijn, Operatieschets and Opgedragen deeltaken written vertically along the left edge. The template keeps that with `labelPosition: "left-vertical"`.
- **Interpretation (accepted 2026-12-14):** in the sketch the "Opgedragen deeltaken" label sits beside the large area, above the bottom line. I read the bottom line as the border between the sketch area and the task area, with the tasks below it. If the tasks belong elsewhere, only the JSON changes.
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
- Each frame is its own sketch, with its own layers. It shows that sketch at 1:1 scale. Resizing the frame changes the sketch's page size.
- Double-clicking a frame edits the sketch in place; Enter or "Open full-size" opens it full-size (decision 24, changed in Phase 3).
- When the sketch area becomes smaller (divider dragged, smaller paper), frames are not moved or shrunk automatically. Frames that no longer fit are clipped at the area's edge and marked in the editor, so the user decides.

## 4. One sketch for the whole page (decision 4: variant A)

One sketch can cover the whole page. It is stored outside the block tree, as `Sheet.pageSketch` (data model 3.3), with the full paper size. The owner chose **variant A** on 2026-12-14: the sketch lies **under the blocks**, and the blocks sit on top with a semi-transparent background, like order text on a map.

A **Blank canvas** project uses the same mechanism: a template with no blocks and one page sketch.

## 5. Validation rules for a template

Checked when a template is loaded or imported. A template that fails is refused with a message naming the rule and the node id.

1. `format` and `formatVersion` are known.
2. Every node `id` is unique.
3. Every split has at least 2 children, one `size` per child, each size > 0, and the sizes sum to 1 (within 0.001).
4. `kind` is one of the five known kinds. Unknown kinds are refused, not ignored.
5. At most one `sketchArea` block, at most one `timeline` block and at most one `tasks` block. Several `text` and `fields` blocks are allowed.
6. Every `labelKey` exists in `labels`. A `fields` block has at least one field.
7. The minimum sizes fit the smallest supported paper (A6, either orientation) inside the margins. For the default template: stacked minimum height is 15 + 8 + 30 + 12 + 12 = 77 mm, which fits the 89 mm available on A6 landscape; the widest minimum is the box row, 5 × 15 = 75 mm, which fits the 89 mm available on A6 portrait.
8. A template with no blocks at all is valid only as the Blank canvas template.

## 6. Not decided here

- Template editing inside the app (adding, removing or moving blocks) is not in the current scope. For now the owner changes the JSON file. Saving a whole project as a template (master prompt §10.3) is a different feature and is covered in the data model, section 9.
- Fonts and font sizes on the sheet follow the Phase 2 design.
