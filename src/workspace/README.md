# workspace

The project screen around the sheet (wireframe screen 1).

- `Workspace.tsx`: holds the project store and saving; puts the title, paper, save status,
  Undo/Redo, zoom and the Project menu into the top bar; lays out the panels and the canvas.
  Selection, zoom and panel state are view state: not in the project, not undoable. Which panels
  are collapsed is remembered in this browser (`localStorage`). Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z
  work outside text fields.
- `Panels.tsx`: left (sketch list: select, rename, delete with confirmation; Phases, Tasks and the
  Symbol library name the phase that builds them), right (Properties of the selection: block size
  and label renames, sketch name and size, frame position and size in mm; Layers: "n of 10" and the
  base-level object count; Symbol details: Phase 4), bottom (Timeline editor: Phase 6).
- `ProjectMenu.tsx`: Rename project (focuses the title), Back to projects.
- `zoom.ts`: Fit and presets 25–400%; 100% is real size at 96 dpi. Free pan and wheel zoom come in
  Phase 3.
