# Phase 2 report: interface prototype

NATO Operational Sketch Tool · 2026-12-15 · Status: **done, waiting for owner approval**

Written for: the owner, who will decide whether Phase 3 (drawing) can start.

## 1. Summary

Phase 2 is built. The app opens in a browser, works offline after the first visit, and can be installed. You can create a planning sheet or a blank canvas, edit the sheet's text and dividers, add and move sketch frames, open a sketch full-size, and undo and redo. Projects are saved in the browser. There is no drawing yet, and no symbols.

| Deliverable | Where | State |
|---|---|---|
| App shell: top bar, panels, About, update prompt | `src/shell/`, `src/workspace/` | Done |
| Start screen and project list (open, delete) | `src/project/StartScreen.tsx` | Done |
| New-project dialog (A4/A3, orientation, custom mm, sheet or blank) | `src/project/NewProjectDialog.tsx` | Done |
| Planning sheet: blocks, dividers, five-box bottom row | `src/sheet/` | Done |
| Sketch frames (add, move, resize, clipped flag), whole-page sketch | `src/sheet/frames.ts`, `ops.ts` | Done |
| Full-size sketch with breadcrumb | `src/canvas/SketchPage.tsx` | Done (empty; drawing is Phase 3) |
| Undo / redo (Immer, one step per finished action) | `src/project/store.ts` | Done |
| Saving to IndexedDB, validated with Zod on load | `src/storage/`, `src/model/` | Done (no journal; Phase 7) |
| Offline PWA and zip launcher on port 8765 | `vite.config.ts`, `launcher/`, `scripts/package.ps1` | Done and tested |
| Panels for later phases, each saying which phase builds it | `src/workspace/Panels.tsx` | Done, no dead buttons |

## 2. What works

Checked by automated tests (section 4) and by a walk-through in the real app (screenshots in `docs/phase2/screenshots/`):

- **Start and new project.** A4 and A3 in portrait and landscape, and custom sizes in mm. Sizes outside 10 to 5080 mm are refused with a message. The page keeps the chosen aspect ratio.
- **Planning sheet.** Opdracht, Rol / Effect / Endstate, Tijdlijn, the sketch area, Opgedragen deeltaken, and the five-box bottom row (decision 20). Dividers can be dragged or moved with arrow keys. Blocks keep their minimum size.
- **Frames.** "+ New sketch" places a 100 × 70 mm frame. Frames can be dragged, resized with eight handles, and moved with arrow keys. Typed positions in Properties are accepted. A frame that no longer fits its area is clipped and marked "clipped" (editor only).
- **Whole-page sketch** (variant A, decision 4): it lies under the blocks, which are semi-transparent over it.
- **Navigation.** Double-clicking a frame opens its sketch at the frame's size. A breadcrumb returns to the sheet. Undo and redo survive that navigation.
- **Blank canvas.** One page-sized sketch, no blocks.
- **Saving.** Changes are saved to the browser after a short pause. A reload brings back the same project.
- **About.** Shows the NATO acknowledgement (decision 9), the printing limitation (decision 8) and the unencrypted-storage note (decision 15).
- **Offline.** After the first visit the app loads with the network off, and a hash deep link loads at its route. A new version is offered through the update banner, and the old version keeps running until "Reload".
- **Zip.** `out/nato-sketch-tool-0.2.0.zip` (about 0.86 MB). Extracted to a clean folder, `start.ps1` serves the app on http://localhost:8765 (HTTP 200), and the server stops cleanly.

## 3. Known gaps and defects

- **Label cut off.** On the planning sheet, the vertical label "Opgedragen deeltaken" is cut to "Opgedragen dee…" in its 6 mm strip (seen in `03-planning-sheet.png`). Not fixed in this stage. Proposed fix in Phase 3 or as a small fix before it: a shorter label, or a smaller font for that strip. Your call.
- **Overflowing text is not flagged.** Text that does not fit its block is clipped on screen, but not marked. Sheet text is not yet measured against the PDF (Phase 8 check; plan risk 1).
- **Frames and the page sketch are empty.** Drawing is Phase 3.
- **Later panels are placeholders with text only.** Symbol library (Phase 4), Phases, Tasks and Timeline (Phase 6). They have no working function yet.
- **No autosave journal or recovery, no `.nsk` file, no backup reminder.** Phase 7.
- **Browser data may be discarded.** Projects are stored in the browser only. Until the first release the schema may change, and development data may be dropped (data model §10.3). Browser storage is also unencrypted (decision 15).
- **Printing is not exact.** Browser printing cannot guarantee paper size (decision 8). Only PDF export (Phase 8) is exact.

## 4. Test results

Run on 2026-12-15 on the committed code, plus one rerun (see note):

| Check | Result |
|---|---|
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm test` (Vitest, unit and component) | **204 of 204 pass** in 14 files |
| `npm run e2e` (Playwright, Edge; offline, launcher, install, flows) | **70 of 70 checks pass** |
| `npm run build` and `npm run package` | Pass |
| Zip extracted to a clean folder, launcher on 8765 | HTTP 200 from the served app |
| Walk-through of six screens in the production build (served by `vite preview`) | 0 console errors |

Note: the first run of `npm test` hit the known Vitest "reading 'config'" failure in every suite. Run again from PowerShell it passed all 204 tests. The cause is still unknown (CLAUDE.md §2).

Not tested: other browsers than Edge; very large sheets (for example 5080 mm) on screen; performance with many frames; any real install by the owner (section 6).

## 5. Decisions made during Phase 2

- **The sheet is HTML, not SVG.** The Phase 2 plan chose SVG for the sheet. It was built as HTML positioned in mm (`--mm` = CSS px per mm), which is simpler for text editing and dividers. Sketches are SVG (from Phase 3). The Phase 8 export still starts from the mm layout, so this should not block it. Please confirm.
- **Project-template frames link sketches by position** (decision 19), as approved.
- **Bottom row of five boxes** (decision 20), as approved.
- **Stage notes** in `CLAUDE.md` §2 stand (for example, typed Properties values are not clamped; drag clamps to the sketch area).

## 6. Manual install check (for the owner, about 2 minutes)

1. Open the hosted URL, or unzip `nato-sketch-tool-0.2.0.zip` and double-click `start.cmd`. It serves http://localhost:8765.
2. In Edge, click the install icon in the address bar and confirm the app opens in its own window.
3. Create an A4 landscape planning sheet, type something in Opdracht, add a frame, double-click it, go back, and reload. The project must still be there.
4. Turn the network off, close the installed app, and open it again. The project must still be listed and open.

Please tell me what you see. If step 4 fails, that is the most important result.

## 7. Before Phase 3

- Your approval of this report.
- A decision on the cut-off label in section 3.
- Confirmation of the HTML-sheet choice in section 5.

Phase 3 (drawing) has not started.
