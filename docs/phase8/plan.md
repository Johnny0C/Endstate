# Phase 8 plan: export and printing

Endstate · 2026-12-19 · Status: **approved by the owner, 2026-12-19**

Written for: the owner. The answers are decisions 67 to 71 in CLAUDE.md.

## Context
Phase 7 is approved (2026-12-19). A plan can now be saved, moved and recovered, but it cannot leave the app as a picture or a document: there is no PNG, JPG, SVG or PDF, and no reliable printing. Phase 8 builds that (master prompt 12.1 to 12.3, roadmap "Phase 8"), and settles the classification marking (decision 40 (a)).

Already there: the sheet's layout is pure maths in mm (`layoutSheet`, `contentRect` in `src/sheet/layout.ts`, `fitVerticalLabel` in `labelFit.ts`, `layoutTaskTable` in `taskLayout.ts`, `lineGeometry`/`layoutPhaseColumns` in `lineLayout.ts`, `textScale.ts`); every sketch is already SVG in mm (`SketchScene.tsx`, with `SymbolShape` and `GraphicShape`); text wrapping and measuring with the bundled fonts (`wrapWords`/`layoutText` in `src/canvas/render.ts`, `measureText` in `measure.ts`). Spike (b) proved exact PDF page sizes for every ISO and custom size with jsPDF + svg2pdf.js, with embedded fonts (`spikes/b-pdf/FINDINGS.md`).

## Your answers (to record as decisions)
- **67 Classification marking:** a level (none, NATO UNCLASSIFIED, NATO RESTRICTED, NATO CONFIDENTIAL, NATO SECRET, COSMIC TOP SECRET) plus optional free text (e.g. "REL TO NLD"). Stored with the project, shown on the sheet on screen, printed top and bottom centre of every exported and printed page. The export dialog shows it and lets you change it.
- **68 Printing goes through the PDF:** Print builds the same PDF as Export and opens it in the browser's PDF viewer, with the note to choose "Actual size / 100 %".
- **69 A single sketch** exports at 1:1 on a page of its own size. Option "Fit to the project's paper": enlarged (or reduced) to fill that paper, with the scale printed small in a corner.
- **70 Rule marks** (orange outline with "!") are left out of exports. The export dialog first says how many symbols break a rule and in which sketches. Placeholders stay marked (decision 12).

## What you will be able to do
- **Export** from the Project menu (and from a selected frame or sketch): the **planning sheet** (or the blank canvas page), **one sketch**, or the **whole project**, as **PDF, SVG, PNG or JPG**.
- **Whole project as PDF:** page 1 is the sheet; with "Add each sketch on its own page" every sketch follows at its own size (or fitted to the paper).
- **Print** the sheet or a sketch: exact paper size and orientation through the PDF.
- **PNG/JPG** at 150, 300 or 600 dpi (JPG with a quality setting, always on white). The file carries its dpi, so other programs print it at the right size.
- **SVG** in mm, text stays text, fonts embedded, so it opens the same in Inkscape or a browser.
- Set the **classification marking** once per project; it appears on every page.

## Key design choices
1. **One export renderer, built from the same pieces as the screen.** The sheet on screen is HTML (with typing fields); exports need SVG. A new module `src/export/` draws the sheet as one SVG in mm from the same pure layout functions, and draws sketches with the existing `SketchScene` in an export mode. SVG is the base for all four formats: SVG as is, PDF through svg2pdf.js, PNG/JPG by drawing the SVG onto a canvas.
2. **Text in blocks is wrapped by us** (`layoutText` with the measured widths), because SVG does not wrap. An e2e check compares the exported SVG with a screenshot of the sheet at the same scale, so the two renderers cannot drift apart unnoticed.
3. **What is left out of every export:** selection, handles, hover cards, the "clipped" marks, the "n rows left out" mark, the dashed cut-off mark of phase columns, the dim layer, rule marks (decision 70), and hidden layers (master prompt 12.2 "layer visibility"). Layer transparency and the page sketch under semi-transparent blocks (decision 4, variant A) are kept. Tasks that do not fit the table are left out as on screen, and the dialog says how many.
4. **PDF:** jsPDF and svg2pdf.js (both MIT, pinned), loaded only when exporting, precached so it works offline. Fonts as TTF (jsPDF cannot read the woff2 files the app uses): Roboto, Open Sans and Arimo, regular, bold, italic and bold italic, bundled and loaded on demand; the font names "Arial" from the libraries are mapped to Arimo (spike (b) problem 1); underlines are drawn as lines (problem 2). Every page has its own exact size; sizes above 5080 mm cannot exist (decision 10).
5. **PNG/JPG:** the SVG (fonts embedded as data, which `img-src data: blob:` already allows) is drawn on a canvas. Browsers cap canvas size (about 16,000 px per side and 268 million pixels in Edge), so a large page at a high dpi is refused with the highest dpi that fits (A0 at 300 dpi does not fit; at 150 it does). dpi is written into the file (PNG `pHYs`, JPEG JFIF density).
6. **Classification marking** (decision 67): optional `classification: { level, caveat? }` on the project. Because stored objects are strict, an older app would call a file with this field "invalid"; so `schemaVersion` goes to **2** with a migration 1→2 that changes nothing, tested on `project-v1.endstate` (the frozen-format rule, data model 10.3). An older app then says "made by a newer version". Drawn in bold capitals, centred in the top and bottom margin (8 mm on the planning sheet; on a blank canvas or a sketch page on top of the content, on a white band). Not in templates. Exports never add it when the level is "none".
7. **Printing** (decision 68): the PDF opens in a new tab with the browser's viewer. If the browser refuses (the app's security policy may also apply to that tab), the PDF is downloaded instead, with the same note. Browser printing of the app page itself is not offered (decision 8).
8. **File names** follow the project files: `Brug Noord 19-12-2026.pdf`, `Brug Noord - Schets 1 19-12-2026.png`.

## Phones and tablets (owner, 2026-12-19; record as decision 71)
- Found by the owner: on a phone or tablet the start screen, the workspace layout and touch input break. Cause: there are no small-screen layout rules at all (no `@media` queries; start screen fixed at 1200 px; fixed-width side panels), and touch was never a requirement (master prompt names none).
- Decision: **full use on tablets and phones**, but **last**: first the PC/laptop web app is made fully functional (Phase 8 and later), then a phase of its own for mobile (responsive layout, panels as drawers, pinch zoom, two-finger pan, touch drawing, drag and drop by touch, hover help by touch).
- Phase 8 builds nothing for it, but its new dialogs use flexible widths so they do not add to the work.

## Not in Phase 8
- Printing straight from the app page without the PDF (decision 8).
- Splitting a large page over several smaller sheets (tiling), CMYK or print bleed.
- Encryption of exports (decision 40 (b) covers project files only; a PDF password is not planned).
- Markings per page or per paragraph; only one marking per project.
- Attaching symbols to graphics, the planning view (noted for later).

## Stages (one per session, each tested, then committed)
### 8.1 Export renderer and SVG
- `src/export/`: `sheetSvg.tsx` (the sheet from the pure layouts: borders, labels and the left strip, block and field texts, the task table, the Tijdlijn columns and phase lines, frames with their sketches, the page sketch), `SketchScene` export mode (no hit shapes or editor parts, hidden layers out, rule marks out), `serialize.ts` (standalone SVG in mm with embedded fonts), `download.ts` reused from `src/storage/download.ts`.
- Export dialog (`src/export/ExportDialog.tsx`, Project menu "Export…"; the existing project-file export stays as "Export project file"): what (sheet / this sketch / whole project), format (SVG only in this stage).
- **Tests:** unit (what is left out; hidden layers; text wrapping; the task table rows; page size attributes); e2e (export the sheet and a sketch as SVG; width and height in mm; the exported SVG compared with a screenshot of the sheet, within a small pixel tolerance; no request leaves the app).

### 8.2 PDF
- `src/export/pdf.ts`: jsPDF + svg2pdf.js, the TTF fonts, Arial → Arimo, underlines as lines; sheet, sketch, and the whole project as several pages with their own sizes. Licences in `public/licences/` (the brand test checks them).
- **Tests:** unit (font mapping, page list); e2e (A4 and A3 in both orientations, A0 and one custom size: page size within 0.01 pt, orientation, all fonts embedded and no Helvetica, text searchable, no raster images; a multi-page project).

### 8.3 PNG and JPG
- `src/export/raster.ts`: SVG to canvas, dpi choice, canvas limits, `pHYs` and JFIF density, JPG quality and white background.
- **Tests:** unit (pixel sizes per dpi and paper, the limit message, the dpi bytes); e2e (A4 PNG at 300 dpi is 2480 × 3508 px, a JPG opens, a too-large request is refused with the highest dpi that fits).

### 8.4 Classification marking and the dialog's warnings
- Schema version 2 with the migration; the marking field in the Project menu ("Classification…") and in the export dialog; drawn on the sheet on screen and in every export. Warnings in the dialog: symbols that break a rule (decision 70), tasks that do not fit, placeholders present (they are printed as placeholders).
- **Tests:** unit (migration 1→2 on the v1 fixture; a v2 file refused by the old check as "newer"; marking on every page); e2e (set a marking, it shows on screen, in the SVG and on both PDF pages; export and import keep it).

### 8.5 Printing and "Fit to paper"
- Print in the Project menu and for a selected frame or sketch: build the PDF, open it in a new tab, otherwise download; the "Actual size / 100 %" note. "Fit to the project's paper" for sketches, with the scale ("Schaal 1:0,45") in a corner.
- **Tests:** unit (fit scale and centring); e2e (Print opens a PDF of the right size, or downloads it; a fitted sketch fills the paper).

### 8.6 Check and close the phase
- Performance: exporting a sheet with 2,000 objects (time and file size, written down). About (decision 44: what exports leave out, the canvas limit, printing via PDF), READMEs and screenshots, `PHASE8_REPORT.md`, version 0.8.0, zip walk-through offline on 8765.
- **Owner check:** print the A4 and A3 PDFs at "Actual size" and measure (the 10 mm rule on the test page; frames on the sheet), and open a PDF in Adobe Acrobat. Spike (b) could not do these.

## Critical files
- New: `src/export/` (`sheetSvg.tsx`, `serialize.ts`, `pdf.ts`, `raster.ts`, `fonts.ts`, `ExportDialog.tsx`, `print.ts`, README), TTF font files, licences.
- Changed: `src/canvas/SketchScene.tsx`, `SymbolShape.tsx`, `GraphicShape.tsx` (export mode), `src/sheet/SheetView.tsx` (marking on screen), `src/model/` schema and `load.ts` (version 2, migration), `src/workspace/ProjectMenu.tsx`, `src/shell/AboutDialog.tsx`, `src/i18n/en.ts`, `vite.config.ts` (precache the PDF code and fonts), `e2e/pwa.e2e.mjs`, `docs/phase1/data-model.md`.
- Reused: the layout functions above, `layoutText`/`measureText`, `drawOrder` and `strokeAttrs` in `render.ts`, the symbol engine cache, `fileNameFor` and `download.ts` in `src/storage/`, `ConfirmDialog`, the migration loader.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e` (from PowerShell); the e2e suite still runs under the CSP and fails on any violation.
- End of phase: `npm run package`, then offline from the extracted zip on 8765: export the sheet as PDF, SVG, PNG and JPG, a sketch fitted to A4, the whole project with sketch pages, with a marking; print opens; check the PDF sizes.

## Risks
- **Two renderers for the sheet** (HTML on screen, SVG for export) can differ, mostly in where text wraps. The screenshot comparison catches this; small differences in line breaks are possible.
- **svg2pdf.js** may not support everything the libraries draw (it already drops underlines). Each gap gets a fix in our SVG, never a picture inside the PDF.
- **Opening the PDF in a new tab** may be blocked by the security policy or the installed-app window; then it downloads instead (one more step for you).
- **Very large pages** cannot be PNG/JPG at high dpi (browser canvas limit). PDF and SVG have no such limit.
- **Bundle size:** the PDF code and TTF fonts add about 1.5 MB, loaded only when exporting but kept for offline use.

## Questions, with my proposal (accepted by the owner with the plan, 2026-12-19)
1. **The marking's colour:** black bold capitals, or red? Proposal: black, so it prints on any printer.
2. **The marking in the project file name** (`NATO RESTRICTED - Brug Noord ….pdf`)? Proposal: no.
3. **Default dpi** for PNG/JPG: Proposal: 300.
4. **"Add each sketch on its own page"** in a whole-project PDF: off by default? Proposal: off.
