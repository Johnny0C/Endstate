# Phase 6 rework plan: phase lines on the sheet instead of a timeline editor

Endstate · 2026-12-18 · Status: **approved by the owner, 2026-12-18** (answers below, decision 60)

## Why
The owner's sketch of 2026-12-18 (Tijdlijn strip with "Fase 1 START TIME" and "Fase 2", and a dotted line per phase down through the sketch) replaces the timeline editor of stage 6.3. The planning view (Gantt-like rows, milestones, events, zoom) becomes a separate feature after the project is finished. This replaces stages 6.3 to 6.5 of `plan.md`. Stages 6.1 (phases) and 6.2 (tasks and their table) stay as they are.

## What you will be able to do
- **Add a phase** and a dotted vertical line appears on the sheet. It runs from the top of the Tijdlijn down through the sketch area, and stops at Opgedragen deeltaken.
- **Each phase has a column** in the Tijdlijn strip. The phase's name and its start time stand at the left of the column: `Fase 1  17-12-2026 0600`.
- **Move a line** by dragging it with the Select tool, with the arrow keys, or by typing its position in Properties. Each move is one undo step.
- **Only a start time**, for phases and for tasks. A phase lasts until the next phase starts.

## Key design choices
1. **A line marks the end of its phase** (owner). The first phase starts at the left edge, and its line marks where the next phase begins (two phases, two lines). The last line closes the last phase.
2. **Order:** columns follow the order of the Phases list, from left to right. Lines cannot pass each other: a drag stops a little before its neighbour. Moving a phase in the list moves its name to that column, and the lines stay where they are.
3. **Stored as a position along the Tijdlijn's width** (0 to 1). The line then follows when the block's width changes, for example if the template is refined later.
4. **New phase:** its line goes halfway between the last line and the right edge, or at the middle of the page for the first one.
5. **Text that does not fit** in a narrow column wraps once, then is cut off and marked in the editor, as with labels (decision 22). It never gets smaller than 7 pt.
6. **Printed as drawn.** The lines and the strip are part of the sheet, so the PDF export (Phase 8) prints them. The lines are drawn over the sketch frames, and stop at Opgedragen deeltaken (owner).
9. **One colour** (owner): every line and phase label uses one default dark blue. The phase colour option is removed; colours already stored stay in the file but are not used.
10. **Tasks have only a start too** (owner). The Tijd column of the task table shows that start. Ends that are already stored stay in the file but are not shown or used.
7. **Blank canvas:** it has no Tijdlijn block, so no lines. The Phases panel still works there.
8. **Deleting a phase** removes its line. Its sketches and tasks stay, and only the links go, as now.

## What is taken out
- The timeline editor in the bottom panel (stage 6.3) and the bottom panel itself, which has nothing left to show. The sheet gets that space back.
- Adding and editing milestones and events. Their place in the stored format stays, so no project breaks. The 6.3 code stays in git (commit `43bf37c`) for the later planning feature.
- The end of a phase and of a task, and the phase colour, disappear from the app. What is already stored is kept in the file but not shown or used.

## Decisions this changes (to record in CLAUDE.md as decision 60 once approved)
- **59** (Tijdlijn shows phases, milestones and events) becomes: the Tijdlijn shows phase columns with name and start time, divided by movable dotted lines through the sketch area.
- **57**: the format `17-12-2026 1700` stays. "The date once per day along the timeline" no longer applies.
- **58**: the Tijd column shows the task's start only.
- Phase 6 plan choices 2, 3, 4, 6 and 10 (ends, items without a time on the timeline, overlapping phases, sketches on the timeline, colour of a bar) lapse or change as above. Choice 5 (a task outside its phase) now compares the task's start with the phase's start and the next phase's start.
- Master prompt 9.6 (timeline): the planning timeline moves to a later feature. I will name this as a change of scope, as section 1 of CLAUDE.md requires.

## Stages (one per session, each tested, then committed)
### R1 Take out the editor; phases and tasks get only a start (DONE, 2026-12-18)
- Remove the bottom panel, `TimelinePanel`, `timeline.ts`, `EntryDetails` and the entry recipes. Keep the single-time variant of `PeriodFields`, now used for the start of phases and tasks.
- Phase and task details: start only; no phase colour. The Phases and Tasks lists and the task table show the start time. The task note uses the new phase period.
- **Tests:** unit (start only, the task note, the table's time column); e2e (the 6.1, 6.2 and 6.3 checks reworked: start time, no colour, no bottom panel).

### R2 Phase lines on the sheet (DONE, 2026-12-18)
- `Phase.lineAt?` (0 to 1) in the schema, without a migration. Recipes for adding, moving and reordering. The Tijdlijn block draws the columns with name and start time. Dotted lines run through the sketch area.
- Drag with the Select tool, arrow keys (Shift for bigger steps), and the position in Properties. A line is selected by clicking it, and then its phase is selected.
- **Tests:** unit (positions, limits, new line, order, text fitting); component; e2e (add phases and lines appear, drag, keys, undo, reorder, delete, reload, offline, both kinds of server).

### R3 Check and close the phase (DONE, 2026-12-18; decision 61, a start without a date, came first)
- `PHASE6_REPORT.md`, About lists (decision 44), READMEs, screenshots, zip walk-through, version 0.6.0.

## The owner's answers (2026-12-18)
1. A line marks the **end** of its phase.
2. Lines stop at Opgedragen deeltaken.
3. Tasks have only a start too.
4. One default colour; no colour option.
5. The bottom panel is removed.
