# Phase 9 test matrix

Endstate · stage 9.1 · 2026-12-19

Written for: the owner, and for whoever adds a test later.

This file maps every item of the master prompt's Phase 9 test list and of its definition of done (§17) to the tests that cover it. Three kinds:

- **Unit:** Vitest, `npm test` (file names under `src/`; the code list tests run in `tools/app6_codelist`).
- **e2e:** the Playwright suite, `npm run e2e` (Edge), `npm run e2e:chrome` and `npm run e2e:firefox` (stage 9.2). Each check runs twice: once under `vite preview` with the hosting headers, once under the zip launcher on port 8765. Names are quoted as the suite prints them (shortened).
- **Owner:** a check by you, by hand. Only where a machine cannot judge.

An empty cell needs a test or a reason. The reason is in the last column.

Two readings, as in the plan: **"timeline"** means the phase lines (decision 60), and **"10 layers per project"** means per sketch (decision 2).

## 1. The Phase 9 test list (master prompt, Phase 9)

| Item | Unit | e2e | Owner, or why not covered |
| --- | --- | --- | --- |
| Symbol accuracy | `symbols/symbols.test.ts`, `engine.test.ts`, `corrections.test.ts`, `pointFields.test.ts`, `graphicReview.test.ts` (a changed drawing fails until judged again); code list: byte-identical regeneration, verdicts applied | "a rifle has the size of the standard"; "a control point shows every field of its template"; "offline, a boundary is drawn from point to point" | You judge the flagged drawings on the review page (`npm run compare`). 594 of 842 point symbols and 206 of 302 lines and areas are "not checked": stages 9.3 and 9.4 add about 150 common symbols and the amplifiers (decision 73) |
| Symbol validation | `symbols/symbols.test.ts` (`validateSymbol`, `fitToEntity`, `changeConfig`), `graphics.test.ts` (`validateGraphic`), `library/builder.test.tsx` | "lines and areas: a missing drawing is a placeholder, and a broken rule is marked"; "a placed symbol is edited in Symbol details"; "export (8.4): the dialog says how many symbols … break a rule" | What is and is not enforced: `docs/phase4/validation-rules.md`, `docs/phase5/graphics-rules.md` |
| Drawing | `canvas/tools.test.ts`, `render.test.ts`, `styling.test.ts`, `arc.test.ts`, `turn.test.ts`, `drawing/ObjectStyle.test.tsx` | "the drawing tools make 10 objects"; "Properties styles the selection"; "text formatting"; "an arrow is drawn with a bend"; "the handle on a stem turns a drawing" | |
| Layers | `layers/layers.test.ts`, `LayersPanel.test.tsx` | "a new layer is the active one"; "the 11th layer is refused"; "deleting a folder asks first"; "layers, folder and colour tag survive a reload" | |
| Multi-selection | `canvas/selection.test.ts` | "Shift-click adds to the selection; Ctrl+D duplicates"; "Ctrl+A selects all … a marquee"; "symbols and drawings are selected, moved, duplicated and deleted together" | |
| Undo/redo | `project/store.test.ts`; **new: `project/undoRedo.test.ts`** (every recipe: undo gives the exact project before, redo the one after; a chain of all recipes undone to the start; a recipe without a row fails) | "undo and redo step through title changes"; "each drawn shape is one undo step"; "a resize drag is one undo step"; and one per editor | |
| Timeline (phase lines) and phases | `planning/planning.test.ts(x)`, `lines.test.ts`, `sheet/lineLayout.test.ts` | "phases: added, named and given a start only"; "phase lines: …" (6 checks); "phases: order, start times and links are kept after an offline reload" | |
| Saving | `storage/projects.test.ts` (debounce, failed save, **new:** a save during a cancelled drag), `db.test.ts` | "offline: title, text, divider and label survive a reload"; "Ctrl+S stores the title being typed"; "Save now leaves the status at saved" | |
| Restoration (recovery) | `storage/journal.test.ts`, `model/salvage.test.ts`; **new: `storage/damagedFile.test.ts`** | "recovery: after a crash before the save, the change is offered back"; "recovery: Open as last saved"; "a damaged stored project is reported"; "a project broken in one phase is shown read-only" | |
| Import/export | `storage/projectFile.test.ts` (v1 fixture, migration), `crypto.test.ts`, `templates.test.ts`; **new: `damagedFile.test.ts`** (1,400 damaged files per version: cut, changed bytes, wrong values) | "export: Project menu gives …endstate"; "import in a fresh browser"; "import with a password"; "import: a file exported under vite opens under the launcher" | |
| Offline | (none: needs a browser) | "offline: the app loads"; most later checks run with the network off; "server stopped: the app still opens from the cache" | |
| PWA install | (none: needs a browser) | "installable (no Chromium installability errors)"; "service worker controls the page" | You: the 2-minute install check from `PHASE2_REPORT.md` on a new version. A headless browser cannot click Install |
| PDF | `export/pdf.test.ts`, `pictureLayout.test.ts`, `marking.test.ts` | "export PDF (8.2): the sheet offline as one vector page of the exact paper size and orientation"; "a custom page of 1500 × 600 mm"; "the whole project" | Open: a PDF opened in Adobe Acrobat (`PHASE8_REPORT.md`) |
| Printing | `export/fit.test.ts` | "print (8.5): the PDF of the sheet opens in a new tab"; "when no tab opens, the PDF is downloaded" | Done by you on 2026-12-19: printed at actual size, measured up to spec. A browser cannot print in a test |
| Performance | (none: timings depend on the computer) | (not in the suite) | `npm run perf` (gestures, export) and **new:** `PERF_ONLY=file` (project file at 5,000 objects), judged by a person; results in section 3 |

## 2. The definition of done (master prompt §17)

| Item | Unit | e2e | Owner, or why not covered |
| --- | --- | --- | --- |
| Create and manage multiple projects | `storage/projects.test.ts` (list, delete, duplicate, rename) | "start screen lists all projects"; "delete asks for confirmation"; "duplicate"; "rename from the project list" | |
| A4 and A3, portrait and landscape | `model/paper.test.ts`, `newProjectForm.test.ts` | "new project …: title, paper, page aspect ratio and sheet blocks match" (A4 and A3 both ways); "export PDF (8.2) … exact paper size and orientation" | |
| Planning layout or blank canvas | `model/template.test.ts`, `sheet/layout.test.ts` | "new project …"; "a blank canvas opens on its page" | |
| Create and edit operational sketches | `sheet/frames.test.ts`, `sheet/ops.test.ts` | "+ New sketch places a 100 × 70 mm frame"; "double-click edits a frame in place"; "Duplicate sketch" | |
| General drawing module | see Drawing above | see Drawing above | |
| Tactical graphics module | `symbols/graphics.test.ts`, `graphicEngine.test.ts`, `canvas/graphicEdit.test.ts`, `graphics/graphics.test.tsx` | "a phase line is placed point by point"; "a selected line shows its points"; "an area is finished with a double-click" | |
| Verified APP-6(E) symbol library | `symbols/search.test.ts`, `library/library.test.tsx`; code list tests | "a search lists the exact name first"; "the search understands an abbreviation"; "a category opens as tiles" | "Verified" is partial: see Symbol accuracy above |
| Modify symbols with permitted attributes | `library/builder.test.tsx`, `symbols/symbols.test.ts` | "a text typed in the builder shows in the preview"; "a placed symbol is edited in Symbol details" | |
| 10 layers (per sketch) with folders | `layers/layers.test.ts`, `model/schema.test.ts` (integrity) | "the 11th layer is refused"; "a layer is dragged into a folder" | |
| Operational phases | see Phases above | see Phases above | |
| Timeline and subordinate tasks | `planning/tasks.test.tsx`, `sheet/taskLayout.test.ts` | "tasks: …" (8 checks) | |
| Save automatically and manually | see Saving above | see Saving above | |
| Import and export | see Import/export above | see Import/export above | |
| Templates saved and reused | `project/projectTemplate.test.ts` (phases and line places included), `storage/templates.test.ts` | "save as template"; "a project from the template"; **new:** "a template with phases: … the moved line in the same place"; "export a template"; "import a template file" | |
| Works offline | see Offline above | see Offline above | |
| Installable as a PWA | see PWA install above | see PWA install above | You, as above |
| PNG, JPG, SVG and PDF | `export/raster.test.ts`, `svgExport.test.tsx`, `pdf.test.ts` | "export SVG (8.1) …"; "export PNG (8.3) …"; "export JPG (8.3) …"; "export PDF (8.2) …" | |
| Print correctly formatted documents | see Printing above | see Printing above | You, done |
| Unexpected closure loses no avoidable data | `storage/journal.test.ts`; **new:** the cancelled-drag save | "recovery: after a crash before the save …"; "update: Reload first stores the change being typed" | |
| Core functionality tested | this file | | |

## 3. Large project (stage 9.1)

Measured with `PERF_ONLY=file PERF_KIND=mix npm run perf -- 5000`: one A0 blank canvas with 5,000 objects, a third each drawings, APP-6 symbols and lines and areas. Headless Edge on this computer, 2026-12-19.

| What | Result |
| --- | --- |
| `.endstate` file | 688 kB (the project JSON inside: 2.8 MB unpacked) |
| Export project file (press Export to download) | 0.5 s |
| Open the project from the list (until all 5,000 are on the page) | 0.9 s |
| Import the file (from choosing it until all 5,000 are on the page) | 1.2 s |
| First open of the full-size sketch (engines loaded too) | 1.8 s |

All well within use: a file of this size can be mailed, and the file limit (256 MB unpacked, `MAX_UNPACKED_BYTES`) is about 90 times larger. The file is kept in `out/perf-project-mix-5000.endstate` (git-ignored).

## 4. Known gaps

- **Browsers (stage 9.2, decision 74):** the whole suite runs in Edge and Chrome, and in Firefox with three checks skipped by name in each half:
  - "installable": Firefox has no PWA install on desktop.
  - "a symbol … dropped elsewhere: nothing happens": Playwright's Firefox sends no `dragend` for a drop outside a drop target (the browser itself must, by the HTML standard).
  - "print: the new tab shows the PDF": Playwright's Firefox turns PDFs into downloads in a kept profile. A script showed once, in a fresh profile, online and offline, that the tab shows the PDF in Firefox's viewer. The rest of the print check (tab opened at the click, exact paper size, marking) runs.
  - The recovery check uses a tab closed with its pagehide save stopped instead of a CDP crash.
  - Safari cannot be tested on Windows; About says so.
- **Touch:** not tested; the mobile phase comes after Phase 9 (decision 71).
- **Symbols not checked:** see Symbol accuracy; stages 9.3 and 9.4.

### Attached symbols (stage 9.6)

- Unit: `src/canvas/attach.test.ts` (the place along straight, bent and smooth arrows; moving, one point, smooth, resizing, reversed points; undo and redo; deleting, copying, layers, a copied sketch; a broken link is refused), the migration tests in `src/storage/projectFile.test.ts` and `projects.test.ts` (the v1 file opens as version 3).
- End to end: dropped from the library on an arrow, detached and attached again, dragged along with the arrow and with its tip, the question on Delete, export and import.

## 5. Found and fixed in stages 9.1, 9.2 and 9.7

- A save that fell during a drag stored the drag's preview; Esc then put the project back on screen, but nothing saved it until the next change. Now a cancelled gesture saves again when a save stored one of its previews (`saveOnChange.ts`, store change kind `restore`).
- The read-only view of a damaged project (`salvage.ts`) crashed when one round of checks named both a part and something inside it. Found by the damaged-file test; now the part already removed is skipped.
- Firefox (9.2): Tab from the symbol search landed on the scrolling results list itself, not on the first tile, so the arrow keys only scrolled. The list and the favourites are out of the Tab order now (`tabIndex={-1}`).
- Tests (9.2): drags that ended outside the page (Firefox delivers no release there), and SVG boxes measured with getBoundingClientRect (Firefox includes the stroke): fixed in the tests, not app faults.
- Trial plan (9.7, made by a script through the interface, offline: A3 sheet, three phases, three sketches, attack arrows with units, five tasks, marking, PDF, PNG, print, file; no console errors):
  - New sketches were stacked on top of each other with room beside them. Now a new one takes the first free place.
  - Dragging a frame could mark its name as selected text. Not any more.
