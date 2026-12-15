# symbols

APP-6(E) Ver 1 symbols: codes, rules and drawings (Phase 4).

- `codelist.ts`: the types of `data/app6e-v1/codelist.json` and `loadCodeList()`, which loads it on
  demand as its own file and indexes it. It is the only source of which codes exist.
- `sidc.ts`: the stored fields to the 30-digit code and back. Version, reserved and geographical digits
  that the app cannot store are refused, not dropped.
- `validate.ts`: pure rules. `allowed*()` gives the choices to offer, `validateSymbol()` lists every
  problem, `fitToEntity()` moves a configuration to another base symbol and reports what was dropped,
  `invalidSymbols()` finds the invalid symbols in a project without changing it.

- `engine.ts`: `createSymbolEngine()` turns a configuration into a drawing or the "Symbol not
  available" placeholder (decision 12), cached, with the rules it breaks. `undrawn()` lists the used
  fields that the drawing leaves out; the app must tell the user about them. Libraries sit behind
  `SymbolRenderer`; the code list says which one draws a code.
- `milsymbolRenderer.ts`: milsymbol (single symbols), with its APP-6 setting and the Arimo font.
  Three renderers: `milsymbolRenderer` (icons at the standard's size), `ownRenderer` (our own drawings) and
  `uncorrectedRenderer` (the library as it is, only for the comparison).
- `corrections.ts`: what those two change, from `data/app6e-v1/icon-fit.json` (measured, decision 36) and
  `own-drawings.json` (decision 35). Only the main icon changes, never the frame, modifiers or labels.
- `svgParts.ts`: the library's SVG as plain data, through an allow-list. Anything unknown throws, and
  the symbol becomes a placeholder.
- `useSymbolEngine.ts`: loads the code list and the library once, when the first symbol is shown.

The drawing on a sketch is `src/canvas/SymbolShape.tsx`.

What is and is not enforced, with sources: `docs/phase4/validation-rules.md`. Never use a library's
`isValid()` as validation.
