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
  the full-size view and in frames and the whole-page sketch on the sheet. Memoised per sketch and
  per object.
- `SymbolShape.tsx`: a symbol (stage 4.2). `sizeMm` is the standard's basic size L, and the symbol's
  true point is at x, y. Also the placeholder and the mark on a symbol that breaks a rule.
  `SymbolGraphic` draws one without a sketch, for previews.
- `GraphicShape.tsx`: a line or area of the standard (stage 5.2), from its points in mm; `labelMm` sets the size of
  its texts and marks. The same placeholder and mark as a symbol.
- `SketchCanvas.tsx`: a sketch's content with the editors on top, used full-size and in place on the
  sheet (stage 3.6). With a drawing tool it always takes the pointer; with the Select tool only when
  it is the sketch being edited (`active`), otherwise it is a static picture. When another sketch
  takes over, a shape in progress is dropped; a text being typed is kept.
- `SketchPage.tsx`: the sketch opened full-size: its white page at its own size in mm, around a
  `SketchCanvas`.
- `geometry.ts` also has `screenToSketch`: the one mapping from screen pixels to a sketch's mm.
- `geometry.ts`, `tools.ts`: the drawing tools (stage 3.2) as pure functions: Ramer–Douglas–Peucker
  simplification (0.2 mm), Shift constraints (45° lines, squares, circles), and the stored object each
  tool makes (line, arrow = line with a filled end, polyline, rect, circle/ellipse = ellipse, polygon,
  filled area = filled polygon, freehand, text). Drags shorter than 3 screen px make nothing.
- `objectOps.ts`: object recipes. New objects go on top of the active layer, or the base level;
  a hidden or locked active layer refuses drawing. `addObjects`, `replaceObjects` (keeps the z-order),
  `deleteObjects` (also from the layer's `objectIds`).
- `selection.ts` (stage 3.3, pure): what can be selected (shown, unlocked, on the base level or a
  visible, unlocked layer), geometric boxes (line width not included), the marquee (objects wholly
  inside), moving, the resize maths per shape, and duplicates (+5 mm, new ids).
  - Resizing scales around the opposite corner or edge, never flips, never below 1 mm. A flat side
    (a straight horizontal or vertical line) keeps its size. Line widths and arrowheads keep their
    size. Text scales its font by √(sx·sy) and its box width by sx; a text-only selection always
    keeps proportions (corner handles only).
  - Turned drawings: `objectBounds` gives the upright box around the turned shape (marquee, several
    together); `frameOf` gives the box along its own sides, with its angle (selection box, handles).
    `resizeInFrame` resizes one object along its own sides. Several with a turned rectangle, ellipse or
    text among them keep their proportions.
- `turn.ts` (decision 52, pure): turning drawings. Rectangles, ellipses and texts store their angle; lines,
  freehand and polygons turn their points. A text's stored x, y is its turning point, so it moves along.
- `SelectionEditor.tsx`: the Select tool's overlay. Hit testing by the browser on an invisible copy
  of each selectable object, in draw order (topmost wins; thin lines get 8 px of slack; unfilled
  shapes are picked by their outline). Moving uses the drag layer: `SketchSvg` moves the
  `lifted` objects to an SVG of their own on top, and `setLift` sets a transform on that SVG and on the
  selection box, with no re-render (not CSS variables on a parent: every symbol part would inherit them); the move is one commit on release, back in the old z-order.
  The hit shapes are hidden (not painted), memoised, and kept as they were during a resize. Resizing previews through the store and ends as one gesture. Keys: arrows
  (1 mm, Shift 10 mm, one undo step per press), Ctrl+A, Ctrl+D, Delete/Backspace, Esc.
- `symbolBox.ts` (stage 4.3): the box around everything a symbol draws, labels included, from the symbol
  engine, one per object. Until the engine is loaded: a square of the basic size.
- `SymbolPlacer.tsx` (stage 4.3): the `symbol` tool. The symbol picked in `src/library` follows the pointer;
  a click places it with its true point there, on the active layer; also by drag and drop.
- Symbols in `selection.ts`: picked anywhere in their box, moved and duplicated like drawings, resized only
  evenly, by √(sx·sy), from 2 to 500 mm.
- `styling.ts`: styling (stage 3.4) as pure functions. `summarize` gives the Properties panel one
  common value per field, or 'mixed'; `applyStyle` changes one object and ignores what does not apply
  to it. A line keeps its stroke and a closed shape keeps a border or a fill, so nothing becomes
  invisible. The style for new objects uses the same code on a sample of what the tool makes.
- `textBox.ts`: the text background box. A "snug" box is as wide as its text and follows every change
  of text, font or size; a box with its own width wraps the text. Only the width is stored: a box is
  snug when its width is the one its text needs. The letters stay in place when a box comes or goes.
- `TextEditBox.tsx`: typing in place, for new and existing text (double-click, or Enter with one text
  selected). Ctrl+Enter or leaving the box finishes as one undo step, Esc cancels, an emptied text is
  deleted. The scene leaves the object out meanwhile.
- `SketchEditor.tsx`: pointer handling over the page. The shape in progress is a local preview drawn
  with the same renderer; the finished shape is one `commit` (one undo step).

- `attach.ts` (stage 9.6): a symbol attached to an attack arrow, pure. It stores where it stands along the
  arrow (`t`, 0 at the tip to 1 at the rear) and beside it (`offset`, mm); its x and y stay what is drawn.
  `replaceObjects` moves it with every change of the arrow, in the same undo step.

Fonts for text annotations (master prompt §6.6): Roboto, Open Sans and Arimo (shown as Arial, its
metric-compatible stand-in), regular, bold and both italics, bundled through `@fontsource`.

The selection is view state in the workspace (never stored, never undoable), cleared when the
view changes; ids that are gone or no longer selectable are dropped.

Text baselines use the font's own ascent and descent (`fontBox` in `measure.ts`), as CSS places text
in a line box; the exports match the screen (Phase 8).
