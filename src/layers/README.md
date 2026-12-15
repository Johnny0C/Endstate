# layers

Layers and folders of a sketch (plan 3, stage 3.5; data model §4; decisions 2, 18, 25, 27).

- `tree.ts`: reading the tree and working out places, as pure functions: the rows shown, where a new
  node goes (on top inside the picked folder, above the active layer, or on top), one step up or down
  (into and out of expanded folders, past collapsed ones), and where a drop lands.
- `ops.ts`: store recipes, one undo step each: add, change settings, move, duplicate a layer (objects
  copied in place with new ids), delete with everything inside, move objects to a layer. The limit of
  10 layers is checked in the recipes; a refused change makes no undo step.
- `LayersPanel.tsx`: the panel. Picking a layer makes it active (new objects go there); picking a
  folder only selects it for the buttons. The base level is the bottom row: always there, without
  settings. Which row is picked is view state; expanding a folder is stored, so it is undoable.
  Keys on a row: ↑ ↓ focus, Alt+↑ ↓ move, ← → collapse/expand, F2 rename, Delete (asks first).
  `data-own-keys` on the panel keeps these keys from also moving or deleting the selected objects.
- `icons.tsx`: interface icons, not APP-6 symbols.

The workspace keeps the active layer per sketch. Drag and drop is HTML drag and drop, which does not
work by touch; the Move up and Move down buttons do.
