# src

One folder per module (master prompt §13.1). Each module has a README that says what it owns.
Modules are added as the phases need them (`docs/phase2/plan.md`).

| Module | Owns |
|---|---|
| `shell/` | App frame, hash router, top bar, About, update prompt, design tokens |
| `i18n/` | All UI strings (`en.ts`) and the `t()` helper |
| `model/` | Types and Zod schemas of the stored format, integrity rules, loading, paper, time, ids |
| `project/` | Project factory, undo/redo store, saving, start screen, loading a project |
| `sheet/` | Sheet layout engine (mm), frame geometry, sheet edits as store recipes, the sheet view (blocks, labels, dividers, frames, whole-page sketch) |
| `canvas/` | A sketch opened full-size (its page; drawing comes in Phase 3) |
| `layers/` | Layers and folders of a sketch: tree logic, store recipes, the Layers panel |
| `planning/` | Phases and tasks: store recipes, typed start times, panels |
| `workspace/` | The project workspace: top-bar controls, breadcrumb, panels, zoom, selection, sheet/sketch views |
| `storage/` | IndexedDB (Dexie): save, load, list, delete |
| `export/` | Exports of the sheet and of sketches as pictures and documents (Phase 8): SVG now; PDF, PNG and JPG follow |
| `templates/` | Built-in sheet templates (the planning sheet JSON and the blank canvas) |
| `test/` | Test fixtures only |
