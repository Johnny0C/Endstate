# planning

Phases, tasks and the timeline (phase 6, `docs/phase6/plan.md`; data model §6 to 8; decisions 57 to
59). Built so far: phases and typed times (6.1), tasks (6.2). The timeline comes in 6.3 and 6.4.

- `ops.ts`: store recipes for phases, one undo step each: add, change, move, duplicate (the phase
  only), delete (with the links to it; sketches, tasks, milestones and events stay), link a sketch.
  An end before its start is never stored. For tasks: add, change, move and delete; a link to a
  phase or sketch that does not exist is refused.
- `period.ts`: reading a typed start and end, and showing a period as text. Without a time, a start
  becomes 0000 and an end 2359. Reading the date, the time and the clock changes is in
  `src/model/time.ts`.
- `PeriodFields.tsx`: the date and time fields, for every later stage too. Text that cannot be read
  stays in the field with a message. While the end is before the start nothing is stored, so a whole
  period is moved by changing both, as one undo step.
- `PlanList.tsx`: the list in the left panel, shared by `PhasesPanel.tsx` and `TasksPanel.tsx`. Keys on a row: ↑ ↓ focus, Alt+↑ ↓ move, F2 rename,
  Delete (asks first, with the number of links). Dragging does not work by touch; the buttons do.
- `PhaseDetails.tsx`: the phase in Properties, and the phases of a sketch. The link is stored on the
  sketch (`phaseIds`) and can be set from both sides.

- `TaskDetails.tsx`: the task in Properties: name, description, unit or person, times, one phase and
  one sketch. A task outside the times of its phase is allowed and gets a note.

The table of tasks on the sheet is in `src/sheet/` (`taskLayout.ts`, `TaskTable.tsx`).

The hour skipped in spring is refused. In the hour repeated in autumn a typed time is the first one
(summer time), and the field says so; the second cannot be typed.
