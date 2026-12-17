# Phase 5 report: lines and areas (tactical graphics)

Endstate · version 0.5.0 · 2026-12-17 · Status: **approved by the owner, 2026-12-17**

Written for: the owner, who decided on 2026-12-17 that Phase 6 (timeline, phases and tasks) can be planned.

## 1. Summary

You can now find, fill in, draw and edit the lines and areas of APP-6(E), full-size and on the planning sheet, all offline: boundaries, phase lines, assembly areas, attack arrows, obstacles, mission tasks, and the airspace and maritime ones. All 302 in the standard's control measures are in the app. 301 have a drawing; one, Block (25:270501), shows the grey "Symbol not available" box until you mark it "same" (section 7).

**The app does not claim full APP-6(E) compliance.** I compared all 302 with the standard's pictures. You have confirmed 95 of them; 206 still say "not yet checked" in the app.

| Stage | What it added | State |
|---|---|---|
| 5.1 | The points, texts and rules of all 302, read from the standard | Done |
| 5.2 | Drawing them on sketches | Done |
| 5.3 | Placing them point by point, and editing their points | Done |
| Extra | Bend for lines and arrows (decision 50); names and TAA (53) | Done |
| 5.4 | Panel with search and card, all fields, "Smooth", favourites | Done |
| Extra | Rotating drawings (decision 52) | Done |
| 5.5, 5.6 | Comparison with the standard, corrections, our own drawings | Done |
| 5.7 | Speed, the About screen, this report | Done |

Screenshots are in `docs/phase5/screenshots/`.

## 2. New in stage 5.7

- **About** now counts the lines and areas separately from the single symbols, and says what is checked for them and what is not.
- **Faster resizing:** finding the middle of an area, and measuring distances, took much of the time. The drawings themselves did not change; a test compares every drawing you judged with the one the app makes now.
- **More drawings are remembered.** With 2,000 lines and areas, letting go after moving one took 0.35 seconds; it now takes about 0.06 to 0.1.

## 3. How many drawings are checked

| Group in the standard | Number | Confirmed by you | Compared by me only | Grey box |
|---|---|---|---|---|
| 11, 12 Command and control | 13 | 4 | 9 | 0 |
| 14, 15 Manoeuvre | 56 | 31 | 25 | 0 |
| 17, 19 Airspace | 21 | 0 | 21 | 0 |
| 20 to 22 Maritime | 18 | 0 | 18 | 0 |
| 23 Deception | 2 | 0 | 2 | 0 |
| 24, 26 Fires | 69 | 1 | 68 | 0 |
| 27 to 29 Protection (obstacles) | 56 | 19 | 36 | 1 |
| 30, 37 Intelligence | 2 | 0 | 2 | 0 |
| 31, 33 Sustainment | 21 | 10 | 11 | 0 |
| 34 Mission tasks | 44 | 30 | 14 | 0 |
| **Total** | **302** | **95** | **206** | **1** |

- "Compared by me" means: I laid our drawing beside the standard's template and example and wrote down the differences. I can miss things, so the app does not call these checked.
- 19 drawings were wrong or missing in the library and were corrected or drawn by us. You approved these.
- **Boundary (25:110100) is among the unchecked ones.** You judged an earlier version "different"; it was redrawn with level names (decision 56), and the new version has not been judged.

## 4. Which rules are enforced

The full list, with pages, is `docs/phase5/graphics-rules.md`. In short:

**Enforced**
- Each line or area takes the number of points that the standard gives for it, in its order.
- Only the text fields, echelon and modifiers of its own template. A mobility corridor must have an echelon.
- Present or planned only. Colours follow the standard; they cannot be changed by hand.

**Not enforced**
- Whether the result makes tactical sense: crossing boundaries, or an opening that should face the enemy.
- Missing texts, except that one echelon.

**Where the standard contradicts itself**
- Boundary is marked as a heading in Table A-32 (p. 742), but Chapter 8 (pp. 396 to 399) gives it a template and draw rules. It can be placed (decision 45).
- Ten more cases, with our choice for each, are in the rules document.

**Our own choices, not from the standard**
- **"TAA" in an assembly area** (decision 53): APP-6(E) Version 1 has no symbol for a tactical assembly area. The stored code stays that of an assembly area.
- The exact curve of "Smooth", and the angle of 60 degrees from which boundary names stand level.
- There is no map scale, so a radius or width is drawn, not typed.

## 5. Speed

Target: about 60 frames per second (fps) with 500 lines and areas, and with a mix of 2,000 objects (a third drawings, a third symbols, a third lines and areas). Measured full-size in Microsoft Edge on the development computer:

| Action | 500 lines and areas | Mix of 2,000 | 2,000 lines and areas (extra) |
|---|---|---|---|
| Zoom | 60 | 59 | **27** |
| Pan | 60 | 59 | 55 |
| Drag one | 60 | 58 | 38 |
| Drag about a tenth | 60 | 59 | 58 |
| Drag all | 56 | **38** | 46 |
| Resize about a tenth | 60 | **35** | 24 |
| Resize all | **20** (was 15) | **11** | 6 |
| Selection rectangle | 60 | 57 | 58 |

- **The target is met for everyday work, but not for changing very many objects at once.** Dragging or resizing hundreds of them works, but is not smooth.
- The last column is far more than a real sketch holds, and was not part of the target. Zooming and dragging one are visibly slower there.
- On the sheet the figures for 500 and for the mix are similar; a few are 5 to 10 fps lower.
- The figures are from one computer, with a browser without a visible window. An older laptop will be slower.
- One run showed a freeze of 62 seconds. Windows' log shows that the computer went into standby at that moment. It did not come back in three repeats, and 600,000 test drawings at odd sizes took at most 0.05 seconds each.

To repeat: `npm run perf -- 500` with `PERF_KIND` set to `graphics`, or `npm run perf -- 2000` with `mix`.

## 6. Test results

Run on 2026-12-17:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **603 of 603 pass** |
| Code list tests (`tools/app6_codelist`) | **25 of 25 pass** |
| `npm run e2e` (Edge; offline, launcher, install, all flows) | **254 of 254 pass** |
| `npm run package` | `out/endstate-0.5.0.zip`, 4.1 MB (was 2.7; the library for lines and areas is large) |
| Zip extracted to a clean folder, opened once on port 8765, then launcher stopped and network off: draw a boundary with its echelon, a planned phase line, an assembly area, an attack arrow and an obstacle; move a point, change a name, reload | Pass, 0 console errors |

Not tested: browsers other than Edge, touch or pen input, and a real install by you.

### Known differences and gaps

- **Tight bends:** where a smooth arrow bends more sharply than half its width, its inner line gets a corner.
- **Small differences left as they are** are listed per code in `data/app6e-v1/graphic-review.json`, for example closer teeth on an obstacle line.
- **Air corridors** cannot get or lose points after placing, as you decided.
- **The modifier "Dismounted" (51)** has no drawing, so a line or area with it shows the grey box.
- **A symbol put on an attack arrow does not move with it.** You placed this in the cleanup phase.
- **The name of an assembly area** stands beside "AA", not below it. You shelved this.
- **Projects and favourites live only in this browser** until Phase 7.

## 7. Needed from you

1. ~~Your approval of this report.~~ Given on 2026-12-17. Phase 6 then starts with a plan for you to approve. In that plan I will not touch encryption or classification markings; those come up in Phases 7 and 8 (decision 40).
2. **Block (25:270501):** you told me it is correct, but it is still marked "different" on the review page. Run `npm run compare`, open http://127.0.0.1:8770 and mark it "same".
3. **Boundary (25:110100):** judge the new version on that page, because it is one of the most used.
4. **Optional:** the 21 other common ones of stage 5.6, in the same list. One, 25:270300, you marked "unsure".

After 2 to 4, `npm run codelist` applies your verdicts. Nothing waits for them.
