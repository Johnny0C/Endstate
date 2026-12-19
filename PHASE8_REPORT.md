# Phase 8 report: export and printing

Endstate · version 0.8.0 · 2026-12-19 · Status: **approved by the owner, 2026-12-19**

Written for: the owner, who decides whether Phase 8 is done and Phase 9 (testing and refinement) can be planned.

## 1. Summary

A plan can now leave the app. You can export the planning sheet (or the blank canvas page), one sketch, or the whole project as PDF, SVG, PNG or JPG. Print builds the same PDF and opens it in the browser's PDF viewer. A project can carry a classification marking, which is shown on the sheet and printed at the top and bottom of every page. Everything works offline, from the zip as well. You printed a PDF at "Actual size" and measured it: it is up to spec.

| Stage | What it added | State |
|---|---|---|
| 8.1 | The export renderer (the sheet as one SVG in mm, from the same layouts as the screen) and SVG export | Done |
| 8.2 | PDF: exact page sizes, fonts embedded, drawings as vectors; the whole project as several pages | Done |
| 8.3 | PNG and JPG at 150, 300 or 600 dpi, with the dpi written into the file; JPG quality | Done |
| 8.4 | Classification marking (stored with the project, format version 2) and the dialog's warnings | Done |
| 8.5 | Print through the PDF; a sketch fitted to the project's paper with its scale | Done |
| 8.6 | Speed of large exports, About, READMEs, screenshots, this report, version 0.8.0 | Done |

## 2. What you can do

- **Project menu → "Export sheet or sketch…"**:
  - What:
    - the planning sheet;
    - the selected sketch on a page of its own;
    - the whole project, which is the sheet followed by every sketch.
  - Format: PDF (the default), SVG, PNG or JPG.
- **PDF:** every page has its exact size and orientation, from A6 to A0 and custom sizes. The fonts (Roboto, Open Sans, Arimo) are included, so the text can be searched and copied. Symbols, lines and areas stay vectors: no pictures inside the PDF.
- **SVG:** in mm, text stays text, fonts embedded. It opens the same in a browser or in Inkscape.
- **PNG and JPG:**
  - 150, 300 or 600 dpi. Each choice shows its size in pixels.
  - A choice that is too large for the browser is disabled, and the largest dpi that still fits is offered.
  - The dpi is written into the file, so other programs print it at the right size.
  - JPG has a quality of 70 to 95 % and is always on white.
- **A single sketch:**
  - At 1:1 on a page of its own size.
  - Or "Fit to the project's paper": enlarged or reduced to fill the paper inside 8 mm margins, centred. It is turned when that gives a larger scale. The scale ("Schaal 1:0,25") is printed small in the bottom right corner.
- **Project menu → "Print…"** builds the same PDF and opens it in a new tab in the browser's viewer. If the browser refuses the tab, the PDF is downloaded instead, and the dialog says so. The dialog asks you to print at "Actual size" or 100 %.
- **Project menu → "Classification marking…"**:
  - A level (none, NATO UNCLASSIFIED to COSMIC TOP SECRET) and optional text such as "REL TO NLD".
  - Shown on the sheet and printed in black bold capitals, top and bottom centre of every page.
  - The export dialog shows it and lets you change it.
- **Warnings before exporting:** the dialog says how many symbols break a rule and in which sketches (their orange "!" is left out of exports), how many placeholders are on the pages (they print as placeholders), and how many tasks do not fit the table.

Left out of every export:
- the selection and handles;
- hover cards;
- the "clipped" and "rows left out" marks;
- the cut-off mark of narrow phase columns;
- frame outlines and names (your request, 2026-12-19);
- hidden layers;
- the rule marks.

Kept: layer transparency, and the page sketch under the semi-transparent blocks.

![A planning sheet with the classification marking at the top and bottom](docs/phase8/screenshots/02-marked-sheet.png)

![The export dialog: a sketch fitted to the project's paper, as PDF, with the marking](docs/phase8/screenshots/03-export-dialog.png)

![The fitted sketch as it comes out of the PDF: A3 landscape, the marking, and the scale in the corner](docs/phase8/screenshots/05-fitted-sketch-pdf.png)

Also in `docs/phase8/screenshots/`: the classification dialog (`01-classification.png`) and the print dialog (`04-print-dialog.png`).

## 3. Choices made in this phase

- **One export renderer.** The sheet on screen is HTML. Exports draw it again as one SVG in mm, from the same layout functions as the screen. Sketches use the same SVG renderer as on screen, in an export mode. SVG is the base of all four formats:
  - SVG as it is;
  - PDF through svg2pdf.js;
  - PNG and JPG by drawing the SVG on a canvas.

  An e2e check compares the exported SVG and the PNG with a screenshot of the sheet. The two match: on average 2 of 255 apart, with no block of the page different.
- **The marking's place:**
  - On the planning sheet: in the top and bottom margins, 9 pt bold (grown with the paper, decision 65), and never larger than the margin holds.
  - Where there is no margin or something lies under it (a blank canvas, sketch pages, a whole-page sketch): on a small white box.
  - On narrow pages: it shrinks to 7 pt, then is cut off with "…".
- **The format went to version 2.** The marking is a new field. An older app would call such a file "invalid", so the format version went from 1 to 2 with a migration that changes nothing; it is tested on the frozen version-1 file. An older app now says "made by a newer version". Templates keep their own version 1, because they never carry a marking.
- **Printing opens the tab at the click.** The tab must be opened at the moment of the click, or the browser blocks it as a popup. So the tab opens first with "Making the PDF…", and shows the PDF when it is ready. Edge's viewer opens it under the app's security policy (checked before building).
- **Fonts in the PDF:** only the faces used on the pages are embedded. "Arial" from the libraries is set in Arimo, which has the same widths.

## 4. Changes from the plan

- **A0 at 300 dpi fits.** The plan said it would not. The browser's limits are 16,384 px a side and 268 million pixels, and A0 at 300 dpi is 9,933 × 14,043 px. 600 dpi does not fit. A custom 1500 × 600 mm page fits at most 277 dpi.
- **Frames print without their outline and name** (your request during 8.1). Only the sketch on its white paper is printed.
- **Size:** the PDF code and the TTF fonts add about 3 MB to what is stored for offline use, not the plan's 1.5 MB. The pdf code is 483 kB and the 12 font files 2.5 MB. They load only when exporting. The zip grew from 4.1 to 5.8 MB.
- **Print from a selected frame:** there is no separate button. Print and Export use the frame that is selected as the sketch they offer.

## 5. Test results

Run on 2026-12-19:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **824 of 824 pass** (755 at the end of Phase 7) |
| `npm run e2e` (Edge; offline, launcher, install, all flows, under the security policy) | **384 of 384 pass** (350 at the end of Phase 7) |
| `npm run package` | `out/endstate-0.8.0.zip`, 5.8 MB |
| Zip walk-through: extracted to a clean folder, started with its own launcher on 8765, a fresh browser, then the network off | **11 of 11 pass**, 0 console errors |
| Your printout at "Actual size" | Measured: up to spec |

The walk-through steps were:
1. Check that the zip serves version 0.8.0.
2. Offline, import a version-1 project file.
3. Set the marking "NATO RESTRICTED REL TO NLD".
4. Export the sheet as PDF (420 × 297 mm), SVG (420 mm wide, fonts embedded, the marking twice), PNG at 300 dpi (4961 × 3508 px) and JPG at 150 dpi (density 150).
5. Export a sketch fitted to the paper (one A3 page), and the whole project (3 pages: the sheet, a 120 × 80 mm sketch, the page sketch).
6. Print: a new tab opens with the PDF.

**Speed of large exports** (`PERF_ONLY=export npm run perf`, a blank A0 canvas, this computer):

| Content | PDF | SVG | PNG 150 dpi | JPG 150 dpi |
|---|---|---|---|---|
| 2,000 symbols, lines, areas and drawings | 1.3 s, 492 kB | 0.3 s, 1.6 MB | 1.3 s, 6.6 MB | 0.8 s, 6.0 MB |
| 5,000 of the same mix | 2.4 s, 1.1 MB | 0.5 s, 3.7 MB | 1.5 s, 13.7 MB | 1.5 s, 11.6 MB |
| 2,000 symbols | 1.2 s, 180 kB | 0.3 s, 1.4 MB | 0.9 s, 5.2 MB | 0.9 s, 4.9 MB |

The 2,000-symbol PDF was checked by eye: every symbol is there. It is small because the PDF is compressed and the same kinds repeat.

New end-to-end checks in this phase, on both the dev build and the zip launcher:
- the exported SVG and a 150 dpi PNG compared with a screenshot of the sheet;
- PDF page sizes (A4 and A3 both ways, a custom 1500 × 600 mm page) and that every text is set in an embedded font;
- a whole-project PDF;
- PNG and JPG pixel sizes and dpi read from the files, and too-large choices disabled;
- the warnings for rule breaks and placeholders;
- the marking:
  - set and undone;
  - set from the export dialog;
  - twice in the SVG and on every PDF page;
  - kept through export and import;
- the project file's format version 2;
- Print opening a tab, and downloading when the tab is refused;
- a fitted sketch on A3 with its scale.

**Not tested:**
- opening the PDFs in Adobe Acrobat;
- printing from a browser other than Edge;
- PNG and JPG at 600 dpi on A0. This is refused by design; A1 at 600 dpi was not tried for speed;
- printing from the installed app window (tested in a normal browser tab).

### Known gaps

- **Text wrapping in two renderers.** The sheet on screen and the export are separate renderers. The comparison checks catch differences, but a line in a block could break at another word in a rare case.
- **Very large raster exports** are limited by the browser's canvas. PDF and SVG have no such limit.
- **Phones and tablets** (decision 71): nothing was built for them. New dialogs use flexible widths, so they add no work to the mobile phase.
- **README:** it still says the app is not hosted online. It now runs on workers.dev; that sentence changes when the own address (endstate.tdelta.nl) is live.

## 6. Needed from you

1. ~~Your approval of this report.~~ Given on 2026-12-19. Phase 9 (testing and refinement) then starts with a plan for you to approve.
2. If you can: open one exported PDF in Adobe Acrobat and say whether it looks the same as in Edge. Spike (b) could not test this.
3. Still open from Phase 5, nothing waits for them: on the review page (`npm run compare`), mark Block (25:270501) "same" and judge the new Boundary (25:110100).
4. Before any public release: no trademark, domain or app-store search for "Endstate" has been done yet.
