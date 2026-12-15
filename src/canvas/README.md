# canvas

Sketches: how they are drawn, and (from stage 3.2) how they are drawn on.

- `render.ts`: pure functions for drawing a sketch, unit-tested.
  - Draw order: the base level (objects without a layer, in `Sketch.objects` order), then layers
    from the bottom of the tree up. A layer is drawn only if it and all its folders are visible,
    with its opacity. Hidden objects are left out.
  - Colours: `#RRGGBBAA` is split into a colour and an opacity (safer for PDF in Phase 8).
  - Dash patterns scale with the line width; dotted lines use round caps.
  - Arrowheads (open or filled) grow with the line; the line is pulled back under a filled head.
  - Text layout: size in pt, line height 1.2, wrapping inside a box (1 mm padding), or only at typed
    line breaks without one.
- `measure.ts`: text widths with the bundled fonts on a canvas. It asks the browser to load a font it
  measures, and `useFontsVersion()` re-renders when fonts finish loading.
- `SketchScene.tsx`: the one renderer (plan 3, choice 1): a sketch's objects as SVG in its mm. Used in
  the full-size view and in frames and the whole-page sketch on the sheet. Memoised per sketch.
  Symbols (Phase 4) and tactical graphics (Phase 5) are not drawn yet.
- `SketchPage.tsx`: the sketch opened full-size: its white page at its own size in mm, with its
  content, and the editor on top when a drawing tool is picked.
- `geometry.ts`, `tools.ts`: the drawing tools (stage 3.2) as pure functions: Ramer–Douglas–Peucker
  simplification (0.2 mm), Shift constraints (45° lines, squares, circles), and the stored object each
  tool makes (line, arrow = line with a filled end, polyline, rect, circle/ellipse = ellipse, polygon,
  filled area = filled polygon, freehand, text). Drags shorter than 3 screen px make nothing.
- `objectOps.ts`: object recipes. New objects go on top of the active layer, or the base level;
  a hidden or locked active layer refuses drawing.
- `SketchEditor.tsx`: pointer handling over the page. The shape in progress is a local preview drawn
  with the same renderer; the finished shape is one `commit` (one undo step).

Fonts for text annotations (master prompt §6.6): Roboto, Open Sans and Arimo (shown as Arial, its
metric-compatible stand-in), regular, bold and both italics, bundled through `@fontsource`.

Not yet: selection and editing (3.3), styling and text editing (3.4), layers
(3.5), editing in place on the sheet (3.6). Text position uses a typical ascent (0.8 em) and must be
checked against the PDF in Phase 8.
