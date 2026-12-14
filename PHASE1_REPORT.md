# Phase 1 report: requirements and architecture

NATO Operational Sketch Tool · 2026-12-14 · Status: **owner answers received 2026-12-14**

## 1. Summary

Phase 1 is done. No app code was written. This phase produced the plans and the symbol data that building (Phase 2 onward) will use:

| Deliverable | Where | State |
|---|---|---|
| Data model | `docs/phase1/data-model.md` | Done. 9 choices need your confirmation (section 4). |
| Planning-sheet template, as data | `docs/phase1/sheet-template.md` and `sheet-template.default.json` | Done. Follows your sketch, and can be edited without changing the program. |
| Wireframes | `docs/phase1/wireframes/index.html` (double-click to open; works offline) | Done. Please react, especially to screen 3. |
| APP-6(E) Ver 1 code list with official names | `data/app6e-v1/codelist.json` | Done and tested. |
| Coverage list and placeholder list | `docs/phase1/coverage.md`, `docs/phase1/placeholders.md` | Done. |

## 2. What was found and fixed

**Symbol names from the standard had errors, and they are fixed now.** While building the code list I found that about 30 of the 1,678 names read from the standard were cut short or had picked up words from the next row. For example, code 25-260100 read "Coordination Line" where the standard says "Fire Support Coordination Line (FSCL)", and three different codes all read just "Engagement Zone". The cause was in our table reader: it mistook a thin box the PDF draws around each line of text for a table row border. I fixed the reader and checked each corrected name against the page. All 1,678 codes are unchanged; 35 names changed, and each now matches the name the mil-sym-ts library uses. Automated tests now guard against these errors.

## 3. Symbol coverage

Of the 1,250 symbol codes in scope, 105 are marked in the standard "for training or hierarchical purposes only". Of the other **1,145 usable codes**:

| | Codes |
|---|---|
| Drawn by milsymbol (single symbols) | 814 |
| Drawn by mil-sym-ts (lines and areas) | 297 |
| **Placeholder** (grey box, "Symbol not available") | **34** |

Why the 34 are placeholders (full list in `docs/phase1/placeholders.md`):
- **14:** milsymbol cannot draw them, for example "Base Defence Zone" and "Protection of Cultural Property".
- **13:** the library uses the code for a different symbol, or may do so. Examples: 25-141200 is "Probable Line of Deployment" in Ver 1 but "Named Area of Interest Line" in the library, and 20-121301 is "Air Terminal" in Ver 1 but "Airport/Air Base" in the library.
- **5:** the libraries don't know the code at all, for example "Jamming" and "Illegal Drug Lab".
- **2:** no library says whether the symbol is a point, line or area.

**How the 85 name differences were judged.** The library names 85 codes differently from Ver 1. I judged each one on the names alone and recorded the result in `data/app6e-v1/name-review.json`:
- **66 are only wording**, so the library may draw them. Examples: spelling, "PSYOPS" renamed "MISO", "Electromagnetic" versus "Electronic Warfare", the library adding the word "Sea".
- **7 are a different symbol.**
- **12 are unsure.**

Different and unsure codes stay placeholders. Please spot-check a few "wording" verdicts. The drawings themselves are compared with the standard in Phase 4, as planned.

**Not verified yet:**
- Whether each drawing matches the standard (Phase 4).
- The point/line/area type and the number of control points for each control measure. These come from mil-sym-ts and are marked unverified.
- The allowed values of the single-digit symbol code fields (identity, status and so on). These are added in Phase 4 from Chapter 1.

## 4. Questions for you

My recommendation comes first in each.

1. **One sketch for the whole page** (wireframe screen 3):
   - **A.** The sketch sits **under** the blocks, like a map, with the text blocks on top.
   - **B.** The sketch is shown **instead of** the blocks.

   Both can be offered, but choosing one keeps it simpler. **Which do you want: A, B or both?**
2. **Drawing before any layer exists.** New sketches start with no layers (your rule). I propose that anything drawn then goes to a "base" level that is not a layer, can't be deleted and doesn't count toward the 10. The alternative is that the first drawing asks you to create a layer. **OK?**
3. **Sketches and phases.** A sketch can belong to several phases, for example an end-state sketch shared by two phases. **OK?**
4. **Frame scale.** A frame on the sheet shows its sketch at real size (1:1), so what you draw prints at that size, and resizing the frame resizes the sketch's page. The alternative is a zoomable window onto a bigger sketch. **OK with 1:1?**
5. **Smaller choices** (data model section 12): one paper size per project; a sketch appears in at most one frame; duplicating a phase does not copy its sketches and tasks; text blocks are plain text; undo history is not kept after closing a project. **OK?**
6. **Planning-sheet layout.** I read your sketch as: Opdracht and Rol/Effect/Endstate on top, then Tijdlijn, then a large Operatieschets area, with Opgedragen deeltaken at the bottom below the line. **Correct?**
7. **Wireframes.** Anything you want placed differently (panels left/right, timeline at the bottom, symbol library on the left)?

## 5. Owner answers (2026-12-14)

- **Whole-page sketch:** variant A, the sketch lies under the blocks.
- **Name review and placeholders:** accepted as they are.
- **Other proposals (questions 2 to 6):** accepted.
- **UI style:** dark mode, with a clean, modern and tactical look. The paper sheet and exports stay white, as printed. Recorded as CLAUDE.md decision 16.

## 6. Next step

After your answers, I record them in CLAUDE.md and the data model. Then **Phase 2** (the first building phase): the app shell, the new-project dialog with paper sizes, and the main panels, all working offline as an installable app.
