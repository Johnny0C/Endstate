# Phase 3 report: drawing

NATO Operational Sketch Tool · 2026-12-15 · Status: **approved by the owner, 2026-12-15**

Written for: the owner, who will decide whether Phase 4 (symbols) can start.

## 1. Summary

You can now draw. Sketches take lines, arrows, shapes, filled areas, freehand and text, both full-size and directly on the planning sheet. Objects can be selected, moved, resized, styled, duplicated and deleted. Each sketch has its own layers and folders, and a whole sketch can be duplicated. Every action can be undone, and everything is saved in the browser. There are no APP-6 symbols yet; those are Phase 4.

| Stage | What it added | State |
|---|---|---|
| 3.1 | One renderer for full-size, frames and page sketch; wheel zoom and panning | Done |
| 3.2 | Ten drawing tools, plus Select, with one-key shortcuts | Done |
| 3.3 | Select, move, resize, duplicate, delete; several objects at once | Done |
| 3.4 | Colours, line styles, transparency, arrowheads, text formatting | Done |
| 3.5 | Layers and folders, with the limit of 10 layers per sketch | Done |
| 3.6 | Drawing and editing in place on the sheet | Done |
| 3.7 | Duplicating a sketch, performance | Done |

Screenshots are in `docs/phase3/screenshots/`.

## 2. New in stage 3.7

- **Duplicate sketch.** Select a sketch or its frame and choose "Duplicate sketch" in Properties. The copy has its own layers, folders and objects, so changing one never changes the other.
  - It appears as a new frame, 5 mm down and to the right of the original where there is room, and is called "… copy". It is one undo step.
  - A copy of the whole-page sketch becomes a page-sized frame, because a page has only one whole-page sketch. On a planning sheet it is bigger than the sketch area, so it is clipped and marked. On a blank canvas it covers the page until you resize or move it.
  - If a frame fills the sketch area completely, the copy lies exactly on top of it. The sketch list shows both.
  - Tasks and timeline entries (Phase 6) stay linked to the original.
- **Faster dragging.** The performance check found a real problem, now fixed (section 3).
- **Sketch names wrap** in the list instead of being cut off, so a copy can be told from its original.

## 3. Performance

Target: about 60 frames per second (fps) with 2,000 objects. Measured in the real app with real mouse input on an A0 page, 10 layers, in Microsoft Edge on the development computer (`npm run perf`):

| Action, full-size | 2,000 before | 2,000 now | 5,000 now |
|---|---|---|---|
| Zoom | 60 | 60 | 60 |
| Pan, zoomed in | 60 | 60 | 57 |
| Drag 1 object | 16 to 60 | 60 | 46 to 59 |
| Drag about a tenth of the objects | 46 | 60 | 40 |
| Drag all objects | 29 | 56 | 29 |
| Resize about a tenth of the objects | not measured | 59 | 41 |
| Resize all objects | 17 | **22** | **10** |
| Selection rectangle | 56 | 60 | 56 |
| Freehand drawing | 60 | 60 | 60 |

(The "before" figures for dragging a tenth of the objects and for the selection rectangle were measured on the sheet.)

- **Target met at 2,000 objects**, full-size and on the sheet, with one exception: resizing every object at once is visibly slow. It works, but it is not smooth.
- Opening a sketch of 2,000 objects takes about 0.4 s; of 5,000, about 0.8 s. Dropping or undoing a move of all 2,000 takes about 0.2 s.
- A sheet with 20 frames of 100 objects each runs at 60 fps.
- **One visible change:** while you drag objects, they show on top of everything else. When you drop them, they go back to their place in the order.
- These figures are from one computer, with the browser running without a visible window. An older laptop will be slower.

## 4. Test results

Run on 2026-12-15:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **304 of 304 pass** |
| `npm run e2e` (Edge; offline, launcher, install, all flows) | **148 of 148 pass** |
| `npm run package` | `out/nato-sketch-tool-0.3.0.zip`, 2.3 MB (it was 0.9 MB; the new text fonts are in it) |
| Zip extracted to a clean folder, launcher on 8765 | Serves the app, and stops cleanly |
| Walk-through for the screenshots, production build | 0 console errors |

Not tested: browsers other than Edge, touch or pen input, sketches above 5,000 objects, and a real install by you.

## 5. Known gaps

- **Not in this phase, as planned:** symbols (Phase 4), tactical graphics (Phase 5), linking sketches to phases (Phase 6), recovery after a crash and project files (Phase 7), export and printing (Phase 8). Rotating objects, snapping to a grid, and copy and paste between sketches are also not there.
- **Text position** has not been compared with PDF output. That check is in Phase 8.
- **Layers cannot be dragged by touch.** The up and down buttons work.
- **Projects live only in this browser** until Phase 7. Clearing the browser's data deletes them.
- **Block text on the sheet that does not fit** is cut off without a mark. This was already so in Phase 2.

## 6. Try it yourself (about 5 minutes)

1. Make an A3 planning sheet and add a sketch. Press `R` and drag inside the frame: it draws at once.
2. Press `V`, click the rectangle, and change its colour and fill in Properties.
3. Add two layers, draw on each, then hide and lock one.
4. Press Esc until nothing is being edited, select the frame and choose "Duplicate sketch". Change the copy and check that the original stays the same.
5. Undo everything with Ctrl+Z, redo with Ctrl+Y, then reload. The project must still be there.

## 7. Needed from you

- Your approval of this report. Phase 4 (symbol library, builder and validation) starts with a plan for you to approve first.
