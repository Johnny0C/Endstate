<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/svg/lockup-on-dark.svg">
  <img src="brand/svg/lockup-on-light.svg" alt="Endstate" width="360">
</picture>

# Endstate

*Operational sketching with APP-6(E) symbology.* A browser app for drawing military operational sketches with **APP-6(E)** symbols, and for building an operational planning sheet around them. It works fully offline and keeps all project data in your own browser.

> **Status: in development (version 0.8.0).** You can make planning sheets, draw on them, find, fill in and place single APP-6(E) symbols, save your own as favourites, draw the lines and areas of the standard, plan phases and tasks on the sheet, save projects and templates as files, and export or print the sheet and its sketches. **Not every drawing has been checked against the standard** (see the [roadmap](#roadmap)), so do not rely on the app for real work yet. The app is not hosted online yet; the zip version runs it on your own computer.

![A planning sheet with a sketch of friendly and hostile units](docs/phase4/screenshots/02-sheet.png)

![A phase line selected in a sketch with a boundary, an attack arrow, an assembly area and an obstacle](docs/phase5/screenshots/02-selected-line.png)

## What works now

- **Projects:** an operational planning sheet or a blank canvas, on A0 to A6 or a custom size in mm. Projects are saved automatically in the browser, and with Save now or Ctrl+S.
- **Project files:** export a project as one `.endstate` file, optionally protected with a password (AES-256), and import it in any browser or on another computer. Rename, duplicate, export and delete projects from the start screen, which also says when each was last exported and suggests a backup after 7 days.
- **Templates:** save a project's structure (paper, sheet layout and labels, frames, layers, phase names; no content) as a template, start new projects from it, and export or import templates as files.
- **Recovery:** changes that were not stored because the browser or computer stopped are offered back when the project is opened again. A damaged project opens read-only, with the list of problems and its data as a file.
- **Planning sheet:** blocks with editable text, renamable labels and movable dividers.
- **Sketches:** any number per project, in frames you can move and resize, or across the whole page. Draw on them directly on the sheet or opened full-size, and duplicate them.
- **Drawing:** freehand, lines, arrows, polylines, rectangles, circles, ellipses, polygons, filled areas and text, with colours, line styles and transparency. Lines and arrows can be bent into an arc. Select, move, rotate, resize, duplicate and delete one or many objects.
- **APP-6(E) symbols:** place land units, equipment, installations, individuals, activities and single control points by clicking or dragging. Move, resize and duplicate them; rotate only the few that the standard lets rotate.
- **Symbol builder:** set identity, status, echelon or mobility, headquarters, modifiers and text fields, with a live preview. Only what the standard allows for that symbol is offered. Placed symbols are edited in the same way, also several at once. Rest the pointer on a symbol to read its details.
- **Symbol library:** browse the standard's own categories, or search by name, code or military abbreviation ("APC", "CIMIC", "MSR"). A card shows each symbol's official name, code, category and possible modifiers, and whether its drawing has been checked.
- **Lines and areas (tactical graphics):** boundaries, phase lines, areas, attack arrows, obstacles and more, all 302 in the standard's control measures. Find one by name, code or abbreviation, fill in its fields and click its points; move, add and delete points afterwards, or draw it smooth. A person has checked **only part** of their drawings against the standard (95 of 302), and one still shows a grey "Symbol not available" box.
- **Layers and folders:** up to 10 layers per sketch; show, hide, lock, reorder, set transparency and tag with a colour.
- **Export:** the planning sheet, one sketch, or the whole project (the sheet, then every sketch) as PDF, SVG, PNG or JPG. PDF pages have the exact paper size, with the fonts included and the drawings as vectors; PNG and JPG at 150, 300 or 600 dpi. A sketch goes on a page of its own size at 1:1, or fitted to the project's paper with the scale in a corner. Selection, editor marks and hidden layers are left out.
- **Print:** builds the same PDF and opens it in the browser's PDF viewer; print it at "Actual size" for the true scale.
- **Classification marking:** a NATO level and optional text such as "REL TO NLD", stored with the project, shown on the sheet and printed at the top and bottom of every exported page.
- **Undo and redo** for every change.
- **Offline:** installs as an app and runs without a network connection. A new version is offered, never forced, and waits until your changes are stored.

![Searching the symbol library for an abbreviation](docs/phase4/screenshots/01-library.png)

![A placed symbol with its details, and the card that names its values](docs/phase4/screenshots/04-placed-symbol.png)

**Phases** can be made, given a start, ordered and linked to sketches. Each phase has a column in the Tijdlijn block with its name and start, and a dotted line down through the sketch area that marks where it ends; drag a line to move it. **Tasks** get a unit or person, a start, a phase and a sketch, and are printed as a table in the Opgedragen deeltaken block. A start can be a date and time, or only a time.

![Three phases on a planning sheet, each with its column in the Tijdlijn and a dotted phase line through the sketch area](docs/phase6/screenshots/01-phase-lines.png)

![The start screen with projects, their last export and a backup note, and a template](docs/phase7/screenshots/01-start-screen.png)

![A planning sheet with the classification marking at the top and bottom](docs/phase8/screenshots/02-marked-sheet.png)

![The export dialog: a sketch fitted to the project's paper, as PDF, with the marking](docs/phase8/screenshots/03-export-dialog.png)

## What it will do when finished

- **Operational sketches** on real paper sizes (A0 to A6 and custom sizes up to about 5 m), drawn with:
  - APP-6(E) land symbols
  - tactical graphics (boundaries, phase lines, assembly areas, and so on)
  - general drawing tools
- **Planning sheet:** blocks for the order (Opdracht), Role / Effect / End state, a timeline, sketch frames and assigned tasks. The sheet labels are Dutch by default and can be renamed.
- **Layers and folders:** up to 10 layers per sketch, with unlimited folders.
- **Phases and tasks** linked to the sketches, with phase lines on the sheet. A planning timeline with milestones and events comes later.
- **Export** to exact-size vector PDF, and to PNG, JPG and SVG.
- **Dark, tactical interface** around a print-accurate white sheet.
- **Offline and private:**
  - installs as an app (PWA) and runs without a network connection
  - tested in Microsoft Edge and Google Chrome on Windows; Firefox too, apart from installing (Firefox cannot install apps on a computer; it runs the app as a page, offline too); Safari, Macs, phones and tablets not yet
  - project data never leaves the browser
  - projects are saved and shared as `.endstate` files

## Symbols

Symbols follow **APP-6 Edition E Version 1** (STANAG 2019), and only land-domain symbol sets are in scope for now. Symbols are stored as codes, never as pictures.

Two open-source libraries draw the symbols:
- [milsymbol](https://github.com/spatialillusions/milsymbol) for single symbols
- [mil-sym-ts](https://github.com/missioncommand/mil-sym-ts) for the shapes of lines and areas

The list of valid codes and official names (`data/app6e-v1/codelist.json`) comes from the standard itself, not from those libraries. Our drawings are being compared with the pictures in the standard. Where a library differs, the drawing is corrected or replaced by our own; codes without a correct drawing appear as a clearly marked placeholder, never as a wrong symbol. **Not every drawing has been checked yet**, and the app says so for each symbol.

Symbol codes and names: NATO APP-6 Edition E Version 1. Abbreviations in the search: AAP-15(2013), NATO Glossary of Abbreviations. Both are published by NATO and reproduced with acknowledgement of NATO. The documents themselves are not included in this repository.

## Developing

Needs Node 22 or later and Microsoft Edge (used by the end-to-end tests; nothing is downloaded). For the other browsers: Google Chrome installed, and for Firefox once `npx playwright-core install firefox` (Playwright's test build; never part of the app).

```
npm ci
npm run dev           # development server
npm test              # unit tests (Vitest)
npm run lint          # ESLint; npm run typecheck; npm run format:check
npm run e2e           # offline, install and update checks in Edge, against `vite preview` and the zip launcher
npm run e2e:chrome    # the same in Chrome
npm run e2e:firefox   # the same in Firefox; the few checks it cannot do are skipped by name, with the reason
npm run perf          # frame rates with 2,000 and 5,000 objects in Edge (takes a few minutes; PERF_KIND=symbols, graphics or mix for other objects)
npm run package       # builds out/endstate-<version>.zip (app/ + start.cmd)
npm run check:deploy -- <hostname>   # checks a hosted copy: HTTPS, headers, caching, icons (read-only)
```

**Hosting:** the app is prepared for Cloudflare Workers with static assets (only files, no server). Nothing is deployed yet; the steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**Zip version:** extract it and double-click `start.cmd`. It serves the app on `http://localhost:8765` (always this port, because browser data belongs to that address). Once the app is opened or installed, it also starts without the launcher.

## Repository guide

| Path | Contents |
|---|---|
| `docs/master-prompt.md` | Full product requirements |
| `CLAUDE.md` | Decisions made since the requirements, and current status |
| `PHASE0_REPORT.md` to `PHASE8_REPORT.md` | Phase reports: feasibility, design, interface, drawing, symbols, lines and areas, phases and tasks, project files, export and printing |
| `brand/` | Endstate logo, icons, fonts and colours; rules in `brand/docs/BRAND.md`, report in `docs/endstate-report.md` |
| `src/` | The app, one folder per module, each with a README |
| `e2e/`, `launcher/`, `scripts/` | End-to-end tests, the zip launcher, build helpers |
| `docs/phase2/`, `docs/phase3/` | Plans and screenshots of those phases |
| `docs/phase8/` | Plan and screenshots of export, printing and the classification marking |
| `docs/phase7/` | Plan and screenshots of project files, templates and recovery |
| `docs/DEPLOYMENT.md`, `wrangler.jsonc`, `public/_headers` | Hosting on Cloudflare: the steps, the configuration, and the security policy |
| `docs/phase6/` | Plans and screenshots of phases, tasks and phase lines |
| `docs/phase5/` | Plan and screenshots of the tactical graphics, and which rules the app enforces for them (`graphics-rules.md`) |
| `docs/phase4/` | Plan, screenshots, and which APP-6(E) rules the app enforces (`validation-rules.md`) |
| `docs/phase1/` | Data model, planning-sheet template, wireframes (`wireframes/index.html`), symbol coverage |
| `data/app6e-v1/` | Generated APP-6(E) Ver 1 code list, reviews of names and drawings, corrected and own drawings |
| `data/aap15/`, `tools/aap15/` | AAP-15 abbreviations for the symbol search, and the page to review them (`npm run abbreviations`) |
| `tools/app6_compare/` | Review of our symbol drawings against the standard's pictures, on your own computer (`npm run compare`) |
| `spikes/` | Phase 0 feasibility tests (symbols, PDF export, offline, performance) |
| `tools/` | Scripts that extract the code tables from the standard and generate the code list |

## Technology

TypeScript, React and Vite; the planning sheet in HTML at mm scale, and sketches in SVG; IndexedDB storage (Dexie), with data checked by Zod; project files are zipped with fflate and encrypted with the browser's own Web Crypto. PDF export uses jsPDF and svg2pdf.js; PNG and JPG are drawn from the same SVG in the browser. Hosting is prepared as a static site on Cloudflare with a strict Content-Security-Policy, with the zip-and-launcher version as the second route.

## Roadmap

| Phase | Work | State |
|---|---|---|
| 0 | Feasibility tests | Done |
| 1 | Requirements, data model, wireframes, symbol code list | Done |
| 2 | App shell, new-project dialog, main panels | Done |
| 3 | Drawing surface, tools, undo/redo, layers | Done |
| 4 | Symbol library, builder and validation | Done |
| 5 | Tactical graphics | Done |
| 6 | Phases, tasks, phase lines on the sheet | Done (`PHASE6_REPORT.md`; plan `docs/phase6/plan.md` and `plan-rework.md`) |
| 7 | Projects, autosave, import/export, installation | Done and approved (`PHASE7_REPORT.md`; plan `docs/phase7/plan.md`) |
| 8 | Export and printing | Done and approved (`PHASE8_REPORT.md`; plan `docs/phase8/plan.md`) |
| 9 | Testing and refinement | |
