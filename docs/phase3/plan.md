# Phase 3 plan: drawing and canvas engine

NATO Operational Sketch Tool · 2026-12-15 · Status: **approved by the owner, 2026-12-15**

## Context
Phase 2 is approved (2026-12-15). Sketches exist as empty white pages: in frames on the planning
sheet, as the whole-page sketch, and full-size. Phase 3 makes them drawable. Master prompt Phase 3:
canvas rendering, zooming and positioning, general drawing tools, text annotations, selection, move,
resize, duplicate, delete, multi-selection, undo/redo. It also brings the layer management Phase 2
deferred (master prompt §8) and sketch duplication (§9.4). The data model already defines every
drawing shape, stroke, fill, font and the layer tree (`src/model/schema.ts`), so no redesign is needed.

Owner answers (2026-12-15), to be recorded as decisions 24–27:
- **24 Draw on the sheet too:** drawing works in the full-size view **and** in place on the sheet
  (inside frames and the whole-page sketch).
- **25 Layer colour** = a colour tag next to the layer name in the Layers panel. Objects keep their
  own colours; symbols are never recoloured (decision 13). Adds `color?` to `Layer` (data model §4).
- **26 Wheel zooms at the cursor**; pan with Space+drag or the middle mouse button. Sheet and sketch views.
- **27 Deleting a layer (or folder) deletes its objects**, after a confirmation that says how many; undoable.

## Not in Phase 3
Symbols (Phase 4), tactical graphics (Phase 5), linking sketches to phases (Phase 6), autosave
journal / `.nsk` (Phase 7), export and print (Phase 8). Also not: vector node editing (master prompt
§6.2 forbids it), rotation handles (not required; stored `rotation` stays 0), snapping/grid, copy and
paste between sketches.

## Key design choices (for approval)
1. **One renderer, one editor.** `src/canvas/SketchScene.tsx` draws a sketch's objects as SVG in mm:
   base level first, then layers bottom-up, a layer only if it and its folders are visible, layer
   opacity on its `<g>`. `src/canvas/SketchEditor` adds tools, selection and handles on top. Both are
   used in the full-size view and inside each frame / the page sketch on the sheet, with an mm offset.
2. **Editing in place on the sheet (decision 24).** One sketch is "being edited" at a time:
   - **Double-click** a frame (or the page sketch) now edits it **in place**: it gets an editing
     outline, the rest of the sheet dims, and blocks let the pointer through to the page sketch.
     Esc or a click outside leaves it. *This changes stage 2.5, where double-click opened full-size.*
     Full-size stays one action away: the "Open full-size" button (Properties, Sketches list), Enter on
     a selected frame, and the breadcrumb back.
   - Picking a drawing tool and pressing inside a frame starts editing that sketch and draws at once;
     outside any frame it goes to the page sketch; with neither, a hint says to add a sketch.
   - When no sketch is being edited, frames behave as in Phase 2 (move, resize, select) and block
     text stays editable.
   - Drawing is clipped to the frame; coordinates are the sketch's own mm (frames are 1:1, decision 18).
3. **Spike d optimisations from the start:** pan/zoom gestures use a CSS (GPU) transform and redraw
   once on release; a drag lifts the selection into a drag layer and drops it back (z-order kept).
   Click hit testing uses the browser (topmost wins, §8.5); marquee uses model bounding boxes.
4. **New objects go to the active layer** (selected in the Layers panel), or to the base level when
   the sketch has no layers or none is active (decision 18). A hidden or locked active layer refuses
   drawing with a message. Locked and hidden objects cannot be selected or changed (§8.5).
5. **Tools (master prompt §6.1)** and how each is stored:
   - Freehand → `freehand` (points simplified, Ramer–Douglas–Peucker 0.2 mm).
   - Line → `line`; Arrow → `line` with `endArrow: 'filled'`; Polyline → `polyline`.
   - Rectangle → `rect`; Circle → `ellipse` with rx = ry; Ellipse → `ellipse`.
   - Polygon → `polygon` (click points; double-click or Enter closes).
   - Filled area → freehand outline closed into a `polygon` with a fill.
   - Text → `text` (§6.6).
   - Shift constrains (45° lines, square, circle). Esc cancels a shape in progress.
6. **Styling (§6.3–6.5):** stroke colour, width, solid/dashed/dotted, transparency; fill colour and
   transparency; border colour, width and style. Transparency is the colour's alpha (`#RRGGBBAA`).
   Colour presets, in one data file, clearly drawing colours and not APP-6 affiliation colours:
   black, white, grey, blue `#0070C0`, red `#D00000`, green `#008A3E`, yellow `#E6B800`,
   purple `#7F3F98`, plus a custom colour picker. The current style is remembered for new objects
   (view state, not undoable).
7. **Text (§6.6):** click to place, type in place (one undo step per finished edit). Font family
   Arial (stored as `Arimo`, metric-compatible), Roboto, Open Sans; size in pt; bold, italic,
   underline; colour; left/centre/right; optional background (box fill and border). Bundle
   `@fontsource/open-sans` and `@fontsource/arimo` (open licences, precached for offline).
8. **Viewport (decision 26):** wheel zooms at the cursor (10 %–800 %), Space+drag or middle drag pans,
   Fit and the presets stay. Same component for sheet and sketch views (`src/workspace/zoom.ts`).

## Stages (one per session, each tested, then committed)

### 3.1 Scene and viewport
- `SketchScene` renders every drawing shape (strokes, dashes scaled by width, arrowheads, fills,
  text with wrapping in a box), layer order, visibility and opacity.
- Frames and the whole-page sketch on the sheet show their content (clipped); the full-size view uses
  the same renderer.
- Viewport: wheel zoom at cursor, pan, GPU-transform gestures with commit on release.
- Bundle Open Sans and Arimo.
- **Tests:** unit (shape → SVG attributes, dash patterns, visibility through folders); e2e (zoom at
  cursor keeps the point under the mouse, pan, content visible in a frame and full-size).

### 3.2 Drawing tools (full-size view)
- Tool bar with the 10 tools and keyboard shortcuts (V select, P freehand, L line, A arrow,
  Y polyline, R rect, C circle, E ellipse, G polygon, F filled area, T text).
- Shape creation, constraints, cancel; objects to the active layer or base; one undo step each.
- **Tests:** unit (creation geometry, simplification, constraints); e2e (each tool makes the right
  stored object; undo/redo; saved after reload).

### 3.3 Selection and editing
- Click (topmost), Shift-click, marquee, Ctrl+A; move by drag (drag layer) and arrow keys (1 mm,
  Shift 10 mm); resize handles for one or several objects (scaled around the opposite corner; Shift
  keeps proportions); Ctrl+D duplicate (+5 mm); Delete.
- **Tests:** unit (bounds, hit rules for locked/hidden, resize maths for each shape); e2e (select,
  move, resize, duplicate, delete, multi-select, each one undo step).

### 3.4 Styling and text
- Properties panel for the selection (or for new objects when nothing is selected): all of §6.3–6.6;
  colour presets and picker; arrowheads on lines and polylines.
- Text placement, editing in place and formatting.
- **Tests:** unit (style recipes on mixed selections); component (Properties); e2e (style a shape,
  type and format text, reload keeps it).

### 3.5 Layers and folders
- Layers panel: create, rename, delete (decision 27), duplicate, reorder by drag and drop and by
  keyboard, show/hide, lock, opacity, colour tag (decision 25), the active layer, "Move to layer" for
  the selection, the base level shown as the bottom row.
- Folders: create, rename, delete, expand/collapse, reorder, move layers in and out.
- The 10-layer limit: the add/duplicate actions are refused with a clear message (§8.1).
- Schema: `Layer.color?` (data model §4 amended; `schemaVersion` stays 1, data model §10.3).
- **Tests:** unit (tree recipes, limit, visibility/lock inheritance); component (panel); e2e (limit
  message at the 11th layer, hide/lock effects on canvas and selection).

### 3.6 Editing in place on the sheet
- Editing state for frames and the page sketch (design choice 2); tools and selection work inside it;
  clipping; blocks pass the pointer through while the page sketch is edited.
- Update stage 2.5 behaviour and its e2e (double-click now edits in place).
- **Tests:** unit (sheet mm ↔ sketch mm mapping); e2e (draw in a frame on the sheet, then open it
  full-size and see the same object; draw on the page sketch under blocks; leave with Esc).

### 3.7 Sketch duplication, performance, close the phase
- Duplicate sketch (§9.4): copies layers and objects with new ids, placed as a new frame (cascaded;
  clipped and flagged if bigger than the area, as today).
- Performance check in the app: 2,000 objects, pan/zoom/drag about 60 fps (spike d target).
- `PHASE3_REPORT.md`, CLAUDE.md, module READMEs, screenshots, zip.

## Critical files
- New: `src/canvas/SketchScene.tsx`, `src/canvas/SketchEditor.tsx`, `src/canvas/tools/*`,
  `src/canvas/geometry.ts`, `src/canvas/objectOps.ts` (object recipes), `src/layers/` (panel, tree
  recipes), `src/drawing/presets.ts` (colours), `src/workspace/Viewport.tsx`.
- Changed: `src/canvas/SketchPage.tsx`, `src/sheet/SheetView.tsx` (frames and page sketch content,
  editing state), `src/workspace/Workspace.tsx` (tool and selection state), `src/workspace/Panels.tsx`
  (Layers, Properties), `src/workspace/zoom.ts`, `src/model/schema.ts` + `integrity.ts`
  (`Layer.color`), `src/i18n/en.ts`, `e2e/pwa.e2e.mjs`, `docs/phase1/data-model.md` §4.
- Reused: the store's `commit`/`preview`/`endGesture`/`cancelGesture` (`src/project/store.ts`) for
  one undo step per action and per drag; `countLayers` and `MAX_LAYERS_PER_SKETCH`
  (`src/model/integrity.ts`); frame geometry (`src/sheet/frames.ts`); `uuidv7` (`src/model/ids.ts`);
  spike d's drag layer and GPU gestures (`spikes/d-perf/`).

## First steps of stage 3.1
Copy this plan to `docs/phase3/plan.md`; record decisions 24–27 in CLAUDE.md §3 and the Phase 3
status in §2; then build 3.1.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`, printing summaries only.
- e2e covers every tool, selection, layers, in-place editing, undo/redo, persistence after reload,
  and that offline load still works.
- At the end: performance check at 2,000 objects; `npm run package`; zip on port 8765.

## Risks
- In-place editing (stage 3.6) is the most complex part: frame moves vs object selection, blocks over
  the page sketch. Mitigation: the explicit editing state, and its own stage with its own tests.
- Many frames each with a scene could be slow on a large sheet. Mitigation: measure in 3.7; render
  frames that are not being edited as static SVG.
- Text in SVG must match the PDF later (Phase 8). Mitigation: same bundled fonts; check again then.
