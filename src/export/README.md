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
- `pdf.ts` (stage 8.2): the same SVG pictures as vector PDF pages (jsPDF and svg2pdf.js, loaded
  only when a PDF is made). Each page has the exact size of its picture. Fonts are embedded as
  TrueType subsets (`@expo-google-fonts`: the same Roboto, Open Sans and Arimo as the woff2 files,
  with the same measurements), only the faces the pictures use; "Arial" from the libraries becomes
  Arimo. jsPDF also lists the 14 standard PDF fonts in every file, unused; no text uses them.
  The whole project is the sheet, then every sketch on a page of its own size.
- `unusedPdfFeature.ts`: what jsPDF's optional parts (html2canvas, DOMPurify, canvg) resolve to
  (`vite.config.ts`); we never call them, so they are not bundled.
- `PictureExportDialog.tsx`: "Export sheet or sketch…" in the Project menu: PDF or SVG; the sheet,
  one sketch, or (PDF) the whole project.

What every export leaves out: selection, handles, dividers, the dim layer, hover cards, the
"clipped" marks, the overflow marks of labels, the task table and the phase columns, frame names,
hidden objects and hidden layers, and the rule marks. Tasks that do not fit the table are left out
as on screen. Text clipped to a box of no size (a phase column too narrow) is left out, as svg2pdf
would otherwise draw it unclipped. Frames print without their outline (owner, 2026-12-19): only their sketch on white
paper, which covers the whole-page sketch as on screen.

Tests: `pictureLayout.test.ts` (layout, wrapping, what is left out), `svgExport.test.tsx` (jsdom:
the SVG document, hidden layers, rule marks, file names), `pdf.test.ts` (page sizes within 0.01 pt,
font mapping, what a whole project holds). The e2e suite exports offline, compares the SVG with a
screenshot of the sheet, and checks the PDFs' page sizes and that their text is set only in embedded
fonts (a custom 1500 × 600 mm page with a symbol too).
