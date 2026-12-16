# library

Finding, placing and inspecting symbols (Phase 4).

- `SymbolPicker.tsx`: the Symbol library section (stage 4.3): symbol set, symbol, identity, size and a
  preview tile. "Place on sketch" switches the `symbol` tool on; the tile can also be dragged onto a
  sketch. The picked symbol is view state in the workspace. Stage 4.4 replaces the list with the
  category tree, search and tiles.
- `SymbolDetails.tsx`: the Symbol details section for the selected symbols: name, code, size, the rules
  a symbol breaks, and rotation for the four codes that may rotate (decision 31).
- `SymbolPreview.tsx`: one symbol, fitted in a tile.

Placing itself is in `src/canvas/SymbolPlacer.tsx`. Drag and drop does not work by touch; "Place on
sketch" does. The symbols come from the official code list, never from a drawing library. Codes without a
checked drawing can be placed and give the "Symbol not available" box (decision 12).
