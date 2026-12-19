# Phase 9 plan: testing and refinement

Endstate · 2026-12-19 · Status: **approved by the owner, 2026-12-19**

Written for: the owner. On approval this file is copied to `docs/phase9/plan.md`, and your answers go into CLAUDE.md as decisions 72 to 74.

## Context
Phases 0 to 8 are approved. Every feature of the definition of done (master prompt §17) now exists. Master prompt Phase 9 asks for "comprehensive testing" and "fix identified issues before declaring the application complete". Its test list:
- symbol accuracy and validation;
- drawing, layers, multi-selection, undo/redo;
- timeline and phases;
- saving, restoration, import/export;
- offline, PWA install;
- PDF, printing, performance.

What we have now:
- 824 unit tests and 384 e2e checks, all in Edge.
- Gaps carried over from the reports:
  - block text that does not fit is cut off without a mark (since Phase 2);
  - a save during a drag followed by Esc saves nothing until the next change (Phase 7);
  - templates with phases are tested only by unit tests;
  - file sizes of very large projects were never measured;
  - 594 of 842 single symbols and 206 of 302 lines and areas are "not checked";
  - frames, echelons and modifiers were never compared with the standard.
- Two items you parked for "the cleanup phase": a symbol that moves with an attack arrow, and the assembly area name below "AA".

## Your answers (to record as decisions)
- **72 Scope:** testing and the fixes it finds, the overflow mark, **and both parked items**: attaching a symbol to an attack arrow, and the AA name below.
- **73 Symbol checking:**
  - Claude compares about 150 commonly used symbols, plus the frames, echelons, HQ, task force, status, mobility and modifier drawings, with the standard's examples.
  - You judge only the flagged ones.
  - The rest stays "not checked" (refines decision 28).
- **74 Browsers:**
  - Edge and Chrome: the whole e2e suite.
  - Firefox: a shorter run, fixing what breaks.
  - Safari cannot be tested on Windows; About says so.

## Before stage 9.3: files needed from you
This computer has none of the git-ignored local files that CLAUDE.md lists under "Working on another computer":
- `reference/APP-06_EdE_V1.pdf`;
- `tools/app6_oracle/out/`;
- `tools/app6_compare/out/`, the standard's pictures;
- `tools/aap15/out/`.

Please copy them from `Endstate-local-files.zip` into the same paths. Stages 9.1 and 9.2 do not need them. Stages 9.3, 9.4 and 9.6 do: they compare drawings, and 9.6 checks Figure 8-1.

## Key design choices
1. **A test matrix first.** `docs/phase9/test-matrix.md` maps every item of the Phase 9 list and of §17 to the tests that cover it: unit, e2e, or a check by you. Every empty cell gets a test or a reason. Notes for two of the items:
   - **"Timeline"** now means the phase lines (decision 60).
   - **"10 layers per project"** means per sketch (decision 2).
2. **Undo/redo across everything.**
   - One table-driven unit test runs every store recipe (objects, layers, sheet, phases, tasks, marking, frames). For each one it checks that undo gives back the exact earlier project and redo the later one.
   - A recipe added later without a row in the table fails the test.
3. **Robustness of file reading.**
   - A seeded test damages the v1 and v2 project files many times: cut bytes, changed bytes, a wrong JSON value at a random path.
   - The loader must always give a report or a salvage view, never a crash or a wrong project.
4. **Browsers.**
   - The e2e suite gets a `BROWSER` setting: `msedge` (default), `chrome`, or `firefox`. The Firefox engine is downloaded once by Playwright; it is a test tool only and never ships with the app.
   - Checks a browser cannot do are skipped by name and listed in the report:
     - Firefox has no PWA install on desktop;
     - Firefox has no CDP tab crash, which the recovery test uses (a `close` without `pagehide` is used instead);
     - Firefox has another PDF viewer.
5. **Symbol checks reuse the Phase 4 and 5 tools.**
   - `tools/app6_compare` (`npm run compare`, the review page, `drawing-review.json`) and the own-drawing path in `src/symbols/corrections.ts` are reused.
   - New are a list of the common symbols and a page of frame and amplifier examples drawn by our engine. They are compared with the standard's examples in Chapter 1 and 3: the identity frames, echelon, HQ, task force, feint/dummy, status, mobility and sector modifiers.
   - What differs gets a correction. Like before, it stays a placeholder (icons) or keeps the library's drawing (amplifiers) until you approve it on the review page.
6. **Attaching a symbol to an attack arrow (Figure 8-1).**
   - A placed unit symbol can be attached to an attack arrow on the same sketch and layer, in one of two ways: by dropping it inside the arrow with the Select tool and choosing "Attach to arrow" in Symbol details, or by dropping it from the library onto the arrow.
   - The symbol stores `attach: { to: <graphic id>, t, offset }`, its place along the arrow's centre line.
   - Every recipe that moves the arrow or its points, makes it smooth, or reverses it moves the symbol with it, in the same undo step. The symbol's x/y stay what is drawn, so renderers, hit tests and exports do not change.
   - The symbol keeps its size and stays upright. "Detach" in Symbol details frees it.
   - Deleting the arrow deletes the attached symbols too, after a question that says how many (as with layers, decision 27); undo brings them back.
   - **Stored format version 3**, with a 1→2→3 migration that changes nothing, tested on the frozen v1 fixture (data model 10.3).
7. **The overflow mark.** A block or field whose text does not fit gets the same dashed mark as clipped frames and labels, in the editor only; its Properties say so. The text is measured with `layoutText` (`src/canvas/render.ts`), the same function the export renderer uses (`pictureLayout.ts`), so screen and export agree on what is cut off.
8. **The AA name below.** For an assembly area (25:150200, decision 53) the name (field T) is drawn under "AA"/"TAA" instead of beside it. The change is made in the graphic text placement in `src/symbols/graphicShapes.ts` / `graphicText`. The verdict hash for 150200 then changes, so you judge it again on the review page.

## Stages (one per session, each tested and committed)
### 9.1 Test matrix and missing tests
- `docs/phase9/test-matrix.md`.
- The undo/redo table test (choice 2) and the damaged-file test (choice 3).
- e2e: a template with phases (save it, start a project from it, check the line places).
- Large project: 5,000 objects. Measure the size of the `.endstate` file, export and import time, and the time to open it; written down.
- **Fix:** a save during a drag, then Esc, now saves the restored state.
- **Tests:** the new ones; the whole suite stays green.

### 9.2 Chrome and Firefox
- The `BROWSER` setting in `e2e/pwa.e2e.mjs` and `e2e/perf.mjs`; `npm run e2e:chrome` and `npm run e2e:firefox`.
- Fix what breaks. Likely places: `PointerEvent` and drag and drop, `dblclick`, font measuring, the PDF tab, and Firefox's stricter CSP reports.
- About and the README say which browsers are tested.
- **Tests:** the full suite in Edge and Chrome; the Firefox run with its listed skips.

### 9.3 Symbol accuracy: comparing (needs the local files)
- `data/app6e-v1/common-symbols.json`: about 150 codes. I propose the list first and you may change it before comparing:
  - manoeuvre, fire support, engineer, reconnaissance, CBRN and logistics units;
  - main equipment;
  - the control points used most.
- A frames-and-amplifiers sheet: every identity × frame shape, echelons, HQ/TF/feint-dummy, status, mobility and sector modifiers. Drawn by our engine next to the standard's examples.
- Claude compares them and writes the differences, one sentence per code, as in 5.5. The review page gets the lists "Common symbols" and "Frames and amplifiers".
- **Your task:** judge the flagged ones (`npm run compare`).

### 9.4 Symbol accuracy: corrections
- Apply your verdicts (`npm run codelist`). Correct or redraw what differs, through the existing correction paths.
- You approve each drawing. The About counts are updated.
- **Tests:** code list tests, `graphicReview.test.ts`, and e2e on a sample of the corrected symbols.

### 9.5 Overflow mark and the AA name
- Choices 7 and 8.
- **Tests:**
  - unit: when text overflows, in both orientations and with grown text (decision 65);
  - e2e: the mark shows, is absent from the SVG and PDF, and the AA name stands below.

### 9.6 Attaching a symbol to an attack arrow
- Choice 6: the schema at version 3, recipes, Symbol details, the drop, and deleting.
- **Tests:**
  - unit: the migration on the v1 fixture; that moving, dragging a point, smooth and reverse each move the symbol; undo; deleting;
  - e2e: attach, move the arrow, the symbol follows; export and import keep it.

### 9.7 Trial run and fixes
- Claude makes a realistic plan through the interface with a script: install, the sheet, three phases, symbols, graphics, tasks, the marking, export, print. It lists everything that is slow, unclear or broken.
- **Your task:** make one real plan yourself and send what bothers you, by the end of this stage.
- Claude fixes everything found, in the same stage. Anything too large is reported to you before building.

### 9.8 Close the phase
- Performance rerun (gestures and exports).
- About (decision 44), the READMEs, screenshots, `PHASE9_REPORT.md`, version 0.9.0, and the zip walk-through offline on 8765 in Edge and Chrome.

## Not in Phase 9
- Phones and tablets: the mobile phase after this one (decision 71).
- The planning view (timeline editor), noted for later.
- Checking all remaining symbols (decision 73).
- Testing Safari or macOS.
- Deploying to endstate.tdelta.nl: only when you ask.

## Critical files
- **New:**
  - `docs/phase9/test-matrix.md`;
  - `data/app6e-v1/common-symbols.json`;
  - a frames page in `tools/app6_compare/`;
  - `src/model/` migration 2→3;
  - tests next to their modules.
- **Changed:**
  - `e2e/pwa.e2e.mjs`, `e2e/perf.mjs`, `package.json` (scripts);
  - `src/model/schema.ts` and `load.ts` (`attach?`, version 3);
  - `src/canvas/objectOps.ts`, `graphicEdit.ts`, `selection.ts` (moving attached symbols);
  - `src/library/SymbolDetails.tsx`;
  - `src/sheet/SheetView.tsx` (overflow mark);
  - `src/symbols/graphicShapes.ts`;
  - `src/shell/AboutDialog.tsx`, `src/i18n/en.ts`;
  - `docs/phase1/data-model.md`.
- **Reused:**
  - `layoutText`/`measureText`;
  - `migrate()` and the v1 fixture;
  - `withGraphicVerdict` and `corrections.ts`;
  - the compare tool and the review page;
  - `ConfirmDialog`;
  - `compareImages` and the PDF helpers in the e2e suite.

## Verification
- In each stage: `npm run lint`, `npm run typecheck`, `npm test`, and `npm run e2e` (PowerShell). From 9.2 on, also `npm run e2e:chrome`; the Firefox run in 9.2 and 9.8.
- At the end: the zip offline on 8765 in Edge and Chrome; every row of the test matrix filled in.

## Questions, with my proposal
1. **The common-symbol list:** I propose about 150 codes in 9.3, and you change it before I compare. Proposal: yes.
2. **Which arrows take a symbol:** the axes of advance (25:151401 to 151406), Direction of Attack (140600 to 140605), Counter-Attack (340600) and Advance to Contact (342900). The final list follows Figure 8-1, read in 9.6. Proposal: these.
3. **Deleting an arrow with a symbol attached:** delete both, with a question (undo restores them). Proposal: yes. The other option is to keep the symbol and detach it.
4. **Version:** Phase 9 gives 0.9.0. You decide at the report whether the desktop app is then called 1.0.0, before the mobile phase. Proposal: yes.
