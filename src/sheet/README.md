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
- `ops.ts`: every sheet edit as an Immer recipe for the project store (text, fields, labels,
  divider sizes, sketch rename/delete, frame position/size). Deleting a sketch removes its frame or
  page-sketch slot and unlinks tasks and timeline entries; a blank canvas's page sketch cannot be
  deleted. Resizing a frame resizes its sketch's page (1:1, decision 18).
- `SheetView.tsx`: the sheet as HTML positioned in mm (`--mm` = CSS px per mm). Labels top,
  inline or left-vertical; in a fields block each field has its own label, above its text when
  the block's position is "top", otherwise beside it; text and fields are edited in place (one undo step per finished edit);
  timeline and tasks blocks show only their label until Phase 6. Dividers: drag (live preview, one
  undo step on release, Escape cancels) or arrow keys (1 mm). Frames are drawn at their stored
  place and clipped by the sketch area; adding, moving and resizing them is stage 2.5.

Not yet: text that overflows a block is not flagged; sheet text is not yet measured against the
PDF output (Phase 8 check, plan risk 1).
