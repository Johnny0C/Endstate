# Phase 6 report: phases, tasks and phase lines

Endstate · version 0.6.0 · 2026-12-18 · Status: **approved by the owner, 2026-12-18**

Written for: the owner, who decides whether Phase 7 (project files, autosave, import and export) can be planned.

## 1. Summary

You can now plan the phases and tasks of an operation on the planning sheet, all offline. Each phase has a column in the Tijdlijn with its name and start, and a dotted line down through the sketch area that marks where it ends. Tasks are printed as a table in Opgedragen deeltaken. Everything fills itself from one set of data, so nothing is typed twice.

During the phase you changed course (decision 60, 2026-12-18): the timeline editor of stage 6.3 was built, then taken out again in favour of phase lines on the sheet. Milestones, events and a zoomable planning timeline become a separate feature after the current plan.

| Stage | What it added | State |
|---|---|---|
| 6.1 | Typed dates and times, the Phases panel, phases linked to sketches | Done |
| 6.2 | Tasks, and their table in Opgedragen deeltaken | Done |
| 6.3 | Timeline editor | Built, then taken out (decision 60; the code is in commit `43bf37c`) |
| R1 | Only a start for phases and tasks; no colour; no bottom panel | Done |
| R2 | Phase lines and the Tijdlijn columns | Done |
| Extra | A start may be only a time, without a date (decision 61) | Done |
| R3 | About, READMEs, screenshots, this report, version 0.6.0 | Done |

Screenshots are in `docs/phase6/screenshots/`.

## 2. What you can do

- **Phases:** add, rename, describe, give a start, reorder (drag, buttons or Alt+arrows), duplicate and delete. There is no maximum. A sketch can belong to several phases, and the link can be set from the phase or from the sketch.
- **Phase lines:** each phase gets a dotted dark-blue line from the top of the Tijdlijn down through the sketch area, stopping at Opgedragen deeltaken. The line marks the **end** of its phase; the first phase starts at the left edge. Move a line by dragging it, with the arrow keys (1 mm, Shift 10 mm), or by typing "End line (mm from the left)" in Properties. Lines stay 2 mm apart and never pass each other. Clicking a line or a column selects its phase.
- **Tijdlijn columns:** the phase's name in bold and its start, for example `Aanval  17-12-2026 1200`. In a narrow column the start moves to a second line, then the text gets smaller down to 7 pt, and after that it is cut off and marked in the editor.
- **Tasks:** name, description (not printed), unit or person, start, one phase and one sketch. Add, edit, reorder and delete them. The table prints number, task, who, time and phase; its headings are sheet labels and can be renamed.
- **Starts:** a date and a time (`17-12-2026` and `1700`), or only a time (`1800`). A date without a time is 0000. Times are Dutch time, also around the clock changes.
- A task that starts before its phase, or at or after the start of the next phase, is allowed and gets a note in its details.
- Every change is one undo step.

## 3. Choices made in this phase

- **Positions belong to the places, not to the phases.** Moving a phase in the list moves its name to another column; the lines stay where they are. Deleting a phase removes its line. A copy of a phase gets a new line halfway to the next one.
- **A new phase's line** goes halfway between the last line and the right edge, or in the middle for the first one (plan choice 4). Three phases added one after the other therefore stand at 50, 75 and 87.5 percent until you move them.
- **Stored as a share of the Tijdlijn's width**, so a line follows when you resize the blocks. Projects from before stage R2 have no positions stored; their phases are spread evenly until a phase is added, moved or deleted.
- **A start of only a time** (decision 61) is stored on its own, never together with a full start. It cannot be compared with dated starts, so the "starts outside its phase" note ignores it.
- **One dark blue** (`#1a3a8a`) for every line and column text; no phase colour.
- **Blank canvas:** it has no Tijdlijn block, so no lines. The Phases and Tasks panels work there; Properties says the sheet has no timeline.

## 4. Changes to scope

- **Master prompt 9.6 (timeline):** the planning timeline with milestones, events and zoom moved to a later feature (decision 60). About says so.
- Decisions 57 to 59 were amended by decision 60; the plan's choices 2 to 6 and 10 lapsed (`docs/phase6/plan-rework.md`).
- Ends, phase colours and milestones and events that were stored before decision 60 stay in the file format, but are not shown or used. No project needs converting.

## 5. Test results

Run on 2026-12-18:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **668 of 668 pass** (was 648 at the start of R2) |
| `npm run e2e` (Edge; offline, launcher, install, all flows) | **298 of 298 pass** (was 284) |
| `npm run package` | `out/endstate-0.6.0.zip`, 4.1 MB, the same as 0.5.0 |
| Zip extracted to a clean folder, opened once on port 8765, then launcher stopped and network off: three phases (one with only a time), two sketches, two tasks linked to phases and a sketch; drag a line; rename a task; delete a phase; undo; reload | Pass, 0 console errors |

New end-to-end checks, on both the dev build and the zip launcher: lines appear for each phase in list order and reach Opgedragen deeltaken; a press selects and a drag moves, one undo step; arrow keys and Shift+arrows; a drag stops before the next line; a typed position; reorder, delete and undo; an offline reload; a start of only a time in the list and on the sheet.

One full e2e run failed one check: the start screen listed the projects in another order than expected. That run had other test programs running on the computer at the same time, and the new check for a start of only a time changes a project just before the next one is opened. I added a short wait there, so the change is saved first; the full run after that passed all 298 checks. The cause is not proven.

Not tested: browsers other than Edge, touch or pen input, and a real install by you. No speed test was run for this phase: the plan's speed check was for the timeline editor, which was taken out. Phases and tasks add only a few elements to the sheet.

### Known gaps

- **Exports (Phase 8)** must leave out the editor marks: the selected line, the dashed mark on a column that does not fit, and the "tasks do not fit" mark.
- **Where a line stands does not follow from the times.** A phase from 0600 to 0800 and one from 0800 to 2000 get the columns you give them.
- **Projects and favourites live only in this browser** until Phase 7.

## 6. Needed from you

1. ~~Your approval of this report.~~ Given on 2026-12-18. Phase 7 then starts with a plan for you to approve. In it I will raise encryption of project files and a classification marking (decision 40), because encryption must be settled before the first `.endstate` files exist.
2. Still open from Phase 5, nothing waits for them: on the review page (`npm run compare`), mark Block (25:270501) "same" and judge the new Boundary (25:110100).
