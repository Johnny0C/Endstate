# src

One folder per module (master prompt §13.1). Each module has a README that says what it owns.
Modules are added as the phases need them (`docs/phase2/plan.md`).

| Module | Owns |
|---|---|
| `shell/` | App frame, hash router, top bar, About, update prompt, design tokens |
| `i18n/` | All UI strings (`en.ts`) and the `t()` helper |
| `model/` | Types and Zod schemas of the stored format, integrity rules, loading, paper, time, ids |
| `project/` | Project factory, undo/redo store, saving, start screen, project page |
| `storage/` | IndexedDB (Dexie): save, load, list, delete |
| `templates/` | Built-in sheet templates (the planning sheet JSON and the blank canvas) |
| `test/` | Test fixtures only |
