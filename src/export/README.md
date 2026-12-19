# export

Exports of the planning sheet (or a blank canvas page) and of single sketches (Phase 8,
`docs/phase8/plan.md`). Project files (`.endstate`) are in `storage/`, not here.

- `pictureLayout.ts` (stage 8.1): the sheet as a list of things to draw, in mm on the page: rects,
  dotted and dashed lines, lines of text (with their baselines), sketches, and clip boxes. Pure, and
  built from the same layout functions as the sheet on screen (`sheet/layout.ts`, `labelFit.ts`,
  `taskLayout.ts`, `lineLayout.ts`, `textScale.ts`) with the sizes of `SheetView.tsx` and its CSS.
  Block texts are wrapped as a textarea wraps them (`wrapTextArea`).
- `SheetPicture.tsx`: draws those items as SVG, and sketches with the same `SketchScene` as on
  screen. `SketchPicture` is one sketch on a page of its own size, at 1:1 (decision 69).
- `svgExport.tsx`: loads the engines and fonts, draws the picture into a hidden element inside
  `ExportMode` (`canvas/exportMode.ts`: symbols and graphics then leave out the orange rule mark,
  decision 70), removes the app's `data-` and `aria-` attributes, and embeds the fonts it uses
  (`fontFiles.ts`: the bundled woff2 files, Latin and Latin Extended). Text stays text.
- `PictureExportDialog.tsx`: "Export sheet or sketch…" in the Project menu.

What every export leaves out: selection, handles, dividers, the dim layer, hover cards, the
"clipped" marks, the overflow marks of labels, the task table and the phase columns, frame names,
hidden objects and hidden layers, and the rule marks. Tasks that do not fit the table are left out
as on screen. Frames keep their thin dashed outline under the sketch, as on screen.

Tests: `pictureLayout.test.ts` (layout, wrapping, what is left out), `svgExport.test.tsx` (jsdom:
the SVG document, hidden layers, rule marks, file names). The e2e suite exports offline and
compares the SVG with a screenshot of the sheet.
