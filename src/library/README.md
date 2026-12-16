# library

Finding, placing and inspecting symbols (Phase 4).

- `SymbolPicker.tsx`: the Symbol library section: identity, the browser below, the picked symbol and its
  size. "Place on sketch" (or a double-click on a tile) switches the `symbol` tool on; every tile can also
  be dragged onto a sketch. The picked symbol, the search text and the open categories are view state in
  the workspace.
- `LibraryBrowser.tsx`: the category tree, the search results, the keyboard and the information card. The
  tree and the search themselves are in `src/symbols/search.ts`.
- `SymbolTile.tsx`: one symbol in the tree or the results, drawn once it comes into view.
- `SymbolInfo.tsx`: official name, code, category, remark, modifiers, fields, page, and whether the drawing
  was checked. Used in the card (hover or keyboard focus) and in "About this symbol".
- `SymbolDetails.tsx`: the Symbol details section for the selected symbols: name, code, size, the rules
  a symbol breaks, and rotation for the four codes that may rotate (decision 31).
- `SymbolPreview.tsx`: one symbol, fitted in a tile.

Placing itself is in `src/canvas/SymbolPlacer.tsx`. Drag and drop does not work by touch; "Place on
sketch" does. The symbols come from the official code list, never from a drawing library. Codes without a
checked drawing can be placed and give the "Symbol not available" box (decision 12).
