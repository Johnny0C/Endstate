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
  Invalid data is refused and reported, never repaired.
- `paper.ts`: ISO A0–A6, orientation, custom size check (10–5080 mm).
- `time.ts`: ISO 8601 with the Europe/Amsterdam offset; display as `dd-mm-yyyy 1700`.
- `ids.ts`: UUIDv7.

Not checked yet: whether SIDC codes exist in the APP-6(E) code list (Phase 4) and tactical-graphic
point counts (Phase 5). Only the digit format is checked now.
