# NATO Operational Sketch Tool

A browser app for drawing military operational sketches with NATO **APP-6(E)** symbols, and for building an operational planning sheet around them. It works fully offline and keeps all project data in your own browser.

> **Status: Phase 1 (design) is finished. Building starts in Phase 2.** There is no usable app yet. The repository holds the requirements, feasibility tests, the design, and the symbol data the app will use.

## What it will do

- **Operational sketches** on real paper sizes (A0 to A6 and custom sizes up to about 5 m), drawn with:
  - NATO APP-6(E) land symbols
  - tactical graphics (boundaries, phase lines, assembly areas, and so on)
  - general drawing tools
- **Planning sheet:** blocks for the order (Opdracht), Role / Effect / End state, a timeline, sketch frames and assigned tasks. The sheet labels are Dutch by default and can be renamed.
- **Layers and folders:** up to 10 layers per sketch, with unlimited folders.
- **Phases, tasks and a timeline** linked to the sketches.
- **Export** to exact-size vector PDF, and to PNG, JPG and SVG.
- **Dark, tactical interface** around a print-accurate white sheet.
- **Offline and private:**
  - installs as an app (PWA) and runs without a network connection
  - project data never leaves the browser
  - projects are saved and shared as `.nsk` files

## Symbols

Symbols follow **APP-6 Edition E Version 1** (STANAG 2019), and only land-domain symbol sets are in scope for now. Symbols are stored as codes, never as pictures.

Two open-source libraries draw the symbols:
- [milsymbol](https://github.com/spatialillusions/milsymbol) for single symbols
- [mil-sym-ts](https://github.com/missioncommand/mil-sym-ts) for lines and areas

The list of valid codes and official names (`data/app6e-v1/codelist.json`) comes from the standard itself, not from those libraries. Codes the libraries can't draw correctly appear as a clearly marked placeholder, never as a wrong symbol.

Symbol codes and names: NATO APP-6 Edition E Version 1, NATO Standardization Office, reproduced with acknowledgement of NATO. The standard itself is not included in this repository.

## Repository guide

| Path | Contents |
|---|---|
| `docs/master-prompt.md` | Full product requirements |
| `CLAUDE.md` | Decisions made since the requirements, and current status |
| `PHASE0_REPORT.md`, `PHASE1_REPORT.md` | Phase reports: feasibility, then design |
| `docs/phase1/` | Data model, planning-sheet template, wireframes (`wireframes/index.html`), symbol coverage |
| `data/app6e-v1/` | Generated APP-6(E) Ver 1 code list and name review |
| `spikes/` | Phase 0 feasibility tests (symbols, PDF export, offline, performance) |
| `tools/` | Scripts that extract the code tables from the standard and generate the code list |

## Planned technology

TypeScript, React and Vite; an SVG drawing surface; IndexedDB storage; jsPDF and svg2pdf for export. The app will be hosted as a static site with HTTPS, with a zip-and-launcher version as a fallback.

## Roadmap

| Phase | Work | State |
|---|---|---|
| 0 | Feasibility tests | Done |
| 1 | Requirements, data model, wireframes, symbol code list | Done |
| 2 | App shell, new-project dialog, main panels | Next: building starts here |
| 3 | Drawing surface, tools, undo/redo, layers | |
| 4 | Symbol library, builder and validation | |
| 5 | Tactical graphics | |
| 6 | Timeline, phases and tasks | |
| 7 | Projects, autosave, import/export, installation | |
| 8 | Export and printing | |
| 9 | Testing and refinement | |
