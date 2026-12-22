# Phase 9 report: testing and refinement

Endstate · version 1.0.0 · 2026-12-22 · Status: **released as 1.0.0 at the owner's request, 2026-12-22**

Written for: the owner, who asked to close Phase 9 and release it as version 1.0.

## 1. Summary

Phase 9 tested the whole app and fixed what the tests found. Claude compared the common symbols, frames and amplifiers with the standard, and you approved the corrections. Block text that does not fit is now marked, and a unit can be attached to an attack arrow. A trial plan made through the interface found three small faults; all are fixed. The app is live at https://endstate.tdelta.nl and is released as 1.0.0.

| Stage | What it added | State |
|---|---|---|
| 9.1 | Test matrix, undo/redo of every change, damaged files, a template with phases, a 5,000-object project file | Done |
| 9.2 | The whole end-to-end suite in Chrome and Firefox as well as Edge | Done |
| 9.3 | 140 common symbols and 459 frames, echelons and modifiers compared with the standard | Done |
| 9.4 | Your approved corrections: 15 sector modifiers, civilian colour, target signs, 5 missing drawings | Done |
| 9.5 | A mark on block text that does not fit; the assembly area's name below "AA"/"TAA" | Done |
| 9.6 | A unit attached to an attack arrow moves with it (format version 3) | Done |
| 9.7 | Trial plan; new sketches take a free place; names are not carried over; cleanup | Done |
| 9.8 | Speed, zip walk-through, README, this report, version 1.0.0, push | Done |

## 2. What changed for you

- **Attaching a unit to an attack arrow (9.6):**
  - Drop or place a unit in an attack arrow on the same layer and it is attached; Symbol details has "Detach" and "Attach to arrow".
  - The unit goes along when the arrow is moved, resized, made smooth, or one of its points is dragged, in one undo step.
  - Deleting the arrow asks first and deletes its units too; undo brings them back.
  - The arrows are the 11 of the plan: the axes of advance (with Feint), the Directions of Attack, Counter-Attack and Advance to Contact. Figure 8-1 of the standard names no arrows.
- **Text that does not fit (9.5):** a dashed mark on the sheet (not printed) and a line in Properties.
- **Assembly area (9.5):** its name stands below "AA" or "TAA".
- **Symbols (9.3, 9.4):** 15 sector modifiers that showed another sign are corrected. Civilian organizations are no longer pink. The restricted target and no strike signs are drawn, and 5 common symbols that had no drawing now have one.
- **New sketches (9.7)** go to the first free place in the sketch area instead of on top of each other.
- **Names (9.7, your decision):** picking another symbol, line or area in a library clears its name; the other fields stay.
- **About:** your own text (decision 75), with "Known limits" folded.

## 3. Choices made in this phase

- **Format version 3.** `attach` is a new field on a symbol, so the format went from 2 to 3 with a migration that changes nothing. It is tested on the frozen version-1 file. An older app says "made by a newer version".
- **What counts as moving the arrow.** Everything that changes the arrow goes through one function (`replaceObjects`), which also moves its units. A unit that is moved by itself stays attached, at its new place.
- **Copies.** Copying an arrow with its units gives a new pair. Copying the arrow alone does not copy its units, and copying a unit alone gives a free one. Moving an arrow to another layer takes its units along; moving only the unit there detaches it.
- **Free place for a sketch:** left to right, then down, 5 mm apart. When no place is free, it cascades from the top-left as before.

## 4. Changes from the plan

- **Version 1.0.0 instead of 0.9.0**, at your request.
- **The trial plan** was made by a script through the interface: install, an A3 sheet, three phases with their lines, three sketches, two attack arrows with units, a phase line, a boundary and an objective, five tasks, the marking, PDF, PNG, print and the project file, offline. It found three things (sketches stacked, a frame's name marked as selected text, names carried over). Your own real plan follows after the release.
- **Cleanup:** 92 names that were exported but used only in their own file are now private, 4 unused ones and 2 unused interface texts were removed, one unused style rule, and four module notes that still said "not yet" for work done in Phase 8 and 9.5.

## 5. Test results

Run on 2026-12-21 and 2026-12-22:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **907 of 907 pass** (824 at the end of Phase 8) |
| Code list tests | 27 of 27 pass |
| `npm run e2e` (Edge) | **396 of 396 pass** (384 at the end of Phase 8) |
| `npm run e2e:chrome` | **396 of 396 pass** (the update check missed its banner once in 15 s; it passed on a rerun of that half, 197 of 197) |
| `npm run e2e:firefox` | **394 of 394 pass**, 6 skipped by name as in 9.2 |
| `npm run package` | `out/endstate-1.0.0.zip`, 5.8 MB |
| Zip walk-through, offline on 8765 | **10 of 10 pass in Edge and in Chrome**, 0 console errors |

The walk-through steps were:
1. Check that the zip serves version 1.0.0, then go offline.
2. Import the version-1 project file; set the marking; export the sheet as PDF (420 × 297 mm).
3. Print: a new tab opens with the PDF. Export the project file.
4. Import a file with a unit attached to an arrow (format version 3): the link is kept.
5. Make a new project with two sketches: they stand side by side.

**Speed** (`PERF_KIND=mix npm run perf -- 2000`, 2,000 symbols, lines, areas and drawings):

| Action | Full-size | On the sheet |
|---|---|---|
| Pan, marquee, drawing, dragging 228 | 52 to 59 fps | 36 to 54 fps |
| Wheel zoom | 26 fps | 25 fps |
| Drag 1 / drag all | 36 / 35 fps | 30 / 46 fps |
| Resize 228 / resize all | 22 / 6 fps | 22 / 6 fps |
| Export A0: PDF, SVG, PNG, JPG (150 dpi) | 3.5, 0.9, 6.9, 2.9 s | |
| Project file: export, open, import | 0.8, 1.4, 1.5 s | |

These are slower than at the end of Phase 8 (PDF 1.3 s then). The laptop ran on battery with other programs open. To tell the computer from the code, the exports were timed twice at the end-of-Phase-8 code and at the 1.0.0 code, one after the other: the same (PDF 3.1 to 3.2 s both, SVG 0.6 to 0.7 s both). The function that now also moves attached units was timed against the old one: about 9 ms per frame both, for 2,000 objects. So nothing got slower in Phase 9. Measure again on mains power for real numbers.

### Known gaps

- **Many objects at once:** resizing all of 2,000 objects is slow (6 fps today, 11 to 21 fps on a faster day), as noted since Phase 5.
- **Your own real plan** has not been made yet; send what bothers you and it is fixed in a 1.0.x version.
- **Drawings not checked:** most symbols outside the common ones are still "not checked"; the app says so for each.
- **Phones and tablets** (decision 71): the next phase.
- **Safari and Macs** cannot be tested on Windows.
- **Adobe Acrobat:** opening an exported PDF there is still untested.
- **The old database** (`nato-sketch-tool`) is still kept in the browser as a backup. It can be removed in a later version, when you agree.

## 6. Needed from you

1. Make one real plan and send what bothers you.
2. **Before any wider public release:** no trademark, domain or app-store search for "Endstate" has been done yet. endstate.nl, .com and .org are taken, which may mean other users of the name.
3. Still open, nothing waits for them: on the review page (`npm run compare`) judge 25:150200 again, mark Block (25:270501) "same", and judge Boundary (25:110100).
4. Whether the app should be findable in search engines (now: not).
