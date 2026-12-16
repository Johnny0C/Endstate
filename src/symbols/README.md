# symbols

APP-6(E) Ver 1 symbols: codes, rules and drawings (Phase 4).

- `codelist.ts`: the types of `data/app6e-v1/codelist.json` and `loadCodeList()`, which loads it on
  demand as its own file and indexes it. It is the only source of which codes exist.
- `sidc.ts`: the stored fields to the 30-digit code and back. Version, reserved and geographical digits
  that the app cannot store are refused, not dropped.
- `validate.ts`: pure rules. `allowed*()` gives the choices to offer, `validateSymbol()` lists every
  problem, `fitToEntity()` moves a configuration to another base symbol and reports what was dropped,
  `changeConfig()` does that after one field was changed, `normalizeText()` adds missing capitals,
  `invalidSymbols()` finds the invalid symbols in a project without changing it.

- `engine.ts`: `createSymbolEngine()` turns a configuration into a drawing or the "Symbol not
  available" placeholder (decision 12), cached, with the rules it breaks. `undrawn()` lists the used
  fields that the drawing leaves out; the app must tell the user about them. Libraries sit behind
  `SymbolRenderer`; the code list says which one draws a code.
- `pointFields.ts` + `data/app6e-v1/point-fields.json` (stage 4.3b): the text fields of the single control
  measures: which ones a symbol has and where, from its own template in the standard. The app draws these
  texts; the library only draws Q (the direction arrow). N ("ENY") follows the identity. Texts inside a
  symbol shrink to fit. `textWidth.ts`: text widths without a browser.
- `graphics.ts` + `data/app6e-v1/graphics.json` (stage 5.1): the lines and areas of set 25: how many points each
  has and what every point does, and the texts of its template. `validateGraphic()` in `validate.ts` checks them.
- Drawing them (stage 5.2), in drawing units with a label of 10 high (`graphicUnits.ts`):
  - `graphicEngine.ts`: `createGraphicEngine()`, a drawing or the placeholder, cached by shape, so moving costs
    nothing. `useGraphicEngine.ts` loads it with the library when a sketch has a line or area.
  - `graphicShapes.ts`: the lines; which ones are ours and which the library's. `graphicLabels.ts`: the texts at the
    places of the template. `graphicRenderer.ts`: both together, with gaps, hatching and colours.
  - `graphicGeometry.ts`: plane geometry, pure. `graphicSamples.ts`: example points for each kind.
  - `graphicLibrary.ts`: loads mil-sym-ts. We use only its numbers (polylines) and a few small pictures.
- `milsymbolRenderer.ts`: milsymbol (single symbols), with its APP-6 setting and the Arimo font.
  Three renderers: `milsymbolRenderer` (icons at the standard's size), `ownRenderer` (our own drawings) and
  `uncorrectedRenderer` (the library as it is, only for the comparison).
- `corrections.ts`: what those two change, from `data/app6e-v1/icon-fit.json` (measured, decision 36) and
  `own-drawings.json` (decision 35). Only the main icon changes, never the frame, modifiers or labels.
  Drawings marked `refines` (decision 37) replace a library drawing that stays in use until ours is approved.
- `search.ts` (stage 4.4): the category tree and the search over the code list, pure. It also
  understands the NATO abbreviations in `data/aap15/search.json` (made by `tools/aap15/`).
- `describe.ts` (stage 4.5): a symbol's own values in words, for the card over a placed symbol.
- `svgParts.ts`: the library's SVG as plain data, through an allow-list. Anything unknown throws, and
  the symbol becomes a placeholder.
- `useSymbolEngine.ts`: loads the code list and the library once, when the first symbol is shown.

The drawing on a sketch is `src/canvas/SymbolShape.tsx`, and `GraphicShape.tsx` for lines and areas.

What is and is not enforced, with sources: `docs/phase4/validation-rules.md`, and `docs/phase5/graphics-rules.md` for lines and areas. Never use a library's
`isValid()` as validation.
