# Phase 6 plan: phases, tasks and timeline

Endstate · 2026-12-17 · Status: **approved by the owner, 2026-12-17** (by starting stage 6.1). **Stages 6.3 to 6.5 are replaced by `plan-rework.md` (owner, 2026-12-18, decision 60).** Stage 6.3 below was built and is taken out again in rework stage R1.

## Context
Phase 5 is approved. Phases, tasks and the timeline are the last empty parts of the workspace: their panels say "Comes in Phase 6", and the Tijdlijn and Opgedragen deeltaken blocks on the sheet print only their label. This phase fills them in (master prompt 9.3 to 9.6).

Already there:
- Opdracht, Rol / Effect / Endstate and several sketches per project (Phases 2 and 3).
- The stored format for phases, tasks, milestones and events, with its rules (data model sections 6 to 8). Old projects need no conversion.
- Deleting a sketch already removes the links to it.

## Your answers (decisions 57 to 59)
- **57 Time format:** `17-12-2026 1700`, on the sheet and in the timeline editor. Along the timeline the date stands once per day, with the hours below it.
- **58 Opgedragen deeltaken prints as a table:** number, task, who, time, phase.
- **59 Tijdlijn shows phases, milestones and events.** Tasks are not in this strip, because they are in the block below it. The timeline editor on the screen shows everything.

## What you will be able to do
- **Phases:** create, rename, describe, colour, give a start and end, reorder, duplicate and delete, with no maximum. A sketch can belong to several phases.
- **Tasks:** name, description, unit or person, start, end, one sketch and one phase. Create, edit, reorder and delete them.
- **Timeline:** see phases, milestones, events, tasks and sketches above each other along one time axis. Drag them to another time, or type the time.
- **Sheet:** the Tijdlijn and the task table fill themselves from the same data, so nothing is typed twice.

## Key design choices
1. **One place for each fact.** The timeline shows the phases and tasks themselves, not copies. Change a time anywhere and it changes everywhere.
2. **Typing times:** a date field and a time field. `1700` is accepted directly. Without a time, a start becomes 0000 and an end 2359, and you see that. An end before its start is refused with a message. Times are Dutch time, also around the change to summer or winter time.
3. **Items without a time are allowed.** The editor lists them under "No time yet". If no phase has a time, the sheet shows the phases in order, equally wide and without an axis. If only some have one, the sheet shows those, and the editor says which are missing.
4. **Overlapping phases** are allowed and get a row of their own.
5. **A task outside the times of its phase** is allowed, with a note in its details. Nothing is moved for you.
6. **A sketch is on the timeline through its phases** (accepted data model). A sketch without a timed phase is not on it.
7. **Deleting a phase** keeps its sketches and tasks and only removes the links, after a question that says how many. Duplicating copies the phase only (data model choice 7).
8. **What does not fit on the sheet** is cut off and marked in the editor, with the number of missing tasks, as with frames and labels (decision 22). Text never gets smaller than 7 pt. You can make the block higher with its divider.
9. **The column headings** of the table are Dutch by default and can be renamed per project, like the other sheet labels (decision 5). I propose: Nr, Deeltaak, Wie, Tijd, Fase.
10. **A phase colour** is used only for its bar on the timeline. It never colours a sketch or a symbol.
11. Every change is one undo step, and everything works by keyboard as well as by mouse.

## Not in Phase 6
- Relative times such as D-day or H-hour (decision 6).
- Dependencies between tasks, progress, reminders and repeating tasks: the master prompt asks to keep tasks simple.
- Project files and templates (Phase 7), and export (Phase 8).
- A timeline or task table **on the paper of a blank canvas**: it has no blocks for them. The panels do work there.

## Stages (one per session, each tested, then committed)

### 6.1 Times and phases (DONE, 2026-12-17)
- Reading and writing times (`src/model/time.ts`) and a date and time field for all later stages.
- New module `src/planning`: changes to phases, tasks and entries as pure functions, and the Phases panel with details in Properties. Linking sketches from the phase and from the sketch.
- **Tests:** unit (valid and invalid times, both clock changes, order, duplicate, delete with links, undo); component (form); e2e (create, time, reorder, link, delete, undo, reload, offline).

### 6.2 Tasks and their table (DONE, 2026-12-17)
- Tasks panel, details in Properties, and the table in the Opgedragen deeltaken block. Clicking a row selects the task.
- The headings as renamable labels.
- **Tests:** unit (which rows fit, wrapping, numbering); component; e2e (all fields, reorder, links, a full block is marked, reload).

### 6.3 Timeline editor (DONE, 2026-12-18)
- The bottom panel: time axis, rows for phases, milestones and events, tasks and sketches, and "No time yet". Zoom, pan and "Show all".
- Adding milestones and events, with details in Properties. Clicking an item selects it; double-clicking a sketch opens it.
- **Tests:** unit (axis steps from minutes to months, rows for overlapping items); component; e2e (add, edit, select, open, reload).

### 6.4 Dragging, and the Tijdlijn block
- Drag an item to move it, or an end to make it longer, in steps that fit the zoom. Arrow keys do the same. Esc cancels.
- The Tijdlijn block on the sheet: bars, axis, and names that do not overlap.
- **Tests:** unit (steps, limits, names); e2e (drag, undo, keys, the block follows, both modes).

### 6.5 Check and close the phase
- Speed with 20 phases, 100 tasks and 100 milestones and events (target: about 60 frames per second when dragging and zooming).
- `PHASE6_REPORT.md`, the About lists (decision 44), READMEs, screenshots, zip, version 0.6.0.

## Critical files
- New: `src/planning/` (panels, details, timeline editor, changes), `src/sheet/` (the two blocks).
- Changed: `src/model/time.ts`, `src/workspace/Panels.tsx`, `src/workspace/Workspace.tsx` (selection, bottom panel), `src/sheet/SheetView.tsx`, `src/i18n/en.ts`, `e2e/`, `docs/phase1/data-model.md` (choices 2 and 3; the headings).
- Reused: the undo store with gestures, `CommitField`, `ConfirmDialog`, the reordering of the Layers panel, text measuring from `src/canvas/measure.ts`.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`.
- End of phase: `npm run package`, and a walk-through offline from the extracted zip: three phases, two milestones, five tasks and two sketches, all linked; drag a phase; rename a task; delete a phase; undo; reload.

## Risks
- **The Tijdlijn strip is small.** Many milestones close together will not all have room for their name. Names then use a second row, and what still does not fit is marked. You may want a higher block.
- **Long task names** take several lines, so fewer tasks fit on A4. A3 has more room.
- **Properties gets fuller**, as it now also shows phases, tasks and milestones. It shows one selected item at a time.

## After your approval
Stage 6.1 starts in a new session. In the plan for Phase 7, I will raise encryption of project files (decision 40), because it must be settled before the first files exist.
