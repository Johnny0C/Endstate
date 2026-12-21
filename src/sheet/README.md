# sheet

The planning sheet: where its blocks go, how they are edited, how they are drawn.

- `layout.ts`: the layout engine, pure. From the template, `Sheet.splitSizes` and the paper size it
  gives every block's rectangle and every divider in mm. Fractions are shares of the space inside
  the margins; a block never gets less than its `minMm` along a split's axis (the rest is shared by
  the others' fractions), unless the paper is too small for all minimums together (`tooSmall`, then
  shrunk proportionally). Invalid stored sizes fall back to the template's.
  `dragDivider()` moves one divider: only its two neighbours change, each clamped at its minimum,
  and the result is fractions that sum to 1. `contentRect()` takes off the strip (6 mm on A4, scaled by decision 65) of a
  left-vertical label; sketch frame positions are measured from that content rectangle's top-left.
- `textScale.ts`: the sheet's text grows with the paper (decision 65): every text size and the room
  around text (paddings, the label strip, the label above the task table) is multiplied by
  `max(1, short side / 210 mm)`. The sizes in `labelFit.ts`, `taskLayout.ts`, `lineLayout.ts` and
  `SheetView.tsx` are the A4 values; the CSS uses `--tmm` (a mm times the factor) for room around
  text, and `--mm` for lines and layout, which do not scale.
- `textFit.ts` (stage 9.5): the text of every block and field, pure: its box, how it wraps, and whether its end is
  cut off. The exports draw these lines; `useBlockTexts.ts` gives the sheet and Properties the ones that do not fit.
  The dashed mark is for the editor only.
- `frames.ts`: frame geometry, pure: the sketch area's rectangle, where a new frame goes (100 × 70
  mm, smaller to fit, in the first free place, or cascaded 5 mm when none is free), the clipped test, and move/resize by a drag. A drag keeps a
  frame inside the area and each side at least 10 mm; a frame already outside may stay or come
  back in, never go further out. Typed values in Properties are not clamped (only 0 < side ≤ 5080).
  `copyFrameRect` places a copy of a sketch: its own size, cascaded from the original's frame.
- `ops.ts`: every sheet edit as an Immer recipe for the project store (text, fields, labels,
  divider sizes, sketch rename/delete, frame add and position/size, whole-page sketch add,
  sketch duplicate: new ids for its layers, folders and objects, always as a new frame). Deleting a sketch removes its frame or
  page-sketch slot and unlinks tasks and timeline entries; a blank canvas's page sketch cannot be
  deleted. Resizing a frame resizes its sketch's page (1:1, decision 18).
- `lineLayout.ts`: the phase lines on the sheet, pure (decision 60, R2): from the top of the Tijdlijn
  (after its label strip) down to the bottom of the sketch area below it, which is the top of
  Opgedragen deeltaken; the columns between the lines; fitting "name  start" into a column (one
  line, then the start on a second line or the name wrapped once, 10, 8.5 and 7 pt, then cut off
  and marked). Lines keep 2 mm from each other and from the left edge.
- `PhaseLines.tsx`: draws them in one dark blue (`--paper-phase`), over the frames. A press on a line
  or column selects its phase; drag (live preview, one undo step, Escape cancels), arrow keys 1 mm,
  Shift+arrow 10 mm. Not with a drawing tool or while a sketch is edited in place. Its pure part is
  named `lineLayout.ts`, not `phaseLines.ts`: Windows sees names that differ only in capitals as one.
- `SheetView.tsx`: the sheet as HTML positioned in mm (`--mm` = CSS px per mm). Labels top,
  inline or left-vertical; in a fields block each field has its own label, above its text when
  the block's position is "top", otherwise beside it; text and fields are edited in place (one undo step per finished edit);
  the timeline block shows the phase columns, and dotted phase lines run through the sketch area
  (`PhaseLines.tsx`, below). Dividers: drag (live preview, one
  undo step on release, Escape cancels) or arrow keys (1 mm). Frames: drag to move, eight handles
  on the selected frame to resize (live preview, one undo step, Escape cancels), arrow keys move
  1 mm, double-click edits the sketch in place, Enter opens it full-size. Frames that no longer fit (a divider
  drag) are never moved: they are clipped at the area's edge and marked "clipped" (editor only).
  The whole-page sketch lies under the blocks, which turn semi-transparent (variant A); it is
  selected where the blocks leave paper free (the margins), or from the panels.
- Editing in place (decision 24, `SheetEditing` in `SheetView.tsx`): at most one sketch at a time.
  - Double-click a frame or the page sketch (also through the empty sketch area), or "Edit on the
    sheet" in Properties. With a drawing tool picked, a press in any sketch draws there at once and
    makes it the one being edited.
  - A frame being edited comes to the front, cannot be moved or resized, and the rest of the sheet
    dims (`visibleFrameRect` in `frames.ts` gives the hole). While the page sketch is edited, the
    blocks fade and let the pointer through; frames still catch it.
  - Esc, Done, or (with the Select tool) a press outside the sketch ends it. A press with a drawing
    tool where there is no sketch draws nothing, and the Tools panel says so.

- `taskLayout.ts` (pure), `useTaskTable.ts`, `TaskTable.tsx`: the table of tasks in the tasks block
  (decision 58). Number, time, who and phase are as wide as their text, up to a share of the width;
  the name of the task gets the rest. Text is 10, 8.5 or 7 pt, the largest at which all tasks fit;
  at 7 pt whole rows are left out and counted (a mark, editor only, and in Properties). The headings
  are sheet labels. A press on a row, or Enter on it, selects the task.
- `labelFit.ts`: fits a left-strip label (decision 22). It wraps the words onto lines; if the lines
  do not fit the strip at 8.5 pt, it uses 7 pt; if they still do not fit, it is clipped and marked
  (editor only). Measured with the sheet font (Roboto bold) on a canvas, at 100 px and scaled.

Not yet: the editor marks must be left out of exports (Phase 8). Sheet text in blocks is not yet flagged when it overflows; sheet text
is not yet measured against the PDF output (Phase 8 check, plan risk 1). Font note: the sheet
uses Roboto (decision 23, owner 2026-12-15), the same font the export will embed.
