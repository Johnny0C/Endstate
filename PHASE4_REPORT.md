# Phase 4 report: APP-6(E) symbols

Endstate · version 0.4.0 · 2026-12-16 · Status: **waiting for the owner's approval**

Written for: the owner, who will decide whether Phase 5 (tactical graphics) can start.

## 1. Summary

You can now find, fill in, place and edit single APP-6(E) symbols for the land domain, full-size and on the planning sheet, all offline. The app offers only what the standard's tables allow for each symbol, and your own symbols can be saved as favourites.

**The app does not claim full APP-6(E) compliance.** Most drawings have not been checked one by one against the standard (section 3), and some rules cannot be enforced (section 4). The app says for each symbol whether its drawing was checked.

| Stage | What it added | State |
|---|---|---|
| 4.1 | Code list with every code field and text field of the standard; the rules | Done |
| 4.2 | Symbols drawn on sketches; the review page; drawings corrected to the standard | Done |
| 4.3 | Placing and editing on the canvas; the text fields of control points | Done |
| 4.4 | Library: categories, search (also on NATO abbreviations), information card | Done |
| 4.5 | Builder, Symbol details, card over a placed symbol | Done |
| 4.6 | Two rule changes (decisions 42 and 43), favourites | Done |
| 4.7 | Six icons redrawn, faster dragging, this report | Done; the six icons wait for you (section 7) |

Screenshots are in `docs/phase4/screenshots/`.

## 2. New in stage 4.7

- **Six icons redrawn after the standard (decision 37):** killed victim and group of victims (11:110500, 11:110600), signaller, reconnaissance and infantry individuals (27:110213 to 27:110215), and killing (40:110108). The library draws their lines up to the frame. The standard keeps them in the middle band; where it does want lines up to the frame, as for infantry units, it prints that frame in grey.
  - The new drawings wait for your approval. Until then the app keeps showing the library's drawings, not the "Symbol not available" box.
- **Faster dragging and resizing.** The check found a real problem in dragging, now fixed (section 5).

## 3. How many drawings are checked

Of the 841 single symbols that can be placed:

| Symbol set | Symbols | Checked: library's drawing | Checked: our own drawing | Not checked yet | Not available |
|---|---|---|---|---|---|
| 10 Land unit | 184 | 27 | 6 | 144 | 7 |
| 11 Civilian unit | 11 | 2 | 0 | 9 | 0 |
| 15 Equipment | 175 | 55 | 4 | 114 | 2 |
| 20 Installations | 77 | 8 | 1 | 65 | 3 |
| 25 Control points | 275 | 64 | 27 | 171 | 13 |
| 27 Dismounted individual | 43 | 4 | 2 | 35 | 2 |
| 40 Stability and civil support | 76 | 14 | 1 | 59 | 2 |
| **Total** | **841** | **174** | **41** | **597** | **29** |

- You judged every drawing that the automatic comparison flagged, plus a sample (decision 28). The 597 others scored close to the standard's picture, except 15 for which no picture was found, so they have no score. The score only sorts; it is not a check.
- **Common symbols are among the unchecked ones**, for example Infantry (10:121100).
- "Not available" means a grey dashed box with the code and name, never a wrong symbol. Five more codes, all lines or of unknown type, are also without a drawing: 34 in total (`docs/phase1/placeholders.md`).
- Only the icons were compared. **Frames, echelons, modifiers and other additions were not compared with the standard's pictures.**

## 4. Which rules are enforced

The full list, with the page in the standard for each rule, is `docs/phase4/validation-rules.md`. In short:

**Enforced**
- Only codes that exist in the standard can be used, and headings cannot be placed.
- Identity, status, echelon, mobility, headquarters, task force and dummy: only for the symbol sets they belong to, and only in allowed combinations.
- Modifiers: only from the symbol's own table or the common one, including 65 that the standard limits to certain symbols.
- Text fields: only where the standard has them, with their length and format. Control points have the fields of their own template.
- Rotation: only the four point symbols that the standard lets rotate.
- A stored symbol that breaks a rule is kept and marked, never silently changed.

**Not enforced**
- Whether a code is a point, line or area comes from the drawing libraries, not from the standard.
- Fourteen control points have no known text fields, because their template is missing or was not found.
- Dates are not checked against the month, and locations (Y) only on length.
- Common modifiers are accepted for every symbol set, as the standard names no limit.
- Rules that exist only in running text, such as where additions go around the frame.

**Stored but not drawn:** context values 3 to 8, and a few fields that the library has no place for. The builder says so when you use one.

## 5. Performance

Target: about 60 frames per second (fps) with 2,000 symbols. Measured in Microsoft Edge on the development computer (`PERF_SYMBOLS=1 npm run perf`), full-size:

| Action | 2,000 before | 2,000 now | 500 now |
|---|---|---|---|
| Zoom, pan | 59 to 60 | 59 to 60 | 60 |
| Drag 1 symbol | 38 to 59 | 59 to 60 | 60 |
| Drag about a tenth | 37 | 59 | 60 |
| Drag all | 37 | 52 | 58 |
| Resize about a tenth | 41 | 40 | 60 |
| Resize all | 19 | **21** | 59 |
| Selection rectangle | 60 | 60 | 60 |

- **The cause of slow dragging:** in every frame the browser worked out the style of every part of every symbol again. Now only the dragged layer moves.
- **Target met at 2,000 symbols full-size, except for resizing many symbols at once.** That works, but is not smooth. On the sheet, several actions with 2,000 symbols run at 44 to 57 fps.
- With 500 symbols everything is smooth.
- Drawings without symbols did not get slower.
- These figures are from one computer, with the browser running without a visible window. They vary between runs, and an older laptop will be slower.

## 6. Test results

Run on 2026-12-16:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **484 of 484 pass** |
| Code list tests (`tools/app6_codelist`) | **20 of 20 pass** |
| `npm run e2e` (Edge; offline, launcher, install, all flows) | **210 of 210 pass** |
| `npm run package` | `out/endstate-0.4.0.zip`, 2.7 MB |
| Zip extracted to a clean folder, opened once on port 8765, then launcher stopped and network off: find, fill in, place, edit, save as favourite, reload | Pass, 0 console errors |

Not tested: browsers other than Edge, touch or pen input, and a real install by you.

### Known differences and gaps

- **Size:** an icon that differs less than 15% in size from the standard is left as it is; 164 others were corrected.
- **Proportions:** 106 icons are taller or wider than the standard's at the same size, though their shape is right. Some are visibly smaller, for example 15:180000 and 40:130401 (about three quarters of the standard's size), because making them larger would let them stick out. They are in the review page's list "Other proportions".
- **25:212902 "Q":** the standard prints a Y. Left as Q, as you asked.
- **25:131500:** you marked this one "unsure". It is drawn, and shown as not checked.
- **Text position** has not been compared with PDF output. That check is in Phase 8.
- **Drag and drop from the library does not work by touch.** "Place on sketch" does.
- **Not in this phase, as planned:** lines and areas (Phase 5), project files (Phase 7), export (Phase 8).
- **Projects and favourites live only in this browser** until Phase 7.

## 7. Needed from you

1. **Approve the six new drawings** (a few minutes): run `npm run compare`, open http://127.0.0.1:8770 and choose "New drawings". Six have no verdict yet. "Same" puts one in the app, after `npm run codelist`, which I can run for you.
2. **Look at the text fields of the control points** (120 points): the list "Text fields" on the same page. This was already open from stage 4.3b, and nothing waits for it.
3. **Optional:** judge more of the 597 unchecked drawings on that page, starting with the symbols you use most.
4. **Your approval of this report.** Phase 5 then starts with a plan for you to approve.
