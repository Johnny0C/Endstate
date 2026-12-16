![Endstate](brand/svg/lockup.svg)

# Endstate

*Operational sketching with APP-6(E) symbology.* A browser app for drawing military operational sketches with NATO **APP-6(E)** symbols, and for building an operational planning sheet around them. It works fully offline and keeps all project data in your own browser.

> **Status: in development (version 0.3.0).** You can make planning sheets and draw on them with general drawing tools. **Placing APP-6 symbols, project files and export are not built yet** (see the [roadmap](#roadmap)). Until project files arrive in Phase 7, projects exist only in the browser you made them in, so do not rely on the app for real work yet.

Endstate is an independent tool. It is not affiliated with, or endorsed by, NATO.

![A planning sheet with a sketch and its copy](docs/phase3/screenshots/03-duplicated-sketch.png)

## What works now

- **Projects:** an operational planning sheet or a blank canvas, on A0 to A6 or a custom size in mm. Projects are saved automatically in the browser.
- **Planning sheet:** blocks with editable text, renamable labels and movable dividers.
- **Sketches:** any number per project, in frames you can move and resize, or across the whole page. Draw on them directly on the sheet or opened full-size, and duplicate them.
- **Drawing:** freehand, lines, arrows, polylines, rectangles, circles, ellipses, polygons, filled areas and text, with colours, line styles and transparency. Select, move, resize, duplicate and delete one or many objects.
- **Layers and folders:** up to 10 layers per sketch; show, hide, lock, reorder, set transparency and tag with a colour.
- **Undo and redo** for every change.
- **Offline:** installs as an app and runs without a network connection.

The timeline, tasks and symbol panels are visible, and each says which phase will build it.

## What it will do when finished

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
  - projects are saved and shared as `.endstate` files

## Symbols

Symbols follow **APP-6 Edition E Version 1** (STANAG 2019), and only land-domain symbol sets are in scope for now. Symbols are stored as codes, never as pictures.

Two open-source libraries draw the symbols (the second from Phase 5):
- [milsymbol](https://github.com/spatialillusions/milsymbol) for single symbols
- [mil-sym-ts](https://github.com/missioncommand/mil-sym-ts) for lines and areas

The list of valid codes and official names (`data/app6e-v1/codelist.json`) comes from the standard itself, not from those libraries. Codes the libraries can't draw correctly will appear as a clearly marked placeholder, never as a wrong symbol.

Symbol codes and names: NATO APP-6 Edition E Version 1, NATO Standardization Office, reproduced with acknowledgement of NATO. The standard itself is not included in this repository.

## Developing

Needs Node 22 or later and Microsoft Edge (used by the end-to-end tests; nothing is downloaded).

```
npm ci
npm run dev           # development server
npm test              # unit tests (Vitest)
npm run lint          # ESLint; npm run typecheck; npm run format:check
npm run e2e           # offline, install and update checks in Edge, against `vite preview` and the zip launcher
npm run perf          # frame rates with 2,000 and 5,000 objects in Edge (takes a few minutes)
npm run package       # builds out/endstate-<version>.zip (app/ + start.cmd)
```

**Zip version:** extract it and double-click `start.cmd`. It serves the app on `http://localhost:8765` (always this port, because browser data belongs to that address). Once the app is opened or installed, it also starts without the launcher.

## Repository guide

| Path | Contents |
|---|---|
| `docs/master-prompt.md` | Full product requirements |
| `CLAUDE.md` | Decisions made since the requirements, and current status |
| `PHASE0_REPORT.md` to `PHASE3_REPORT.md` | Phase reports: feasibility, design, interface, drawing |
| `brand/` | Endstate logo, icons, fonts and colours; rules in `brand/docs/BRAND.md`, report in `docs/endstate-report.md` |
| `src/` | The app, one folder per module, each with a README |
| `e2e/`, `launcher/`, `scripts/` | End-to-end tests, the zip launcher, build helpers |
| `docs/phase2/`, `docs/phase3/` | Plans and screenshots of those phases |
| `docs/phase4/` | Plan, and which APP-6(E) rules the app enforces (`validation-rules.md`) |
| `docs/phase1/` | Data model, planning-sheet template, wireframes (`wireframes/index.html`), symbol coverage |
| `data/app6e-v1/` | Generated APP-6(E) Ver 1 code list and name review |
| `tools/app6_compare/` | Review of our symbol drawings against the standard's pictures, on your own computer (`npm run compare`) |
| `spikes/` | Phase 0 feasibility tests (symbols, PDF export, offline, performance) |
| `tools/` | Scripts that extract the code tables from the standard and generate the code list |

## Technology

TypeScript, React and Vite; the planning sheet in HTML at mm scale, and sketches in SVG; IndexedDB storage (Dexie), with data checked by Zod. Planned: jsPDF and svg2pdf for export. The app will be hosted as a static site with HTTPS, with a zip-and-launcher version as a fallback.

## Roadmap

| Phase | Work | State |
|---|---|---|
| 0 | Feasibility tests | Done |
| 1 | Requirements, data model, wireframes, symbol code list | Done |
| 2 | App shell, new-project dialog, main panels | Done |
| 3 | Drawing surface, tools, undo/redo, layers | Done |
| 4 | Symbol library, builder and validation | In progress |
| 5 | Tactical graphics | |
| 6 | Timeline, phases and tasks | |
| 7 | Projects, autosave, import/export, installation | |
| 8 | Export and printing | |
| 9 | Testing and refinement | |
