# symbols

APP-6(E) Ver 1 symbols: codes and rules (Phase 4). No drawing yet: that is stage 4.2.

- `codelist.ts`: the types of `data/app6e-v1/codelist.json` and `loadCodeList()`, which loads it on
  demand as its own file and indexes it. It is the only source of which codes exist.
- `sidc.ts`: the stored fields to the 30-digit code and back. Version, reserved and geographical digits
  that the app cannot store are refused, not dropped.
- `validate.ts`: pure rules. `allowed*()` gives the choices to offer, `validateSymbol()` lists every
  problem, `fitToEntity()` moves a configuration to another base symbol and reports what was dropped,
  `invalidSymbols()` finds the invalid symbols in a project without changing it.

What is and is not enforced, with sources: `docs/phase4/validation-rules.md`. Never use a library's
`isValid()` as validation.
