# graphics

The Tactical graphics panel and the details of placed lines and areas (Phase 5, stage 5.4).

- `GraphicPicker.tsx`: find a line or area, fill in its fields, then draw it point by point.
- `GraphicDetails.tsx`: the same fields for one or several selected ones, and "Reverse direction".
- `GraphicFields.tsx`: text height and the TAA switch. `names.ts`: how they are called in the panels.
- `GraphicPreview.tsx`: one line or area through the example points of its kind (`symbols/graphicSamples.ts`).

The tree, the search and the form are those of `src/library`. Placing is in `src/canvas/GraphicPlacer.tsx`.
