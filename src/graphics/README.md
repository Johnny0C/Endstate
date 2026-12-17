# graphics

The Tactical graphics panel and the details of placed lines and areas (Phase 5, stage 5.4).

- `GraphicPicker.tsx`: find a line or area, fill in its fields, then draw it point by point.
- `GraphicDetails.tsx`: the same fields for one or several selected ones, and "Reverse direction".
- `GraphicFields.tsx`: text height, "Smooth" and the TAA switch. `names.ts`: how they are called in the panels.
- `GraphicPreview.tsx`: one line or area through the example points of its kind (`symbols/graphicSamples.ts`).
- `favorites.ts`: what a favourite line or area is; the list itself is `library/Favorites.tsx`.

The tree, the search and the form are those of `src/library`. Placing is in `src/canvas/GraphicPlacer.tsx`.
