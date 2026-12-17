# Phase 5 plan: tactical graphics (lines and areas)

Endstate · 2026-12-16 · Status: **approved by the owner, 2026-12-16**

## Context
Phase 4 is approved: single APP-6(E) symbols can be found, filled in, placed and edited. Boundaries, phase lines, assembly areas, attack arrows, obstacles and mission tasks are still missing. Phase 5 adds them as a module of their own, separate from the drawing tools (master prompt §7 and Phase 5), checked against the standard.

Already there: the codes and names, the stored shape (`TacticalGraphicObjectSchema` in `src/model/schema.ts`), the standard's pictures for 297 of the 300 codes (cut out locally), and the `mil-sym-ts` library, tested in Phase 0.

## Your answers (to be recorded as decisions 45 to 48)
- **45 Boundaries can be placed** (25:110100). Table A-32 calls it a heading, but Chapter 8 (pp. 396 to 399) gives it a template and draw rules. The contradiction goes into the rules document and the report.
- **46 Scope:** all lines and areas, common ones first: 262 land ones, then 21 airspace and 18 maritime (301 with Boundary).
- **47 Checking:** I compare every pair and list the differences. You judge the flagged ones plus the common ones. The rest stays "not yet checked".
- **48 Curves:** a "Smooth" switch per graphic where the shape is free; straight is the default, except for the axes of advance and Advance to Contact, which start smooth (decision 51).

## What I tested for this plan
- `mil-sym-ts` draws all 301 codes offline, in about 4 ms each (the first one about 0.9 s). Its coordinates are flat, so they can be mapped to our mm exactly. Hostile turns red, obstacles stay green, and "planned" turns the line dashed for 284 of 301. The other 17 must be checked: some are always dashed, others may be wrong.
- **It is large:** the version I tested is 9.7 MB, about 1.5 MB compressed, so the zip grows from 2.7 MB to roughly 4.3 MB. It loads only when a graphic is needed.
- Eighteen graphics use a hatch pattern or a small picture instead of vector lines. That would print badly, so we draw those fills and marks ourselves.
- Its default text goes over the line. The standard's template decides which text goes where, as with the control points (decision 33).
- Three codes mean another symbol in the library (25:141200, 152300, 291000), and 25:142000 and 25:213800 have no known shape. They stay placeholders until we have our own approved drawing.
- The library contains one network call. Stage 5.1 finds out what it is for. It must never run; the tests block the network and fail if it tries.

## Not in Phase 5
Map scale or real distances, export (Phase 8), linking graphics to phases (Phase 6), cyberspace graphics (decision 1), and country codes on boundaries: the standard does not list them, so a country can only be typed in the designation.

## Key design choices
1. **Same approach as symbols.** A graphic is stored as code, control points in mm and text fields, never as a picture. A new `GraphicRenderer` sits behind the engine, the library's SVG goes through the existing allow-list (`src/symbols/svgParts.ts`), and results are cached.
2. **No map scale, so sizes are drawn.** For circles, rectangles and range fans the standard gives a distance. On our paper you drag the size. It is stored as extra points in mm. A distance (AM) is only a text you type, and the app says so.
3. **Points follow the standard's draw rules.** Each code has its number of points, their order and what each one does. The app shows a hint per click ("Point 2: the tip of the arrow") and refuses too few or too many.
4. **Two small additions to the data model:** `smooth?` and `labelMm` (text height, default 3 mm; arrowheads and marks scale with it). No migration is needed, because no stored project can contain a graphic yet.
5. **Colours and line style follow the standard** (decision 13): identity gives the colour, status gives solid or dashed. Users change those two, not the colour itself. This is how "Color" and "Line style" in §7 are met.
6. **Labels stay readable:** capital letters, never upside down (8.1.6), in the bundled Arimo.
7. **A panel of its own**, "Tactical graphics", next to the symbol library. It reuses the category tree, search, tiles and information card, but not the drawing tools.

## Stages (one per session, each tested, then committed)

### 5.1 Standard data and rules
- `data/app6e-v1/graphics.json`: per code the draw rule, number and meaning of points, text fields and their places, and the page, read from the templates on contact sheets (as `point-fields.json` was made). Common land ones first; what is not read yet is listed.
- Boundary becomes placeable, with its echelon (field B). Generator, code list and counts follow.
- `isGraphic` next to `isPlaceable`, and rules for points, fields, identity and status, in `src/symbols/validate.ts`. `docs/phase4/validation-rules.md` gets a part for lines and areas.
- Choose the library build for the browser, load it on demand, raise the offline cache limit (`vite.config.ts`), and add its Apache-2.0 licence.
- **Tests:** every code has a rule or is listed; valid and invalid point counts; the library loads offline.

### 5.2 Drawing on sketches
- `src/symbols/graphicRenderer.ts` and `src/canvas/GraphicShape.tsx`: mm to library and back, our own labels, hatching and marks, the placeholder, and the "!" for a broken rule. Shown full-size, in frames and on the page sketch.
- **Tests:** all 301 draw or give the placeholder; the drawing goes through its points to within 0.1 mm; nothing is cut off; hostile text stays text; colours per identity; dashed when planned.

### 5.3 Placing and editing
- Place by clicking points, with a live preview; Enter or double-click finishes, Backspace takes back a point, Esc cancels. One undo step.
- Selected: drag a point, add one on a line, delete one, move or resize the whole, "Reverse direction" (which side a line's teeth are on). Works with layers, marquee, duplicate, delete and mixed selections, also on the sheet.
- **Tests:** unit (points, limits, resize); e2e (place, edit a point, undo, reload, locked layer, on the sheet).

### 5.4 Tactical graphics panel and details
Split on 2026-12-17. **5.4a (done):** the panel, search, card, form, details of one or several, and the help of the drawing tools in a hover card (decision 55). **5.4b (done):** smooth (decisions 48 and 51), favourites, and the hover card over placed graphics.
- The panel, the form (identity, status, echelon, text fields, label size, smooth), Symbol details for placed graphics, the hover card and favourites. The search no longer says "comes in Phase 5".
- **Tests:** component (only the fields of the template); e2e (find, fill in, place, edit, favourite, reload, all offline).

### Extra stage after 5.4: rotating drawings (owner, 2026-12-16; decision 52) (DONE 2026-12-17)
- A rotate handle and an angle field in Properties for general drawing objects, one or several at once, one undo step.
- Selection boxes, handles, hit testing, marquee and resizing follow the turned shape. Rectangles, ellipses and text
  already store `rotation`; lines, freehand and polygons turn their points. No migration.
- Symbols stay as in decision 31. Lines and areas of the standard are not part of it: their points set the direction.
- **Tests:** unit (turning, boxes, resize of a turned shape); e2e (turn, select, resize, undo, reload, on the sheet).

### 5.5 Comparison, common land graphics (DONE 2026-12-17)
Groups 11, 12, 14, 15, 26 to 29, 31, 33 and 34 (196 codes). Groups 17 to 24, 30 and 37 are left for 5.6, with the codes without a drawing.
- The review page gets a "Lines and areas" list: the standard's template and example beside ours, drawn with the same points. I look at every pair and write down what differs.
- Wrong ones are corrected or drawn by us, and wait for your approval (as in decision 35).
- **Your task:** the flagged ones and the common ones. Later stages do not wait for it.

### 5.6 The rest
- Remaining fields and draw rules, airspace and maritime graphics, the five codes without a drawing, and the same comparison for these.

### 5.7 Check and close the phase (DONE 2026-12-17, `PHASE5_REPORT.md`)
- Process your verdicts; performance with 500 graphics and with a mix of 2,000 objects (target about 60 fps); `PHASE5_REPORT.md`; About lists (decision 44); READMEs, screenshots, zip, version 0.5.0.

## Critical files
- New: `data/app6e-v1/graphics.json`, `src/symbols/graphicRenderer.ts`, `src/canvas/GraphicShape.tsx`, `src/canvas/GraphicPlacer.tsx`, `src/graphics/` (panel).
- Changed: `src/symbols/` (`validate.ts`, `engine.ts`, `svgParts.ts`, `search.ts`), `src/canvas/` (`SketchScene.tsx`, `selection.ts`, `SelectionEditor.tsx`, `objectOps.ts`, `tools.ts`), `src/model/schema.ts`, `src/workspace/` (`Panels.tsx`, `Workspace.tsx`), `src/storage/favorites.ts`, `tools/app6_codelist/`, `tools/app6_compare/`, `docs/phase1/data-model.md` §5.3.
- Reused: `addObjects` and `drawTarget` (`objectOps.ts`), the points mode of `SketchEditor.tsx`, the drag layer, `LibraryBrowser`, `SymbolForm`, `useSymbolCard`, the approval of own drawings (`own-drawings.json`).

## First steps of stage 5.1
Copy this plan to `docs/phase5/plan.md`, record decisions 45 to 48 and the Phase 5 status in CLAUDE.md, then build 5.1.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`, and the tests in `tools/app6_codelist`.
- End of phase: `npm run perf`, `npm run package`, and a walk-through offline from the extracted zip: place a boundary with its echelon, a planned phase line, an assembly area, an attack arrow and an obstacle; edit their points and texts; reload.

## Risks
- **The library follows later revisions and US rules**, so some drawings will differ from Ver 1. The comparison finds this, and unchecked ones are marked.
- **Reading 301 templates is the largest job**, and it is done by eye. Mistakes are possible; your check and the "not yet checked" mark cover this. If the common ones take more than planned, 5.6 is split, not cut short.
- **Our own labels on curved or short lines** can collide. They are placed as in the template, and the user can make them smaller.
- **Smoothing** may not suit lines with teeth or waves. The switch appears only where it draws correctly.

## Technical notes for stage 5.1 (from the tests for this plan)
Tested with `mil-sym-ts` 2.11.1 (the Node build, installed in `spikes/a-symbols` and `tools/app6_codelist`) on 2026-12-16.
- **Browser build:** a separate package, `@armyc2.c5isr.renderer/mil-sym-ts-web`, 2.11.3, Apache-2.0, main file `C5Ren.mjs`, 34 MB unpacked. Not installed or tested yet; compare its drawings with the Node build.
- **Call:** `WebRenderer.RenderSymbol2D(id, name, description, code, "x,y x,y", widthPx, heightPx, "0,0,0.01,0.007", modifiers, attributes, WebRenderer.OUTPUT_FORMAT_GEOSVG)`. Give a small area at the equator: x and y then map linearly to pixels (y counts from the bottom). The result has `<g transform="translate(...)">` around paths in those same pixels.
- `AM` is in metres within that area: 0.01 degree is about 1,113 m. A circle with AM = 200 came out at the expected size.
- **The result contains** `path`, `text`, and sometimes `image`, `defs` and `pattern`. The font attribute did not change `font-family="arial"`. Each text comes several times: a white outline, then the letters.
- **Hatch pattern** (13): 151100, 172000, 240301, 240302, 240303, 270400, 271700, 271701, 271800, 271801, 271900, 272000, 272001. **Picture without a pattern** (5): 110500, 270707, 270800, 270801, 290101.
- **Not changed to dashed when planned** (17): 140605, 141200, 151202, 151406, 220104, 230100, 230200, 260200, 271201, 271202, 271500, 271600, 290400, 340600, 340700, 341200, 343100.
- **Same colour when hostile:** most obstacles (green), 200600 and 282003 (purple). Check 282003 against 8.1.4.
- **Draw rules:** `MSLookup.getInstance().getMSLInfo(code).getDrawRule()` gives one per code, about 60 in all. LINE1 (62 codes), AREA1 (80), RECTANGULAR1 (18), CIRCULAR1 (18), AREA10 (11) and LINE5 (9) cover two thirds.
- **The network call** is `fetch(url)` at line 29843 of `C5Ren.cjs`. It did not matter in the tests, but what it is for is not known yet.
- **No picture cut out** for 190100, 190200 and 218400. Boundary has no row with template and example; its pictures are in Table 8-1 (pp. 397-398) and Figure 8-5.
- **General rules:** 8.1.4 colours and 8.1.5 status (p. 393), 8.1.6 labels (p. 394), 8.2 boundaries (pp. 396-399), 8.4 lines (p. 403). "ENY" at least twice is only needed when red is not available.
- Contact sheets come from `tools/app6_compare/out/icons/25-<code>-1.png` (template) and `-2.png` (example).
