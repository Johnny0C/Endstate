# planning

Phases and tasks (phase 6: `docs/phase6/plan.md`, replaced from stage 6.3 on by
`docs/phase6/plan-rework.md`; data model §6 and 7; decision 60). Built so far: phases and typed
times (6.1), tasks (6.2), only a start for both (R1), phase lines on the sheet (R2).

Decision 60: phases and tasks have only a start. A phase lasts until the next one in the list
starts. Ends, phase colours and milestones and events stored before that stay in the file, but are
not shown or used. The timeline editor of stage 6.3 is in commit `43bf37c`, for a later planning
view.

- `ops.ts`: store recipes for phases, one undo step each: add, change, move, duplicate (the phase
  only), delete (with the links to it; sketches and tasks stay), link a sketch. For tasks: add,
  change, move and delete; a link to a phase or sketch that does not exist is refused. An old stored
  end is kept, unless a new start comes after it: then it is dropped, so the project stays valid.
- `lines.ts`: where the phase lines stand, pure (R2): `linePositions` (stored `lineAt`, missing
  ones spread evenly), `newLineAt`, `clampLine` (lines keep a gap and never pass each other) and
  the columns between them. The recipes in `ops.ts` store every line when phases are added, moved,
  duplicated or deleted, so lines stay in their slots; `setPhaseLine` moves one.
- `period.ts`: reading a typed start (without a time it is 0000; without a date it is stored as a
  time only, `startTime`, decision 61), showing it as text in the app and
  on the sheet, and `phasePeriod` (from a phase's start to the start of the next phase in the list
  that has one, when that is later). Reading the date, the time and the clock changes is in
  `src/model/time.ts`.
- `StartFields.tsx`: the date and time fields of a start. Text that cannot be read stays in the field
  with a message; Esc brings the stored value back.
- `PlanList.tsx`: the list in the left panel, shared by `PhasesPanel.tsx` and `TasksPanel.tsx`. Keys on a row: ↑ ↓ focus, Alt+↑ ↓ move, F2 rename,
  Delete (asks first, with the number of links). Dragging does not work by touch; the buttons do.
- `PhaseDetails.tsx`: the phase in Properties, and the phases of a sketch. The link is stored on the
  sketch (`phaseIds`) and can be set from both sides.
- `TaskDetails.tsx`: the task in Properties: name, description, unit or person, start, one phase and
  one sketch. A task that starts before its phase, or at or after the start of the next phase, is
  allowed and gets a note.

The table of tasks on the sheet is in `src/sheet/` (`taskLayout.ts`, `TaskTable.tsx`).

The hour skipped in spring is refused. In the hour repeated in autumn a typed time is the first one
(summer time), and the field says so; the second cannot be typed.
