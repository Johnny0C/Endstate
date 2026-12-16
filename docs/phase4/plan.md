# Phase 4 plan: APP-6(E) symbol engine

NATO Operational Sketch Tool · 2026-12-15 · Status: **approved by the owner, 2026-12-15**

## Context
Phase 3 is approved: sketches can be drawn on, but hold no NATO symbols. Phase 4 adds them (master prompt §5 and Phase 4): library, search, builder, live preview, validation, placement, favourites and symbol information, checked against the standard.

Already there: the code list with 1,250 entity codes (`data/app6e-v1/codelist.json`), the stored shape of a symbol (`SymbolObjectSchema`, `SidcSchema` in `src/model/schema.ts`), and `milsymbol` 3.0.6 as tested renderer. The app stores symbols but does not draw, select or create them yet.

Owner answers (2026-12-15), to be recorded as decisions:
- **28 Checking the drawings:** the owner checks the pairs an automatic comparison flags as most different, plus a sample. Everything else stays marked "not yet checked" in the app.
- **29 Point-type control measures** come in Phase 4, in their own library category. Lines and areas stay in Phase 5.
- **30 Favourites** are kept in this browser, for all projects. They do not travel with a project file.

## Not in Phase 4
Lines and areas of symbol set 25 (Phase 5), export (Phase 8), favourites export (Phase 7), other symbol sets (decision 1), drawing our own icons for the 34 codes that were placeholders before the review (decision 12). Symbols judged "different" in the review do get a corrected or own drawing (stage 4.2c).

## Findings behind this plan
- The standard has tables for every code field: identity, status, HQ/task force/dummy and echelon/mobility/leadership (A-1 to A-9). Table 1-5 lists the text fields with their length and the symbol sets they belong to. So most validation can come from the standard, not from us.
- `milsymbol` fill colours match the standard's computer-generated colours (Table 1-15) for all seven identities.
- The standard prints its icons as pictures in tables next to the official name, so they can be put beside our drawings locally.
- The standard has a line saying point symbols cannot be rotated (p. 402). Its movement arrow (field Q) shows direction instead.
- The tables give a name and sometimes a remark per symbol, but no separate meaning.

## Key design choices
1. **`SymbolEngine` interface** (`src/symbols/engine.ts`), with `milsymbol` behind it. It returns drawing parts, anchor and bounds. A code marked `placeholder`, or a modifier marked so, gives the grey dashed placeholder (decision 12). `isValid()` is never used as validation.
2. **Safe, crisp SVG.** The library's SVG is parsed into an allow-list of shapes and rendered as React elements, never inserted as raw HTML, because labels hold user text. Results are cached per configuration. Text uses the bundled Arimo.
3. **Size and anchor.** `sizeMm` is the standard's basic symbol size L (the octagon), default 10 mm, so adding labels never changes the scale. The anchor is the symbol's true point; for a headquarters, the foot of the staff. Corner handles only, always uniform (decision 14).
4. **No rotation of point symbols.** Direction uses the movement arrow, a number in degrees. This is how "rotate where applicable" (§5.8) is met. Stage 4.1 confirms the p. 402 rule applies to all our symbols; if not, I report back before building.
5. **Invalid combinations cannot be made.** The builder offers only allowed values. Changing the base symbol drops attributes that no longer apply, and says which. A pure `validateSymbol()` guards every route in: builder, favourites, loading a project. A stored symbol that fails is kept and marked invalid, never silently changed.
6. **Standard colours only** (decision 13): the style panel does not apply to symbols. Layer transparency does.
7. **Rows marked "training or hierarchical only"** are category headings, not selectable symbols.
8. **Meaning (§5.7):** the information panel shows official name, code, category path, remark, available modifiers, and "checked / not yet checked / not available". It says no separate meaning exists, because the standard gives none in its tables and we do not invent one.

## Stages (one per session, each tested, then committed)

### 4.1 Standard data and validation
- Extend `tools/app6_oracle/extract.py` with Tables A-1 to A-3, A-6 to A-9, 1-5, 1-9 and 1-15. Only codes, names, formats and short values go into the app, not the standard's prose.
- Extend the generator and `codelist.json` (format version 2): field values, which apply to which symbol set, text field formats, modifier remarks such as "Used with Electric Power".
- Recheck SIDC positions 21 to 30 (open note in data model §5.1) and the rotation rule.
- `src/symbols/codelist.ts` (typed, loaded on demand), `sidc.ts` (fields to the 30-digit code and back), `validate.ts`.
- **Tests:** each rule with valid and invalid cases; byte-identical regeneration; all 1,145 usable codes round-trip.

### 4.2 Engine, rendering and the comparison page
*Split on 2026-12-15 (owner): 4.2a, engine and drawing, is done. 4.2b, the comparison page and the "different" verdicts, is done too; the owner's review is open (`tools/app6_compare/README.md`).*
- `SymbolEngine`, the milsymbol adapter and the placeholder; `SketchScene` draws symbols in mm, everywhere a sketch is shown.
- `tools/app6_compare/`: extracts the standard's icons to a git-ignored folder, scores the difference per symbol, and writes a local page with both pictures, most different first. The owner clicks "same", "different" or "unsure" and saves a verdict file (`data/app6e-v1/drawing-review.json`: codes and verdicts only).
- Codes judged "different" become placeholders on regeneration.
- **Tests:** every usable point code draws or gives the placeholder; hostile text in labels stays text; colours against Table 1-15.
- **Owner task, after this stage:** the flagged pairs. Later stages do not wait for it.

### 4.2c Drawings corrected to the standard
*Added on 2026-12-15 (owner, decisions 32, 35 and 36). Comes before 4.3. **Done on 2026-12-15**; the owner approved all 41 drawings.*
- **Size and place:** the land icons whose shape is right but whose size differs more than 15% (142 by the last comparison), or that are placed differently, are scaled and moved to the standard's octagon. The comparison writes the factors to a committed data file (numbers only); the engine applies them to the icon, never to the frame, modifiers or labels. Check that a corrected icon still fits its frame for every identity.
- **Corrected drawings:** the 41 symbols judged "different". Simple changes to the library's drawing where that is enough (21 air points without the two vertical lines, filled instead of open shapes, a missing square, an extra line, a turn, a colour); our own vector drawing where it is not (e.g. Religious Institution, Utility Vehicle). Drawn by us from the picture, never copied as an image.
- They sit behind the engine as a renderer of their own, so the code list says which drawing a code uses.
- **Until the owner approves a drawing it stays a placeholder in the app.** The review page shows the new drawings in a list of their own, and a verdict belongs to the drawing it was given for: "same" releases it.
- "Same" verdicts on icons that are only scaled stay valid.
- **Open question for the owner:** 25:212902 "Q", where the standard prints a Y.
- **Tests:** unit (every correction applies to an existing code and changes the drawing; corrected sizes within 15% of the standard; no frame or label moved); the comparison run again; e2e (a corrected symbol on a sketch).
- **Owner task, after this stage:** check the 41 new drawings.

### 4.3 Placing and editing on the canvas
*Done on 2026-12-16.*
- Extend selection to symbols: hit test, marquee, move, uniform resize, duplicate, delete, layers, mixed selections with drawings.
- Place by click (several in a row until Esc) or by dragging from the panel, full-size and on the sheet. New symbols go to the active layer.
- **Tests:** unit (bounds, resize, mixed selections); e2e (place, move, resize, undo, reload, hidden and locked layers).

### 4.3b Fields of the control points
*Added on 2026-12-15 (owner, decision 33), after the demo in `spikes/e-point-fields/`. **Done on 2026-12-16**; the owner's look at the placement is open.*
- Fields per symbol: a data file says which text fields each point of set 25 has, read from its template in Chapter 8, with its page. `validate.ts` and the builder use it instead of the list for the whole symbol set.
- The engine draws what milsymbol leaves out (H1, T1, W1 and others in the templates), placed as in the template, and N ("ENY") when the point is hostile. This is part of the engine, so it shows wherever a symbol is shown, and `undrawn()` no longer reports these fields.
- The outside texts get the size of the standard's examples; milsymbol draws them much larger.
- Order: Command and Control Points first, then the other points. Points whose template has fields we do not draw yet are listed, not hidden.
- The review page shows these points with their fields filled in, next to the standard's example.
- **Tests:** unit (fields per symbol, each field drawn, long texts fit the box, hostile text stays text); e2e (a checkpoint with every field, also after reload).

### 4.4 Library and search
- Symbol library panel: category tree from the code list, search on name, code and category, identity switch (friend, hostile, and so on), preview tiles drawn only when in view.
- Information card on hover and on keyboard focus.
- **Tests:** unit (search ranking); component; e2e (find, read the card, place, all offline).

### 4.5 Builder and Symbol details
*Done on 2026-12-16.*
- One form for a new symbol and for a placed one, with live preview. Basic: identity, status, echelon or mobility, HQ/task force/dummy, unique designation, higher formation. Advanced: sector and common modifiers, context, and the other text fields.
- Only fields the standard allows for that symbol set are shown. For control points, only the fields in the symbol's own template (4.3b). A field that still cannot be drawn is shown with a note that it is stored but not drawn.
- Several symbols selected: shared fields can be changed together.
- Hover card for placed symbols (owner, decision 41): after about half a second with the Select tool, on the sheet and full-size; not while drawing, dragging or placing. Official name, code, category, the symbol's own values in words (identity, status, echelon, designation, higher formation and so on), whether the drawing is checked, and any rule it breaks. Reuses the card from 4.4, without the lists of possible modifiers. Never in exports.
- **Tests:** component (fields per symbol set, dropped attributes); e2e (edit a placed symbol, one undo step per change; the hover card on the sheet and full-size, and not during a drag).

### 4.6 Two rule changes, then favourites
- First, two small rule changes (owner, 2026-12-16), both through `tools/app6_codelist` and `npm run codelist`, never by hand in `codelist.json`:
  - **Decision 42:** 25:160200 and 25:212900 become headings that cannot be placed. Keep them apart from the standard's own "training or hierarchical only" rows (`trainingOnly`), so that the source stays clear; `isPlaceable`, `validateSymbol`, the engine and the library must all follow. One that was already placed is kept and marked, never removed.
  - **Decision 43:** field Y accepts 10 to 22 characters instead of 12 to 22 (`fields.mjs`).
  - Update `docs/phase4/validation-rules.md`, the counts in `docs/phase1/coverage.md`, and the tests.
- Save the current configuration with a name, then place, rename, reorder or delete it. New `favorites` table as Dexie version 2, with existing projects untouched. Validated on load; an invalid one is shown as such and cannot be placed.
- **Tests:** unit (the two headings cannot be placed or found as symbols; Y with 9, 10, 22 and 23 characters; upgrade from version 1 keeps projects); e2e (save, use in another project, reload).

### 4.7 Check and close the phase
*Done on 2026-12-16 (`PHASE4_REPORT.md`); the owner approved the six new drawings.*
- Redraw the six icons with lines that follow the frame, after the standard (owner, decision 37); they wait for approval like the other own drawings.
- Process the owner's verdicts; regenerate the code list and `docs/phase1/coverage.md`.
- Performance with 2,000 symbols (`PERF_SYMBOLS=1 npm run perf`, target about 60 fps). Measured in 4.3: not met yet (44 fps zoom, 32 fps dragging one); 500 symbols are smooth.
- `PHASE4_REPORT.md`: exactly which rules are enforced and which are not, how many drawings are checked, all known differences. No claim of full compliance.
- README, module READMEs, CLAUDE.md, About (milsymbol's MIT notice), screenshots, zip.

## Critical files
- New: `src/symbols/` (`codelist.ts`, `sidc.ts`, `validate.ts`, `engine.ts`, `milsymbolEngine.ts`, `SymbolShape.tsx`, `search.ts`), `src/library/` (panel, builder, information card, favourites), `tools/app6_compare/`.
- Changed: `tools/app6_oracle/extract.py`, `tools/app6_codelist/generate.mjs`, `src/canvas/` (`SketchScene.tsx`, `selection.ts`, `SelectionEditor.tsx`, `SketchEditor.tsx`), `src/workspace/` (`Panels.tsx`, `Workspace.tsx`), `src/storage/db.ts`, `src/i18n/en.ts`, `e2e/pwa.e2e.mjs`, `e2e/perf.mjs`, `docs/phase1/data-model.md` §5 and §10.1.
- Reused: `addObjects`, `replaceObjects`, `drawTarget` (`src/canvas/objectOps.ts`), the drag layer (`SketchSvg`), store gestures (`src/project/store.ts`), `copyOfSketch`.

## First steps of stage 4.1
Copy this plan to `docs/phase4/plan.md`, record decisions 28 to 30 and the Phase 4 status in CLAUDE.md, then build 4.1.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`, plus the tests in `tools/app6_codelist`; summaries only.
- End of phase: `npm run perf`, `npm run package`, the zip on port 8765, and a walk-through offline: find a symbol, configure it, place it, edit it, save it as a favourite, reload.

## Risks
- **milsymbol follows later revisions**, so a drawing can differ from Ver 1 even where the name matches. The comparison page finds this; unchecked drawings are marked.
- **The automatic comparison is rough** (small pictures, some icons shown without a frame). It only sets the order for the owner's check. It never approves a symbol.
- **Some rules exist only in prose** in the standard. These cannot be enforced automatically and are listed in the report.
- **App size:** milsymbol adds about 200 kB compressed and the code list about 25 kB. Both load on demand and are stored for offline use.
- **Symbol text** must match the PDF in Phase 8. It uses the same bundled font, and is checked again then.
