# model

The stored format, as TypeScript types and Zod schemas (`docs/phase1/data-model.md` §3–9). No UI.

- `schema.ts`: Zod schemas for every entity, including the ones later phases fill in (objects,
  phases, tasks, timeline, project templates), so the stored format is fixed now. Types are derived
  from the schemas. Objects are strict: unknown keys are refused, not dropped.
- `integrity.ts`: cross-entity rules checked on every load: unique ids, references, frame = sketch
  size (1:1), page sketch = paper size, at most 10 layers per sketch (folders don't count),
  layer/object consistency, end not before start.
- `template.ts`: sheet template schema and the rules of `sheet-template.md` §5. Every message names
  the rule and the node id.
- `load.ts`: `parseProject`: version check (newer is refused), migrations, then validation.
  Invalid data is refused and reported, never repaired. `parseTemplate` does the same for project
  templates, with migrations of their own (stage 7.5).
- `salvage.ts` (stage 7.4): for a project that fails the checks, leaves out the parts that fail so the
  rest can be shown read-only. Never stored or exported.
- `zodConfig.ts` (stage 7.6): runs Zod without generated code (`jitless`), because the host's CSP
  forbids `new Function`. Imported first in `main.tsx`.
- `paper.ts`: ISO A0–A6, orientation, custom size check (10–5080 mm).
- `time.ts`: ISO 8601 with the Europe/Amsterdam offset; display as `dd-mm-yyyy 1700`.
- `ids.ts`: UUIDv7.

Only the digit format of SIDC codes is checked here. Whether a symbol is allowed by APP-6(E) is checked in
`src/symbols/validate.ts`: it marks a symbol and never stops a project from loading. Not checked yet:
tactical-graphic point counts (Phase 5).
