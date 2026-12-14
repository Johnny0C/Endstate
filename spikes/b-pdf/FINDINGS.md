# Spike (b): vector PDF export at true paper size, findings

Date: 2026-12-14. Tools: `jspdf` 4.2.1 + `svg2pdf.js` 2.9.0 (both MIT), run inside Microsoft Edge through `playwright-core` 1.66.0. Fonts: Roboto, Open Sans and Arimo TTF files from `@expo-google-fonts` (OFL-1.1).
At the owner's request (2026-12-14), the spike also tested **all ISO 216 A sizes and custom page sizes**, not only A4 and A3.

## How to reproduce

```
cd spikes/b-pdf && npm ci && npm run pdf
cd ../.. && tools/app6_oracle/.venv/Scripts/python -I spikes/b-pdf/verify.py spikes/b-pdf/out
```

`run.mjs` builds the test scene (`scene.mjs`) and writes `out/*.pdf` with a manifest. `verify.py` checks every page independently with pdfplumber, and renders a few pages to PNG.

**The test scene contains:**
- a true-scale 10 mm grid and a 100 mm ruler across the whole page
- text in Roboto Bold, Open Sans and Arimo Italic
- solid, dashed, dotted and semi-transparent lines, a transparent filled polygon, an ellipse and an arrow
- four APP-6(E) Ver 1 milsymbol symbols with amplifiers
- a mil-sym-ts boundary, phase line and assembly area, with labels

## Results

| Check | Result |
|---|---|
| ISO 216 A0 to A6, portrait and landscape (14 PDFs) | **All exact.** Page size equals mm × 72/25.4 within 0.01 pt, and the orientation is correct. |
| Custom sizes: 25.4×12.7, 100×100, 500×250, 1000×707, 1189×5000, 5080×5080 mm | **All exact.** |
| Custom 6000×1000 mm | jsPDF **silently cuts the page to 5080 mm** and only logs a warning, so the app must stop this itself (see below). |
| Several pages with different sizes in one PDF (A3 landscape + A4 portrait + 500×250) | Each page keeps its own exact size and orientation. |
| Vector only | No raster images on any page. Lines, symbols and graphics are PDF vector paths. |
| Text | It can be selected and searched, including the rotated phase-line labels. |
| Fonts | Only the three bundled families are used, all **embedded** (cut down to the characters used). |
| Transparency, dash and dot patterns, round caps | Rendered (checked visually in A4, A6 and 500×250 renders). |
| File size and speed | About 123 KB per page, and 100 to 300 ms per PDF (the first one is slowest). |

## Problems found, and the fixes the app needs

1. **Arial maps to non-embedded Helvetica.**
   - milsymbol and mil-sym-ts both write `font-family="Arial"`.
   - svg2pdf maps "arial" to the built-in, non-embedded Helvetica, even when a font with that name is registered.
   - The fix (in `run.mjs`): the exporter rewrites Arial to **Arimo** (metric-compatible and bundled) before converting. After that, every font is embedded.
2. **Underline is ignored.** svg2pdf drops `text-decoration="underline"`. The text-annotation export must draw underlines as lines; the scene includes a working example.
3. **The page-size limit.**
   - The PDF format caps a page at 14,400 pt (200 in = **5080 mm**) per side.
   - The smallest page tested was 25.4 × 12.7 mm.
   - The custom-size input should accept roughly 10 to 5080 mm per side, and refuse anything outside that with a clear message rather than letting jsPDF cut it silently.
4. **Placing the symbol SVGs.**
   - milsymbol's SVG has a viewBox that doesn't start at 0,0. Wrapping it in a new viewBox cuts the symbol off; the fix is to keep its own viewBox and only set its position and size.
   - mil-sym-ts multipoint output needs a fixed pixels-per-mm scale, which sets line width and label size. 1000 px per 300 mm looks right.
   - Both are now handled in `scene.mjs`, and the real `SymbolEngine` must do the same.

## What custom sizing means for scope

- The master prompt (section 4.2) asks for A4 and A3, portrait and landscape.
- Technically, **any ISO 216 size and any custom size up to 5080 × 5080 mm costs nothing extra**: the same code path produces exact results.
- Suggested UI: the new-document dialog keeps A4 and A3 at the top, then offers the other ISO 216 sizes (A0 to A6; the B series works the same way) and "Custom (mm)" with width and height fields.
- This is a scope addition, so the owner must confirm it before it becomes a requirement. Once confirmed, record it in CLAUDE.md section 3.
- Large sizes (A0, A1 and custom) affect browser **printing**, which can't guarantee scale (CLAUDE.md decision 8). PDF export is the supported route for them.

## Not tested yet

- **A physical print:** printing `out/A4-portrait.pdf` and `out/A3-landscape.pdf` at "Actual size / 100 %" and measuring the 100 mm ruler. This needs the owner's printer.
- Opening the files in Adobe Acrobat (only pdfplumber/pdfium and Edge rendering were used).
- Whether the APP-6 symbols drawn in the PDF match the standard's drawings; that is part of the Phase 4 visual check. The milsymbol "STOR" icon text sits tight in its frame here as well as in the browser.
- Export of the full planning sheet. The multi-page mechanism works; the layout itself doesn't exist yet.
- Exporting very large scenes (thousands of objects); this belongs with spike (d).
