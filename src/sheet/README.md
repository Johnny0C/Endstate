# sheet

The planning sheet: where its blocks go, how they are edited, how they are drawn.

- `layout.ts`: the layout engine, pure. From the template, `Sheet.splitSizes` and the paper size it
  gives every block's rectangle and every divider in mm. Fractions are shares of the space inside
  the margins; a block never gets less than its `minMm` along a split's axis (the rest is shared by
  the others' fractions), unless the paper is too small for all minimums together (`tooSmall`, then
  shrunk proportionally). Invalid stored sizes fall back to the template's.
  `dragDivider()` moves one divider: only its two neighbours change, each clamped at its minimum,
  and the result is fractions that sum to 1. `contentRect()` takes off the 6 mm strip of a
  left-vertical label; sketch frame positions are measured from that content rectangle's top-left.
- `frames.ts`: frame geometry, pure: the sketch area's rectangle, where a new frame goes (100 × 70
  mm, smaller to fit, cascaded 5 mm), the clipped test, and move/resize by a drag. A drag keeps a
  frame inside the area and each side at least 10 mm; a frame already outside may stay or come
  back in, never go further out. Typed values in Properties are not clamped (only 0 < side ≤ 5080).
- `ops.ts`: every sheet edit as an Immer recipe for the project store (text, fields, labels,
  divider sizes, sketch rename/delete, frame add and position/size, whole-page sketch add). Deleting a sketch removes its frame or
  page-sketch slot and unlinks tasks and timeline entries; a blank canvas's page sketch cannot be
  deleted. Resizing a frame resizes its sketch's page (1:1, decision 18).
- `SheetView.tsx`: the sheet as HTML positioned in mm (`--mm` = CSS px per mm). Labels top,
  inline or left-vertical; in a fields block each field has its own label, above its text when
  the block's position is "top", otherwise beside it; text and fields are edited in place (one undo step per finished edit);
  timeline and tasks blocks show only their label until Phase 6. Dividers: drag (live preview, one
  undo step on release, Escape cancels) or arrow keys (1 mm). Frames: drag to move, eight handles
  on the selected frame to resize (live preview, one undo step, Escape cancels), arrow keys move
  1 mm, double-click or Enter opens the sketch full-size. Frames that no longer fit (a divider
  drag) are never moved: they are clipped at the area's edge and marked "clipped" (editor only).
  The whole-page sketch lies under the blocks, which turn semi-transparent (variant A); it is
  selected and opened where the blocks leave paper free (the margins), or from the panels.

- `labelFit.ts`: fits a left-strip label (decision 22). It wraps the words onto lines; if the lines
  do not fit the strip at 8.5 pt, it uses 7 pt; if they still do not fit, it is clipped and marked
  (editor only). Measured with the sheet font (Roboto bold) on a canvas, at 100 px and scaled.

Not yet: frames and the page sketch show no content (drawing is Phase 3); the editor marks must be
left out of exports (Phase 8). Sheet text in blocks is not yet flagged when it overflows; sheet text
is not yet measured against the PDF output (Phase 8 check, plan risk 1). Font note: the sheet
uses Roboto, while the plan named Arimo for the sheet; the export font must be decided with this.
