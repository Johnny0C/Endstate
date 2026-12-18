# planning

Phases, tasks and the timeline (phase 6, `docs/phase6/plan.md`; data model §6 to 8; decisions 57 to
59). Built so far: phases and typed times (6.1), tasks (6.2), the timeline editor (6.3). Dragging on
the timeline and the Tijdlijn block on the sheet come in 6.4.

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

- `timeline.ts` (pure): what is on the timeline and what has no time yet; a sketch is there through
  its timed phases, with phases that overlap joined. Rows for items that overlap (`packRows`, in px
  with room for the name, so rows change with the zoom but not when moving along). Axis steps from 1
  minute to 12 months at round Dutch clock times (weeks from Monday, months from the 1st), and the
  date once per day above the hours. Zoom at a point, move, "Show all", a round time for a new entry.
- `TimelinePanel.tsx`: the bottom panel. The wheel zooms at the pointer, Shift+wheel and dragging the
  background move along; keys on the plot: + − 0 ← →. The view is view state, never stored
  (`project.timeline.start`/`end` are not used). Items are buttons: click selects, double-click on a
  sketch opens it. Arrow keys on an item are kept free for moving it (6.4).
- `EntryDetails.tsx`: a milestone (one time, `PeriodFields` with `single`) or event (start and an
  optional end) in Properties: name, kind, time, phase, sketch, delete after a question. The time can
  never be emptied (`required`). Turning an event into a milestone drops its end.
- `ops.ts` for entries: add, change (refused as a whole: no time, end before the time, an end on a
  milestone, a link to what does not exist), delete.

The table of tasks on the sheet is in `src/sheet/` (`taskLayout.ts`, `TaskTable.tsx`).

The hour skipped in spring is refused. In the hour repeated in autumn a typed time is the first one
(summer time), and the field says so; the second cannot be typed.
