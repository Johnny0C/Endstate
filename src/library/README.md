# library

Finding, placing and inspecting symbols (Phase 4).

- `SymbolPicker.tsx`: the Symbol library section: identity, the browser below, the picked symbol, its
  size and its fields. "Place on sketch" (or a double-click on a tile) switches the `symbol` tool on; every tile can also
  be dragged onto a sketch. The picked symbol, the search text and the open categories are view state in
  the workspace.
- `LibraryBrowser.tsx`: the category tree, the search results, the keyboard and the information card. The
  tree and the search themselves are in `src/symbols/search.ts`.
  Also used by the Tactical graphics panel (`src/graphics`), with `kind="graphics"`.
- `SymbolTile.tsx`: one symbol in the tree or the results, drawn once it comes into view.
- `SymbolInfo.tsx`: official name, code, category, remark, modifiers, fields, page, and whether the drawing
  was checked. Used in the card (hover or keyboard focus) and in "About this symbol".
- `SymbolForm.tsx` (stage 4.5): the builder, for the new symbol and for selected ones. It offers only what
  the standard allows, marks fields that are kept but not drawn, and does not apply a wrong text.
  `shared.ts`: what several symbols have in common, pure.
- `SymbolDetails.tsx`: the Symbol details section for the selected symbols: name, code, preview, size, the
  rules a symbol breaks, the form, and changing them to the symbol picked in the library.
- `Favorites.tsx` (stage 4.6): the list of favourites (pick, place, rename, reorder, delete) and "Save as
  favourite", also used in Symbol details for one placed symbol, and for lines and areas (`src/graphics`). One that the standard does not allow, or that is damaged, says why and cannot be picked.
  `useFavorites.ts` reads them from browser storage again whenever they change, also in another tab.
- `useSymbolCard.tsx`: the card over a placed symbol, line or area (decision 41), used by `canvas/SketchCanvas.tsx`.
- `SymbolPreview.tsx`: one symbol, fitted in a tile.

Placing itself is in `src/canvas/SymbolPlacer.tsx`. Drag and drop does not work by touch; "Place on
sketch" does. The symbols come from the official code list, never from a drawing library. Codes without a
checked drawing can be placed and give the "Symbol not available" box (decision 12).
