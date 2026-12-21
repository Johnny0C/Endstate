# export

Exports of the planning sheet (or a blank canvas page) and of single sketches (Phase 8,
`docs/phase8/plan.md`). Project files (`.endstate`) are in `storage/`, not here.

- `pictureLayout.ts` (stage 8.1): the sheet as a list of things to draw, in mm on the page: rects,
  dotted and dashed lines, lines of text (with their baselines), sketches, and clip boxes. Pure, and
  built from the same layout functions as the sheet on screen (`sheet/layout.ts`, `labelFit.ts`,
  `taskLayout.ts`, `lineLayout.ts`, `textScale.ts`) with the sizes of `SheetView.tsx` and its CSS.
  Block texts come from `sheet/textFit.ts`, which wraps them as a textarea does and tells what does not fit.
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
- `raster.ts` (stage 8.3, pure): pixel sizes for a page and a dpi (150, 300 or 600; A4 at 300 is
  2480 × 3508), the browser's canvas limit (16,384 px a side, 268 million pixels) with the highest
  dpi that still fits, and the dpi written into the file (PNG `pHYs`, JPEG JFIF density).
- `rasterExport.ts`: the export SVG with its fonts, drawn at the pixel size as a `blob:` image onto
  a canvas on white, then PNG or JPG (quality 70 to 95 %). Loaded only when used.
- `marking.ts` (stage 8.4, pure): the classification marking (decision 67) as items: its text (level,
  then the free text in capitals), 9 pt bold times the text scale, centred in the sheet's top and
  bottom margins (smaller when the margin is small, down to 7 pt), or on a white box on a blank canvas,
  a sketch page, or over a whole-page sketch. The sheet on screen draws the same items
  (`sheet/MarkingOverlay.tsx`).
- `ClassificationFields.tsx`, `ClassificationDialog.tsx`: the level and free text; "Classification
  marking…" in the Project menu. The export dialog has the same fields; a change there is saved with
  the project (one undo step) before the export.
- `warnings.ts`: what the export dialog says first: symbols, lines and areas that break a rule (their
  mark is left out, decision 70) and in which sketches, placeholders, and tasks the table has no room
  for. Counted over what the export shows (no hidden objects or layers).
- `fit.ts` (stage 8.5, pure): "Fit to the project's paper" (decision 69): the sketch enlarged or
  reduced to fill the paper inside 8 mm margins, centred, on the paper turned when that gives a larger
  scale; `scaleText` writes "Schaal 1:0,45". `layoutSketchPage` in `pictureLayout.ts` puts the scale
  small in the bottom right margin and the marking in the margins.
- `print.ts`: Print (decision 68) opens a tab at the click itself (opened after the PDF is made, a
  browser may block it as a pop-up), then shows the PDF there in the browser's own viewer; with no tab,
  the PDF is downloaded and the dialog says so. The app page itself is never printed (decision 8).
- `unusedPdfFeature.ts`: what jsPDF's optional parts (html2canvas, DOMPurify, canvg) resolve to
  (`vite.config.ts`); we never call them, so they are not bundled.
- `PictureExportDialog.tsx`: "Export sheet or sketch…" in the Project menu: PDF, SVG, PNG or JPG;
  the sheet, one sketch, or (PDF) the whole project. Sketch pages can be fitted to the project's paper.
  "Print…" in the Project menu is the same dialog in print mode (PDF only). For PNG and JPG it lists the dpi choices with
  their pixel sizes; those too large for the page are disabled, and the most that fits is added.

What every export leaves out: selection, handles, dividers, the dim layer, hover cards, the
"clipped" marks, the overflow marks of labels, the task table and the phase columns, frame names,
hidden objects and hidden layers, and the rule marks. Tasks that do not fit the table are left out
as on screen. Text clipped to a box of no size (a phase column too narrow) is left out, as svg2pdf
would otherwise draw it unclipped. Frames print without their outline (owner, 2026-12-19): only their sketch on white
paper, which covers the whole-page sketch as on screen.

Tests: `pictureLayout.test.ts` (layout, wrapping, what is left out), `svgExport.test.tsx` (jsdom:
the SVG document, hidden layers, rule marks, file names), `pdf.test.ts` (page sizes within 0.01 pt,
font mapping, what a whole project holds), `raster.test.ts` (pixel sizes, the canvas limit, the dpi
bytes in PNG and JPEG), `marking.test.ts` (text, places, sizes, the recipe, not in templates),
`warnings.test.ts` (counts over what is shown), `fit.test.ts` (fit, the scale text, the sketch
page, the print tab). The e2e suite exports offline, compares the SVG with a
screenshot of the sheet, and checks the PDFs' page sizes and that their text is set only in embedded
fonts (a custom 1500 × 600 mm page with a symbol too); a PNG is compared with the screen too, and its
and a JPG's pixel size and dpi are read from the files.

Speed: `PERF_ONLY=export PERF_KIND=mix npm run perf -- 2000` exports a blank A0 canvas with that
many objects in each format and writes the time and file size (stage 8.6, 2,000 mixed objects:
PDF 1.3 s and 492 kB, SVG 0.3 s, PNG and JPG at 150 dpi about 1 s). The files are kept in
`out/perf-export-<kind>.<ext>`.
