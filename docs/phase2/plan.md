# Phase 2 plan: interface prototype

NATO Operational Sketch Tool · 2026-12-14 · Status: **approved by the owner, 2026-12-14.** Stages 2.1 to 2.6 are done (2026-12-15); see `PHASE2_REPORT.md`. Two deviations from this plan: the sheet is drawn as HTML positioned in mm, not SVG (section "Key technical choices", item 1); and the canvas module is `src/canvas/`, not `src/sketch/`.

## Context

Phases 0 and 1 are approved. They produced the architecture, the data model (`docs/phase1/data-model.md`), the sheet template as data (`docs/phase1/sheet-template*.{md,json}`) and wireframes (`docs/phase1/wireframes/index.html`). No app code exists yet. The master prompt describes Phase 2 as follows: "Build the basic application shell: main interface, project creation, A4/A3 selection, portrait/landscape, operational planning workspace, blank canvas option, main panels, basic navigation". The style is dark and tactical (decision 16). The paper stays white.

The owner answered three scope questions on 2026-12-14:
- **Later panels** (Symbol library, Timeline editor, Phases, Tasks, Export) are shown. Each body says in plain text what the panel will hold and in which phase. None of them has a button that does nothing.
- **Basic saving now:** projects are stored in IndexedDB and validated with Zod on load. A start screen lists them, and each can be opened or deleted. Autosave with a journal, recovery, backup reminders and `.nsk` import/export stay in Phase 7.
- **Frames and navigation:** you can add, move and resize sketch frames, and set a whole-page sketch (variant A). Double-clicking a frame opens its empty sketch full-size, with a breadcrumb back to the sheet. Drawing comes in Phase 3.

## What Phase 2 does NOT include
- Drawing, layers editing and pan/wheel zoom (Phase 3).
- Symbols (Phase 4) and tactical graphics (Phase 5).
- Editing phases, tasks and the timeline (Phase 6).
- Autosave journal, recovery, `.nsk` files and templates (Phase 7).
- Export and print (Phase 8).
- Deployment to Cloudflare Pages or Netlify. This needs the owner's account, so Phase 2 produces the build and the zip.

## Repository layout
Root `package.json`, with the app in `src/`. Spikes and tools keep their own packages and are excluded from tsconfig and lint. Folders follow master prompt §13.1, and only the modules this phase needs are created. Each gets a short README:

```
src/
  shell/      App, hash router, top bar, panel frame, About, update prompt, tokens.css
  i18n/       en.ts (all UI strings, decision 5), t() helper
  model/      TS types + Zod schemas for the whole data model, paper.ts, ids (uuidv7)
  sheet/      template validation, layout engine (split tree -> mm rects), Sheet SVG view,
              dividers, block text editing, frames, page sketch
  project/    project factory (planning sheet / blank canvas), store with Immer undo/redo,
              start screen, new-project dialog
  storage/    Dexie db (projects + sketches tables), save/load with Zod
  sketch/     full-size sketch view (empty page, fit/zoom presets); canvas proper is Phase 3
  templates/  sheet-template.default.json (copied from docs/phase1, single source going forward)
public/       icons, manifest assets
launcher/     start.cmd + start.ps1 (from spikes/c-pwa, fixed port 8765)
e2e/          Playwright tests
```

## Key technical choices (approved with the plan)
1. **The sheet is drawn as SVG in mm units.** This follows the Phase 0 architecture, so the Phase 8 export can use the same scene. Text editing uses an HTML `<textarea>` overlay that is positioned over the clicked block with the same mm-to-px transform. The text on the sheet is wrapped by a small function that measures with the bundled font. Overflowing text is clipped on paper and marked in the editor.
2. **The store is our own small module.** It is built on `useSyncExternalStore` plus Immer `produceWithPatches`. Each user action is one undo step, and a drag records one step on release (data model §11). Undo and Redo are live in the top bar from this phase on.
3. **A tiny custom hash router** (`#/`, `#/project/:id`, `#/project/:id/sketch/:sketchId`) instead of react-router. It needs only three routes, and spike c proved that hash routes work offline.
4. **Sheet font: Roboto** (decision 23; the plan first said Arimo). Labels are 9 pt bold, text is 10 pt, and vertical labels follow the template. The UI font is Roboto. All fonts come through `@fontsource` (offline).
5. **Saving in Phase 2:** the project is written to IndexedDB after each committed change, with a short debounce. There is no journal or recovery yet. `schemaVersion` = 1, and development data may be discarded (data model §10.3).

## Stages (one per session, each tested, then committed)

### 2.1 Scaffold and shell
- Set up Vite, React and strict TypeScript, ESLint, Prettier, Vitest and Playwright (`playwright-core` with Edge, as in spike c).
- Set up `vite-plugin-pwa` and reuse `spikes/c-pwa/vite.config.js`: `base: './'`, `registerType: 'prompt'`, precache everything including fonts.
- Add an update banner: "New version available: Reload".
- Add the design tokens in `src/shell/tokens.css`: dark UI palette and spacing as CSS variables, so a light theme can be added later.
- Add `src/i18n/en.ts` with the `t()` helper.
- Add the About dialog with the NATO acknowledgement (decision 9), the printing limitation (decision 8) and the unencrypted-storage note (decision 15).
- Package the zip: `npm run package` copies `spikes/c-pwa/package.ps1` and the launcher on port 8765.
- **Tests:** e2e checks that the app loads offline after the first visit, that a hash deep link works, and that the app is installable (adapted from `spikes/c-pwa/test.mjs`).

### 2.2 Data model, store, storage
- `src/model/`: types and Zod schemas for every entity in data model §3–9, including the parts later phases will fill in, so the stored format is fixed now.
- `paper.ts`: the ISO A0–A6 table, orientation, and custom size validation (10–5080 mm, with a clear message).
- Template validation: implement the rules of sheet-template.md §5.
- Project factory:
  - A planning sheet: a template copy, Dutch labels, empty blocks and no frames.
  - A blank canvas: the blank template, plus one page sketch at paper size with an empty `layerTree`.
- The store with undo and redo.
- Dexie storage: the `projects` and `sketches` tables, with save, load (Zod), list and delete.
- The start screen (`#/`): the project list (title, paper, last changed), plus "New project", Open, and Delete with confirmation.
- **Tests (Vitest):**
  - paper sizes and limits
  - every template rule, including bad templates
  - schema round-trip
  - undo and redo
  - a save/load round-trip with `fake-indexeddb`
  - invalid stored data is refused and reported, never fixed silently

### 2.3 New-project dialog
- Follows wireframe screen 4:
  - title
  - planning sheet or blank canvas
  - paper: A4 and A3 first, then the other ISO sizes, then Custom (mm)
  - orientation; landscape is preselected for the planning sheet (template `suggestedOrientation`)
  - the printing note
- Create opens the new project.
- **Tests:**
  - component tests for the validation messages
  - e2e: create A4 portrait, A3 landscape and a custom size; the sheet aspect ratio matches the paper

### 2.4 Workspace and sheet
- Top bar:
  - title (editable) and paper info
  - Undo and Redo
  - zoom: Fit, plus preset levels with scrollbars (free pan and wheel zoom come in Phase 3)
  - Project menu: rename, back to projects
  - Help/About
- Collapsible left, right and bottom panels (wireframe screen 1). Panel collapse state is view state and is not undoable.
  - **Left:** Sketches (live list: select, rename, delete with confirmation). Phases and Tasks: a note that they come in Phase 6. Symbol library: a note that it comes in Phase 4.
  - **Right:** Properties of the selection (live: block label rename; frame position and size in mm). Layers: shows "0 of 10 layers" and the base object count; adding layers comes in Phase 3. Symbol details: a note that it comes in Phase 4.
  - **Bottom:** Timeline editor, a note that it comes in Phase 6.
- The sheet: white paper, the layout engine places the blocks inside the margins, and the labels are drawn as in the template (top, inline, left-vertical).
- Opdracht and Rol/Effect/Endstate can be edited in place. The Timeline and Tasks blocks print only their label until Phase 6.
- Dividers can be dragged and are clamped by `minMm`. A drag is one undo step and is stored in `Sheet.splitSizes`.
- **Tests:**
  - layout engine (fractions → mm, minimum sizes on A6 portrait and landscape)
  - divider clamping
  - e2e: type in Opdracht, drag a divider, undo/redo, reload, and the state persists

### 2.5 Frames, page sketch, navigation
- "+ New sketch" places a new frame in the sketch area at a default size. The frame can be moved and resized with handles or by typing values in Properties. Resizing changes the sketch's page size at 1:1.
- Frames that no longer fit the area (after a divider drag) are clipped and flagged, never moved (sheet-template.md §3).
- The planning sheet gets an action to use a whole-page sketch (variant A): the sketch lies under the blocks, which become semi-transparent. The action can be removed again with confirmation. A blank canvas always has its page sketch.
- Double-clicking a frame, or the page sketch, opens `#/project/:id/sketch/:sketchId` (wireframe screen 2):
  - a breadcrumb back to the sheet
  - the empty white page at the sketch's size, with Fit and zoom presets
  - the Tools panel, with a note that drawing comes in Phase 3
- **Tests:**
  - frame geometry and clipping (unit)
  - e2e: add a frame, resize it, double-click it, the sketch size matches, then back; blank canvas opens straight onto the page sketch

### 2.6 Close the phase
- Write `PHASE2_REPORT.md` in plain language: what works, what is untested, screenshots.
- Update CLAUDE.md §2 and the module READMEs.
- Run the full test pass and build the zip.
- Hand the owner a manual install check, the same 2-minute check as in spike c.

## Reused from earlier phases
- `spikes/c-pwa/vite.config.js`, `test.mjs`, `package.ps1`, `launcher/start.{cmd,ps1}`: the PWA config, offline tests and zip launcher.
- `docs/phase1/sheet-template.default.json`: becomes `src/templates/` (the docs copy then points to it).
- `docs/phase1/data-model.md` §3–11: the source for the types and schemas.
- `docs/phase1/wireframes/index.html` screens 1, 2 and 4: the layout reference.

## Verification
- `npm run lint`, `npm run typecheck`, `npm test` (Vitest): print short pass/fail summaries only.
- `npm run e2e` (Playwright, Edge):
  - create projects in A4/A3 portrait/landscape and custom sizes
  - planning sheet and blank canvas
  - dividers, text, undo/redo
  - frames and navigation
  - persistence after a reload
  - offline load and update prompt
- `npm run build && npm run package`: start the zip with `start.cmd` on port 8765 and check that it opens offline.
- Manual: the owner installs the app from Edge and opens it with the network off.

## Risks
- Text measurement in SVG must match the PDF later. Mitigation: measure with the same bundled font files, and check this again in Phase 8.
- IndexedDB data from Phase 2 may be discarded before the first release (schema stays at 1). This will be stated in the report.
