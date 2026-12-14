# Spike (d): SVG scene performance, findings

Date: 2026-12-14. Microsoft Edge, headless, driven by `playwright-core` 1.66.0, viewport 1600×900. `milsymbol` 3.0.6.

## How to reproduce

```
cd spikes/d-perf && npm ci && npm run bench   # summary lines; details in out/results.json
```

To try it by hand, open `bench.html?n=2000` (or `5000` or `10000`) in Edge or Chrome:
- wheel: zoom
- Space + drag: pan
- click: select
- drag on an empty spot: marquee selection
- drag a selection: move it

The frame rate is shown in the top bar.

## The scene

- **Size and objects:** an A0 landscape page (1189 × 841 mm) holding N mixed objects:
  - 50% APP-6(E) Ver 1 symbols (48 distinct ones, each drawn once into `<defs>` and placed with `<use>`)
  - 20% polylines, some dashed
  - 15% semi-transparent polygons
  - 15% text labels
- **Model:** objects live in a plain data model (position and bounding box), and the SVG mirrors it.
- **Selection:** a click uses the browser's own hit test, so the topmost object wins. Marquee selection scans the model's bounding boxes.

Two ways of handling pan, zoom and drag were compared:

| | Simple | Optimised |
|---|---|---|
| Pan/zoom | Change the viewport transform every frame, so all objects are redrawn | During the gesture, only a CSS (GPU) transform on the `<svg>` changes; the view is redrawn sharply once on release ("commit") |
| Drag | Write a new position to every selected object every frame | Lift the selected objects into a separate drag layer, move that layer with a CSS transform, and put the objects back on drop (z-order kept) |

## Results (frames per second; 60 = smooth)

| Scenario | 2,000 | 5,000 | 10,000 |
|---|---|---|---|
| Build and first paint | 0.2 s | 0.2 s | 0.4 s |
| Pan, simple | 57 | 35 | 25 |
| Pan, optimised (commit time on release) | **60** (33 ms) | 46 (63 ms) | 24 (109 ms) |
| Zoom, simple | 59 | 17 | 11 |
| Zoom, optimised (commit time on release) | **58** (33 ms) | **58** (50 ms) | 34 (128 ms) |
| Click hit test (per click) | 0.2 ms | 0.6 ms | 1.0 ms |
| Marquee select of the whole page | 6 ms | 14 ms | 32 ms |
| Drag 10% of the objects, simple / drag layer | 60 / **59** | 58 / **60** | 28 / 41 |
| Drag all objects, simple / drag layer | 49 / **60** | 28 / **60** | 14 / **56** |
| Drag 1 object, simple / drag layer | 60 / **60** | 58 / **60** | 32 / 38 |
| Real mouse drag through pointer events | works | works | works |

The drag layer has a one-off cost when a drag starts ("lift") and ends ("drop"). It is under 0.1 s for small selections, and 0.3 to 0.35 s when all 10,000 objects are dragged at once.

## Conclusions

1. **An SVG scene meets the requirement.** At 2,000 objects every interaction runs at about 60 fps. With the two optimisations, 5,000 objects stay smooth for zoom and drag, and pan runs at about 46 fps.
2. **10,000 objects is the practical limit in this test.** It still works, but panning (about 24 fps) and zooming (about 34 fps) are visibly less smooth. A real operational sketch is unlikely to come near this number (the master prompt asks for "complex sketches", and the target was 2,000+).
3. **Build the two optimisations in from the start:** GPU-transform gestures with a commit on release, and a drag layer. Also draw each distinct symbol once and reuse it with `<use>`. Click hit testing and marquee selection are fast enough without a spatial index up to 10,000 objects.
4. **Konva (canvas) is not needed** for the target size. SVG keeps the advantages the design relies on: direct SVG and PDF export (spike b), crisp printing, and text that can be selected. Konva stays the fallback if real projects ever exceed about 5,000 objects per sketch. Another option at that point is to hide layers or cull objects outside the view.
5. In the React app, these hot paths (gestures and dragging) must bypass React re-rendering. React only renders the model after a commit or drop, and the per-frame updates go straight to the DOM, as in this spike.

## Not tested yet

- **Real hardware with a GPU in a visible window.** Headless Edge may rasterise in software, which would make all figures pessimistic; the fact that the GPU pan at 10,000 didn't improve points that way. Check by opening `bench.html?n=5000` by hand on a typical target laptop.
- Very complex individual objects (long freehand paths, large mil-sym-ts multipoint graphics with many labels).
- Memory use over a long session, and undo/redo with Immer patches at this scale (Phase 3).
- Firefox and Safari.
