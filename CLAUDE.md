# NATO Operational Sketch Tool: project memory

Read this file first in every session.

## 1. Source of truth

- `docs/master-prompt.md` is the product requirements specification, unchanged from the owner's original.
- This file records decisions made AFTER the master prompt. Where they differ, this file wins, and each difference is listed in section 3.
- Never silently change scope. If a requirement cannot be met as written, explain why and propose the closest alternative BEFORE changing anything.
- `docs/sketch.pdf` is the owner's rough interface sketch (conceptual, not pixel-exact).
- `docs/provenance.md` records where the reference material came from and its checksum.

## 2. Current status

- **Phase 0 (feasibility spikes) only.** Write NO application code until the owner approves the Phase 0 report.
- Deliverable of Phase 0: `PHASE0_REPORT.md`, then STOP and wait for approval.
- Spikes:
  - (a) Symbol source: parse the APP-6(E) Annex A tables into a local test oracle (Python, in `tools/`). Run every in-scope code through `milsymbol` and `mil-sym-ts`. Report coverage and mismatches.
  - (b) Vector PDF export at true A3 and A4 size, portrait and landscape, from an SVG scene (`jsPDF` + `svg2pdf.js` or equivalent). Verify page dimensions.
  - (c) PWA offline install: service worker, install prompt, works with the network off.
  - (d) SVG scene performance with 2,000+ objects (pan, zoom, select, move).

## 3. Decisions (owner-approved) and amendments to the master prompt

1. **Symbol scope: land domain only.** In scope: Symbol Sets 10 (land unit), 11 (land civilian unit/organization), 15 (land equipment), 20 (land installations), 27 (dismounted individual), 25 (control measures and mission tasks, required by master prompt section 7), 40 (stability and civil support activities). Out of scope for now: air, air missile, space, sea, mine warfare, cyberspace, meteorological/oceanographic, signals intelligence. Keep the design open so other sets can be added later without redesign. (The owner said "just go with land units"; this is the reading that keeps master prompt sections 5.1 and 7 satisfiable. Confirm it with the owner in the Phase 0 report.)
2. **Layers:** maximum 10 actual layers PER SKETCH. Folders are unlimited and do not count. New sketches start with no layers. (Resolves master prompt sections 8.1 and 9.4.)
3. **New project dialog:** choose "Operational planning sheet" (based on the sketch) or "Blank canvas". The owner will refine the sheet template later, so define its blocks as data (a template definition), not hard-coded layout.
4. **Planning sheet:** structured blocks with resizable dividers: Opdracht box; Rol / Effect / Endstate box; Tijdlijn; free-form sketch area where any number of independent sketch frames can be placed (any size or position, each frame is its own sketch with its own layers, double-click opens it full-size); Opgedragen deeltaken area. This is my reading of "free form"; the owner has not explicitly confirmed it, so confirm it in Phase 1.
5. **Language:** the UI is English. Planning-sheet labels default to Dutch (Opdracht, Rol, Effect, Endstate, Tijdlijn, Operatieschets, Opgedragen deeltaken) and are renamable per project. Keep all user-visible strings in one central file so that Dutch or other languages can be added later.
6. **Time:** absolute only (no D-day/H-hour). Dates are `dd-mm-yyyy`. Times are 24-hour without a colon, e.g. `1700`. Input must accept `1700` directly. Store as ISO 8601 with the Europe/Amsterdam zone recorded.
7. **Hosting and install:** static PWA served over HTTPS (internal host preferred). Fallback: the same build as a zip with a one-line local launcher (`localhost` counts as a secure context). No project data ever leaves the user's browser. A desktop wrapper (e.g. Tauri) only if the owner asks.
8. **Printing:** exact fidelity comes from PDF export. Browser printing cannot guarantee paper size or scale. State this limitation in the UI and in documentation.
9. **Symbol names in the app (2026-12-14):** the app MAY ship the APP-6(E) Ver 1 code list with the official names (and short meanings), derived from Annex A. Basis: NATO's promulgation terms (free of charge, acknowledge NATO on reproduction). Show the NATO acknowledgement in the About screen. The PDF itself is still never committed or bundled. Library names (milsymbol, mil-sym-ts) are NOT the source of truth, because they follow later revisions and some codes mean a different symbol (see `spikes/a-symbols/FINDINGS.md`).

### Proposed but NOT yet confirmed (raise in the Phase 1 report)

- Custom colours apply only to general drawing objects. Symbols and tactical graphics follow the standard's colours (the spec requires strict compliance).
- Symbols scale uniformly only. Rotation only where the standard allows it.
- No encryption or classification markings (out of scope) unless the owner asks. Note that browser storage is unencrypted.

## 4. Standard and symbol sources

- **Authoritative:** NATO APP-06 Edition E Version 1 (October 2023, 873 pages, STANAG 2019), at `reference/APP-06_EdE_V1.pdf`.
  - This path is git-ignored. NEVER commit or bundle the PDF. Do not copy its prose into the app. The exception is the code list with names and short meanings (decision 9).
  - Printed page numbers differ from PDF page indices by about 34 (verify).
  - Key parts: Chapter 1 symbol structure and fields; Chapter 3 land; Chapter 4 dismounted; Chapter 7 stability/civil support; Chapter 8 control measures (boundaries, draw rules) and its Appendix A mission tasks; Annex A Symbol Identification Code tables (printed pp. 693 to 795), where Table A-4 is the symbol set list and Table A-20 is Land Unit entity/type/subtype.
  - Provenance: the copy came from a third-party mirror. It is internally consistent, but compare its checksum with the NSO or national authority copy when possible.
  - The promulgation letter says NATO does not charge for its standardization documents and asks that NATO be acknowledged on reproduction. Include a NATO acknowledgement in the app's About screen. This is not legal advice, so the owner confirms the position.
- **Rendering candidates** (none is yet verified against the standard):
  - `milsymbol` (MIT, pure JS, SVG/canvas, claims APP-6 E support; tested v3.0.6). Believed to draw single-point symbols only. Confirm.
  - `mil-sym-ts` (US Army C5ISR, `missioncommand`): multipoint tactical graphics. APP-6E support is incomplete per its release notes. Confirm licence (the older sibling is Apache-2.0) and coverage.
  - Esri APP-6(E) dictionary style (ArcGIS item `ab9e2684f07446199f81883577540e4d`): licence terms unseen. A possible independent cross-check only. NOT a runtime source.
- Version caveat: the PDF is Ver 1. Libraries may follow later change proposals, so expect and document differences.
- Early test note: one hand-made control-measure code failed `milsymbol`'s `isValid()`. That code was constructed by hand and proves nothing yet. The oracle comparison is the real test.

## 5. Architecture (proposed, to be confirmed at the end of Phase 0)

- TypeScript, React, Vite, `vite-plugin-pwa` (Workbox). Vitest for logic, Playwright for end-to-end (offline mode, PDF dimensions).
- Canvas: SVG scene with our own selection and transform layer (direct SVG export). PNG/JPG by rasterising SVG. PDF as vector. Benchmark first (spike d). Konva is the fallback.
- State: immutable store with Immer patches for undo/redo across all operations.
- Storage: IndexedDB (Dexie) with a persistent-storage request, an autosave and recovery journal, and a prompt to export backups. Zod validates on load. The File System Access API only where supported (Chromium).
- Project file: versioned, compressed JSON archive (`.nsk`) with a schema version and migrations.
- Symbols are stored as attributes (SIDC fields and modifiers), NEVER as images. A `SymbolEngine` interface wraps the renderers so a source can be swapped.
- Keep modules separate per master prompt section 13.1 (shell, project manager, canvas, symbol engine, library/search, editor/validation, tactical graphics, drawing, layers, timeline/phases, tasks, storage/recovery, import/export/print).
- Fonts: bundle Roboto and Open Sans (open licences). Arial is not freely redistributable, so use a metric-compatible substitute (Arimo) and embed fonts in exports.

## 6. Working rules

- Do not invent APP-6(E) symbol definitions. Do not use generic military icons. Do not claim compliance without validation against the PDF. Report exactly which rules are enforced and which are not.
- Do not mark simulated, mocked or unfinished functionality as complete. No placeholder buttons.
- Do not add out-of-scope features (master prompt section 14).
- Offline first from day one. No runtime dependency on external services, CDNs or fonts.
- Work in small stages. After each stage, report what works, what is untested, and what remains.
- Use plan mode for each phase. Wait for owner approval before starting the next phase.
- When a significant architectural decision is needed, explain it before implementing.
- Keep the owner informed in plain language. Say what is done, what is not, and what you need.

## 7. Definition of done

See master prompt section 17. Nothing is complete until it has been tested, including offline operation, PWA install, A4/A3 PDF dimensions and orientation, and import/export round-trips.
