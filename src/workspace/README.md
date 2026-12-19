# workspace

The project screen around the sheet (wireframe screen 1) or around one sketch opened full-size
(wireframe screen 2, `#/project/:id/sketch/:sketchId`).

- `Workspace.tsx`: holds the project store and saving; puts the title, paper, save status,
  Undo/Redo, zoom and the Project menu into the top bar; lays out the panels and the canvas.
  Both views share one store (the route keeps the same `ProjectScreen`), so undo history carries
  across them. In a sketch of a planning sheet the top bar shows a breadcrumb (← Sheet, title ›
  sketch) and the sketch's size instead of the title field. A blank canvas opens on its sheet view
  (the page with its page sketch and frames, decision 21), like a planning sheet. Switching views resets zoom
  to Fit; the sketch view selects its sketch, and back on the sheet the frame that was open is
  selected. A sketch link that no longer exists shows a note with the way back.
  It also keeps which sketch is being edited in place on the sheet (stage 3.6), the tool, the style
  for new objects and the selected objects, for both views.
  Selection, zoom and panel state are view state: not in the project, not undoable. Which panels
  are collapsed is remembered in this browser (`localStorage`). Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z
  work outside text fields (also on a drop-down, slider or colour picker).
- `Panels.tsx`: left (the drawing tools, with the sketch being edited in place; sketch list: select, open, rename, delete with confirmation, a "clipped"
  tag; "+ New sketch" adds a frame and its sketch; "+ Whole-page sketch" / "Remove whole-page
  sketch" (with confirmation) on a planning sheet; Phases and Tasks: `src/planning/`;
  Symbol library: `src/library/`), right (Properties of the selection: block size
  and label renames, sketch name and size, frame position and size in mm with the clipped warning,
  Edit on the sheet, Open full-size, Duplicate sketch; Layers: `src/layers/`; Symbol details: `src/library/`). There is no bottom panel (decision 60).
  In a sketch view the left panel is Tools (Phase 3) and Symbol library (`src/library/`), and Properties
  shows the style of the selected objects, or of new objects while a drawing tool is picked
  (`src/drawing/ObjectStyle.tsx`, `StyleFields.tsx`; presets and defaults in `presets.ts`).
- `ProjectMenu.tsx`: Rename project (focuses the title; left out where there is no title field),
  Export project file, Save as template, Back to projects.
- `ExportDialog.tsx` (stage 7.2): exports the project as a `.endstate` file, optionally with a password
  (asked twice; a forgotten one cannot be recovered, decision 62).
- `SaveTemplateDialog.tsx` (stage 7.5): saves the project's structure as a template under a name.
- Save now and Ctrl+S (stage 7.3) are in the top bar, next to the save status.
- `zoom.ts`: Fit, presets 25–400%, and any level from 10% to 800% set with the wheel (decision 26);
  100% is real size at 96 dpi.
- `useViewport.ts`: the wheel zooms around the pointer; during a burst only a CSS (GPU) transform on
  the stage changes, and the real zoom is set when the wheel stops, with the scroll corrected so the
  same page point stays under the pointer (spike d). Space + drag or the middle button pans by
  scrolling, captured before the sheet's own handlers so a pan never moves a frame.
