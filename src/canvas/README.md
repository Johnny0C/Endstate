# canvas

A sketch opened full-size.

- `SketchPage.tsx`: the sketch's white page at its own size in mm (a frame's size, or the paper
  size for a whole-page sketch), with an empty SVG scene whose units are mm. Fit and the zoom
  presets come from the workspace. Drawing, selection and pan/wheel zoom on the scene come in
  Phase 3 (spike d: SVG scene with our own selection and transform layer).
