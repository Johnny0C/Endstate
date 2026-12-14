# Phase 0 report: feasibility spikes

NATO Operational Sketch Tool · 2026-12-14 · Status: **approved by the owner on 2026-12-14**

## 1. Summary

**The tool can be built as planned:** a browser app that works fully offline, uses NATO APP-6(E) symbols, and exports exact A4, A3 and custom-size PDFs. All four risky parts were tested with working code:

| Spike | Question | Answer |
|---|---|---|
| (a) Symbols | Can we draw APP-6(E) Ver 1 symbols correctly, and check them? | **Yes, with conditions.** Two open-source libraries together draw nearly all land symbols, lines and areas. Neither library can be trusted to decide what is valid, so the app needs its own list of valid codes, built from the standard. A small number of symbols need a decision (section 4). |
| (b) PDF export | Are exported pages exactly the right size? | **Yes.** All ISO A sizes and custom sizes up to 5080 mm are exact to 0.01 pt, in vector form, with fonts embedded. |
| (c) Offline and install | Does it work with no network, and can it be installed? | **Yes.** 24 of 24 automated checks pass, both from a web host and from a zip file with a double-click launcher. |
| (d) Speed | Does it stay fluid with many objects? | **Yes.** 60 fps at 2,000 objects, and smooth up to about 5,000. Fallback technology is not needed. |

Details, numbers and reproduction steps are in `spikes/*/FINDINGS.md`.

## 2. What was verified, and what was not

**Verified by automated tests:**
- **Symbol tables:** 1,250 symbol codes and 396 modifier rows were read out of the standard. Every land unit, equipment and installation icon code listed in Chapter 3 appears in the tables.
- **PDF export:** page sizes for A0 to A6 in both orientations, plus custom sizes, and a multi-page PDF with mixed sizes.
- **Offline use:** the app loads with the network off, the bundled font and symbols work, and saving in the browser works. It still opens when the server has stopped, and updates are offered rather than forced.
- **Speed:** 2,000, 5,000 and 10,000 objects, tested on pan, zoom, click, marquee selection and drag.

**Not verified yet. These need you, or real hardware:**
1. **A printed page.** Print `spikes/b-pdf/out/A4-portrait.pdf` at "Actual size / 100%"; the ruler should measure exactly 100 mm. (Run `npm run pdf` in `spikes/b-pdf` first; generated files are not in git.)
2. **The visible install flow.** Install the app from Edge, turn off Wi-Fi, and open it from the Start menu. This takes 2 minutes; the steps are in `spikes/c-pwa/FINDINGS.md`.
3. **Speed on a typical work laptop.** Open `spikes/d-perf/bench.html?n=5000` and drag things around. The automated test ran without a visible window and was probably slower than real use.
4. **Company PowerShell policy.** Whether the zip launcher (`start.cmd`) is allowed on the target machines.
5. **Drawing accuracy.** Whether each symbol's drawing matches the standard. Codes and names were compared automatically; drawings will be compared visually in Phase 4.

## 3. Proposed architecture

These choices were confirmed by the spikes:

- **App:**
  - TypeScript, React and Vite, packaged as an installable offline app (PWA).
  - Distributed through an internal web host or as a zip with a launcher (`start.cmd`), using the same build for both.
  - Links inside the app use hash routes (`#/project/…`), because these work offline from any location.
- **Drawing surface:**
  - An SVG scene measured in millimetres on the real page size.
  - Pan and zoom move the already-drawn picture and redraw once on release, and dragging uses a separate layer. These keep the app smooth up to about 5,000 objects.
- **Symbols:**
  - One symbol module wraps two libraries: **milsymbol** (MIT) for single symbols, and **mil-sym-ts** (Apache-2.0) for lines and areas such as boundaries, phase lines and assembly areas.
  - The app's **own list of valid APP-6(E) Ver 1 codes, with official names**, is generated from the standard's tables (decision 9) and decides what users may build.
  - Symbols are stored as codes and attributes, never as pictures.
- **Saving:**
  - Projects are saved in the browser's database (IndexedDB) with autosave and a recovery journal.
  - Import and export use a versioned project file (`.nsk`).
  - The browser may refuse permanent storage (it did in the test), so the app reminds users to export backups and warns when storage isn't guaranteed.
- **Export:**
  - PDF via jsPDF and svg2pdf, as vector at exact size; PNG, JPG and SVG from the same scene.
  - Bundled fonts: Roboto, Open Sans and Arimo (a free substitute with the same widths as Arial). The exporter swaps Arial for Arimo and draws underlines as lines.
- **Updates:** a new version shows "New version available: Reload" and never replaces itself while you are working.
- **Data model, in outline:**
  - **Project:** title, template, paper settings, phases, tasks, timeline entries, sketches.
  - **Sketch:** page size, at most 10 layers, unlimited folders, objects.
  - **Object:** one of three kinds:
    - a symbol (code and modifiers)
    - a tactical graphic (code, control points and modifiers)
    - a drawing object (shape and style)

  The full model is written in Phase 1 before any code.
- **Code quality for the real app:**
  - strict TypeScript
  - one folder per module (master prompt 13.1), each with a short README
  - comments that explain *why*
  - tests next to the code (Vitest for logic, Playwright for end-to-end checks of offline use and PDF size)
  - linting and formatting on every commit

## 4. Symbol coverage, and gaps that need a decision

**Coverage of APP-6(E) Ver 1 in scope:**

| Symbol set | Codes in the standard | Drawable today |
|---|---|---|
| 10 Land unit | 192 | all usable codes (milsymbol) |
| 11 Land civilian | 12 | all |
| 15 Land equipment | 184 | all |
| 20 Land installation | 86 | all |
| 27 Dismounted individual | 49 | all except 2 |
| 40 Stability activities | 91 | all |
| 25 Control measures, point type | 277 usable | 265 |
| 25 Control measures, lines and areas | 300 usable | nearly all (mil-sym-ts) |

**The gaps:**
- 14 point symbols milsymbol can't draw, such as "Base Defence Zone" and "Protection of Cultural Property".
- 7 codes mil-sym-ts lacks, such as "Named Area of Interest Line".
- Some codes mil-sym-ts draws as a *different* symbol than Ver 1 defines. For example, 141200 is "Probable Line of Deployment" in Ver 1 but "Named Area of Interest Line" in the library. Of 1,250 names, 80 differ in more than spelling and need checking one by one.

**Decided (2026-12-14):** the gap symbols are selectable, but they appear as a neutral, clearly labelled placeholder (grey dashed box with the code, name and "Symbol not available"). Codes that a library would draw wrongly get the same placeholder. We draw the real symbols later, after checking them against the standard. **The app never shows a drawing that may be wrong.**

## 5. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The libraries follow later APP-6(E) revisions, not Ver 1 | Wrong or missing symbols | Our own Ver 1 code list decides what is allowed; blocked list; visual check in Phase 4 |
| The browser deletes stored data under disk pressure | Lost work | Request persistent storage, export reminders, recovery journal, warning when not granted |
| A company policy blocks the PowerShell launcher | The zip version won't start | Prefer the internal web host; a signed launcher as backup |
| Very large sketches (more than 5,000 objects) | Less smooth | Hide layers, skip off-screen objects; Konva as a last resort |
| The APP-6 copy came from a third-party mirror | Small chance of differences from the official text | Compare its checksum (in `docs/provenance.md`) with the official NSO or national copy |
| Licence position on reproducing the code list with names | Legal | Your decision 9, with the NATO acknowledgement on the About screen; you confirm, as this is not legal advice |

## 6. Questions for you

Please answer these; my recommendation comes first in each.

1. **Symbol scope.** Land domain only: symbol sets 10, 11, 15, 20, 25, 27 and 40. Air, sea, space, cyberspace and the others are left out, but can be added later. **OK?**
2. **Layer limit.** At most 10 layers **per sketch**. Each sketch on the planning sheet has its own layers, and folders don't count. **OK?**
3. **Sketch frames on the planning sheet.** In the Operatieschets area you can place any number of sketch frames, of any size and position. Each frame is its own sketch, and double-clicking opens it full-size. **Is this what you meant by "free form"?**
4. **Missing and conflicting symbols** (section 4). **Answered 2026-12-14:** release them as a clearly labelled placeholder: a grey dashed box with the code, the official name and "Symbol not available", never a generic military icon. Real drawings follow after verification. (CLAUDE.md decision 12.)
5. **Colours.** **Confirmed:** custom colours for drawing objects only; symbols keep the standard's colours. (Decision 13.)
6. **Symbol size and rotation.** **Confirmed:** proportions are kept, and rotation follows the standard. (Decision 14.)
7. **Security.** **Confirmed:** no encryption or classification markings at this stage. (Decision 15.)
8. **Hosting.** **Answered:** a free public static host (e.g. Cloudflare Pages or Netlify) as the main route, with the zip on a fixed port as fallback. (Decision 11.)

Questions 1 to 3, **answered 2026-12-14:** land-only scope confirmed; 10 layers per sketch confirmed; free-form sketch frames confirmed, with the addition that one sketch can also cover the whole page (the exact behaviour gets confirmed with the Phase 1 wireframe). See CLAUDE.md decisions 1, 2 and 4.

## 7. Next steps after approval

Following master prompt section 15:

- **Phase 1** (remaining):
  - the full data model document
  - the planning-sheet template definition
  - a wireframe of the main screen
  - the generated Ver 1 code list with the coverage and blocked lists

  No app features yet.
- **Phase 2:** the app shell, the new-project dialog (planning sheet or blank canvas, paper sizes), and the main panels.
- **Phase 3:** the drawing surface, drawing tools, selection, undo/redo and layers.
- **Phase 4:** the symbol library, builder, validation and visual check.
- **Phase 5:** tactical graphics.
- **Phase 6:** the planning functions (timeline, phases, tasks).
- **Phase 7:** projects, autosave, import/export and installation.
- **Phase 8:** export and printing.
- **Phase 9:** testing and refinement.

Each phase is planned first, then built and tested in small steps, and reported for approval before the next phase starts.
