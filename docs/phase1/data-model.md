# Data model

Endstate · Phase 1 · 2026-12-14 · Status: **accepted by the owner, 2026-12-14**

This document defines what the app stores and how. Phase 2 turns it into TypeScript types and Zod schemas under `src/`. The type sketches below are a specification, not application code. The choices listed in section 12 were accepted by the owner on 2026-12-14.

Sources: master prompt §8.3–8.4, §9.3–9.6, §10.3, §13.2; CLAUDE.md decisions 1–15; `docs/phase1/sheet-template.md`.

## 1. Conventions

| Topic | Rule |
|---|---|
| IDs | UUIDv7 strings (time-ordered, generated offline, no collisions across projects). Every entity has `id`. |
| Units | All geometry in **millimetres** on paper. Origin top-left, x right, y down. Angles in degrees, clockwise, 0 = up. |
| Time | Stored as ISO 8601 with offset, e.g. `2026-12-14T17:00:00+01:00`, plus `zone: "Europe/Amsterdam"` once per project. Shown as `dd-mm-yyyy` and `1700` (decision 6). Absolute time only, no D-day/H-hour. |
| Text | User-entered text is stored as plain UTF-8. UI strings are never stored in projects, except the renamable sheet labels (section 3.2). |
| Order | Ordered collections are arrays. Order is meaningful (z-order, phase order, task order). |
| Optional values | `undefined` means "not set". No `null` in the stored format. |
| Colours | `#rrggbb` or `#rrggbbaa`. Only drawing objects carry custom colours (decision 13). |

## 2. Overview

```
Project
 ├─ paper, mode, sheet (template instance + labels + block contents)
 ├─ sketches[]      each: size, layerTree (folders + max 10 layers), objects[]
 ├─ phases[]        ordered
 ├─ tasks[]         ordered, optional link to sketch and phase
 └─ timeline        range + milestones/events
```

A **Blank canvas** project is a project whose sheet is one page-sized sketch frame and nothing else. Both modes use the same model; only the sheet differs.

## 3. Project

```ts
interface Project {
  id: string;
  schemaVersion: number;            // section 10
  title: string;
  createdAt: string;                // ISO 8601
  modifiedAt: string;
  zone: "Europe/Amsterdam";         // decision 6; a field so it can change later
  mode: "planningSheet" | "blankCanvas";
  paper: Paper;
  sheet: Sheet;
  sketches: Sketch[];
  phases: Phase[];
  tasks: Task[];
  timeline: Timeline;
  templateId?: string;              // template it was created from, informational only
  classification?: {                // decision 67, stage 8.4 (format version 2); absent = no marking
    level: "NATO UNCLASSIFIED" | "NATO RESTRICTED" | "NATO CONFIDENTIAL" | "NATO SECRET" | "COSMIC TOP SECRET";
    caveat?: string;                // free text after the level, 1 to 60 characters, e.g. "REL TO NLD"
  };
}
```

- **Classification marking (stage 8.4):** shown on the sheet and printed top and bottom centre of every exported page, in black bold capitals (the caveat is stored as typed and printed in capitals). It is not copied into templates and is not part of file names. Duplicating or exporting a project keeps it.

### 3.1 Paper (decision 10)

```ts
type IsoSize = "A0" | "A1" | "A2" | "A3" | "A4" | "A5" | "A6";
type Paper =
  | { kind: "iso"; size: IsoSize; orientation: "portrait" | "landscape" }
  | { kind: "custom"; widthMm: number; heightMm: number };   // each 10..5080
```

- The page size in mm is derived, never stored twice. Portrait A4 = 210 × 297.
- Custom sizes outside 10 to 5080 mm are refused at input with a clear message, and refused by validation on load.
- The B series can be added later as another `IsoSize` group without a migration.
- **One paper size per project**. The master prompt speaks of one document format per project. A multi-page project is not in scope.

### 3.2 Sheet

The sheet is an instance of a sheet template (`docs/phase1/sheet-template.md`): the block layout, the user's divider positions, the block contents, and the sketch frames.

```ts
interface Sheet {
  template: SheetTemplate;          // a copy, so later template edits don't change old projects
  splitSizes: Record<string, number[]>;  // splitId -> fractions, after the user dragged dividers
  labels: Record<string, string>;   // labelKey -> text; defaults are Dutch (decision 5)
  blocks: Record<string, BlockContent>;  // blockId -> content
  frames: SketchFrame[];            // sketch frames, in z-order (last on top)
  pageSketch?: PageSketch;          // "one sketch covers the whole page" (section 3.3)
}

type BlockContent =
  | { kind: "text"; text: string }                              // Opdracht
  | { kind: "fields"; fields: Record<string, string> }          // Rol / Effect / Endstate
  | { kind: "timeline" }        // draws project.timeline, stores nothing itself
  | { kind: "tasks" }           // draws project.tasks, stores nothing itself
  | { kind: "sketchArea" };     // holds frames (see Sheet.frames)

interface SketchFrame {
  id: string;
  sketchId: string;
  x: number; y: number;             // mm, relative to the sketch area's top-left
  w: number; h: number;             // mm
}
```

- Text blocks store plain text with line breaks. Rich text is not in scope.
- A frame shows its sketch at **1:1 scale**: 10 mm in the sketch is 10 mm on the sheet and on the printout. The frame size and the sketch size are the same thing: resizing the frame resizes the sketch's page, and objects keep their mm positions (objects outside the new size are kept, but clipped and listed).
- Double-clicking a frame edits its sketch in place; Enter or "Open full-size" opens it full-size in the editor (decision 24, changed in Phase 3). The frame on the sheet is then a live view of the same data.
- One sketch may appear in at most one frame. Showing one sketch twice on one sheet is not needed and would confuse selection.

### 3.3 Whole-page sketch (decision 4: variant A, chosen 2026-12-14)

```ts
interface PageSketch {
  sketchId: string;
}
```

- The sketch's size is the full paper size.
- It lies **under the blocks**: the sketch is drawn first, and the blocks sit on top with a semi-transparent background, like order text on a map. Frames in the sketch area are drawn on top of it as usual.
- A Blank canvas project is `mode: "blankCanvas"` with a template that has no blocks, so its page sketch is the whole page.

## 4. Sketch

```ts
interface Sketch {
  id: string;
  name: string;                     // "Initial situation", "Phase 1 sketch", ...
  widthMm: number; heightMm: number;// equals its frame, or the paper for a page sketch
  layerTree: LayerNode[];           // top level, in display order (first = top)
  objects: SketchObject[];          // all objects of this sketch, see section 5
  phaseIds: string[];               // association with phases (master prompt 9.4)
  notes?: string;
}

type LayerNode = Folder | Layer;

interface Folder {
  kind: "folder";
  id: string; name: string;
  expanded: boolean;
  visible: boolean;                 // hides everything inside
  locked: boolean;                  // locks everything inside
  children: LayerNode[];            // folders nest without a depth limit
}

interface Layer {
  kind: "layer";
  id: string; name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;                  // 0..1
  color?: string;                   // tag in the Layers panel only, never object colours (decision 25)
  objectIds: string[];              // z-order inside the layer, first = bottom
}
```

**Layer ownership model** (master prompt §9.4 asks for this):

- Layers and folders belong to exactly one sketch. A sketch has **at most 10 layers**. Folders are unlimited and do not count (decision 2).
- The limit is checked on every operation that adds a layer: create, duplicate, paste, import, apply template. The operation is refused with a message; it never silently drops a layer.
- Duplicating a sketch copies its layers, so the copy has its own 10.
- A new sketch has an empty `layerTree` (master prompt §8.4).
- Objects drawn while a sketch has no layers go to the sketch's **base**: an implicit bottom level that is not a layer, cannot be renamed or deleted, and does not count toward the limit. In the stored format the base is the objects whose `layerId` is undefined; its z-order is the order of those objects in `Sketch.objects`. Users can move base objects into a layer at any time.
- Hiding a folder hides its layers; a layer is drawn only if it and all its folders are visible. Locking works the same way.

**Sketch and phase:** many-to-many. A sketch can belong to several phases (for example an end-state sketch shared by two phases), and a phase can have several sketches. The link is stored on the sketch (`phaseIds`) only.

## 5. Objects

All three kinds share a base. Objects are stored in `Sketch.objects`; `Layer.objectIds` gives the z-order inside a layer.

```ts
interface ObjectBase {
  id: string;
  layerId?: string;                 // undefined = sketch base
  name?: string;                    // optional user label for the layers panel
  hidden: boolean;
  locked: boolean;
}

type SketchObject = SymbolObject | TacticalGraphicObject | DrawingObject;
```

### 5.1 Symbol identification (shared by symbols and tactical graphics)

Symbols are stored as the fields of the APP-6(E) Symbol Identification Code (SIDC), never as images (master prompt §13.2, CLAUDE.md §5). The rendered SIDC string is derived from these fields when needed.

```ts
interface Sidc {
  version: "14";                    // APP-6(E) Ver 1 (Table A-1, read in spike a)
  context: string;                  // 1 digit: reality, exercise, simulation
  standardIdentity: string;         // 1 digit: pending, unknown, friend, neutral, hostile, ...
  symbolSet: "10" | "11" | "15" | "20" | "25" | "27" | "40";   // decision 1; widened later
  status: string;                   // 1 digit: present / planned, ...
  hqTfDummy: string;                // 1 digit
  amplifier: string;                // 2 digits: echelon, mobility, ...
  entity: string;                   // 6 digits: entity, type, subtype as one code from the code list
  sector1: string;                  // 2 digits, "00" = none
  sector2: string;                  // 2 digits
  commonSector1: string;            // SIDC position 21: "0", or the first digit of a 3-digit common code (table A-50) whose last two digits are in sector1
  commonSector2: string;            // SIDC position 22: same for sector2 and table A-51
                                    // positions 23-27 are reserved, 28-30 a geographical entity; both stay zero (checked in Phase 4)
}
```

- `entity`, `sector1` and `sector2` must exist in `data/app6e-v1/codelist.json` for the given symbol set. Validation (Phase 4) uses the code list, never a library's `isValid()` (see `spikes/a-symbols/FINDINGS.md`).
- The single-digit fields and the amplifier are stored as their code digits. Their allowed values, names and symbol sets are in the code list (`sidcFields`, format version 2, Phase 4), read from Tables A-2, A-6, A-7, A-8 and 1-5. All rules: `docs/phase4/validation-rules.md`.
- The schema checks only the digit format. A project with a symbol the standard does not allow still loads; the symbol is kept and marked (Phase 4).
- A symbol that the code list marks `render.engine = "placeholder"` is still a normal, valid object. Only its drawing differs (decision 12).

### 5.2 Symbol (single-point)

```ts
interface SymbolObject extends ObjectBase {
  kind: "symbol";
  sidc: Sidc;
  x: number; y: number;             // mm, the symbol's anchor point
  sizeMm: number;                   // uniform size (decision 14); no separate width/height
  rotation?: number;                // degrees; only 25:130400, 218600, 281300, 281301 may rotate
  attach?: {                        // attached to an attack arrow (stage 9.6, format version 3)
    to: string;                     // the arrow, a tactical graphic in the same sketch
    t: number;                      // place along its centre line, from the tip (0) to the rear (1)
    offset: number;                 // mm to the right of that line, seen from the tip
    ahead?: number;                 // mm further along it, only beside a bend or past an end
  };
  modifiers: Record<string, string>;// text amplifiers by APP-6 field id (e.g. "T" unique designation)
}
```

- `x` and `y` are always what is drawn, also for an attached symbol. The recipes keep `attach` and `x`, `y` in step (`src/canvas/attach.ts`).

### 5.3 Tactical graphic (lines, areas, multi-point control measures)

```ts
interface TacticalGraphicObject extends ObjectBase {
  kind: "tacticalGraphic";
  sidc: Sidc;                       // symbol set 25
  points: { x: number; y: number }[];  // control points in mm; count within the code's min..max
  labelMm?: number;                 // text height; marks on the line scale with it; missing = 3 (stage 5.2)
  tactical?: boolean;               // an assembly area written as "TAA" (decision 53)
  smooth?: boolean;                 // a curve through the points instead of straight pieces (decision 48, stage 5.4b)
  textTop?: boolean;                // the text in the middle of an area stands at its top (owner, 1.0.1, format version 4)
  modifiers: Record<string, string>;
}
```

- The geometry kind (point, line, area) comes from the code list (`geometry`). The number of points, their order and what each one does come from Chapter 8 (`data/app6e-v1/graphics.json`, stage 5.1). Where the standard gives a distance, the list has an extra point, because there is no map scale.
- Point-type control measures (single anchor) are stored as `SymbolObject` with `symbolSet: "25"`.

### 5.4 Drawing objects

```ts
interface Stroke { color: string; widthMm: number; dash: "solid" | "dashed" | "dotted" | number[]; cap?: "butt" | "round"; }
interface Fill   { color: string; }        // alpha in the colour; omit for no fill

type DrawingObject = ObjectBase & { kind: "drawing" } & (
  | { shape: "line";     points: [P, P];  bend?: number; stroke: Stroke; startArrow?: Arrow; endArrow?: Arrow }  // bend: degrees of arc, decision 50
  | { shape: "polyline"; points: P[];     stroke: Stroke; startArrow?: Arrow; endArrow?: Arrow }
  | { shape: "freehand"; points: P[];     stroke: Stroke }
  | { shape: "polygon";  points: P[];     stroke?: Stroke; fill?: Fill }
  | { shape: "rect";     x: number; y: number; w: number; h: number; rotation: number; cornerMm?: number; stroke?: Stroke; fill?: Fill }
  | { shape: "ellipse";  cx: number; cy: number; rx: number; ry: number; rotation: number; stroke?: Stroke; fill?: Fill }
  | { shape: "text";     x: number; y: number; rotation: number; text: string; font: Font; color: string; box?: { w: number; stroke?: Stroke; fill?: Fill } }
);
type P = { x: number; y: number };
type Arrow = "none" | "open" | "filled";
interface Font { family: "Roboto" | "Open Sans" | "Arimo"; sizePt: number; bold: boolean; italic: boolean; underline: boolean; align: "left" | "center" | "right"; }
```

- The exact tool list follows master prompt §6 in Phase 3; this is the storage shape. Adding a shape later is a new union member and needs no migration.
- Fonts are the three bundled families (CLAUDE.md §5). "Arial" in the UI maps to Arimo.

## 6. Phases

```ts
interface Phase {
  id: string;
  name: string;
  description?: string;
  start?: string; end?: string;     // ISO 8601; optional so a phase can be planned before it is timed
  color?: string;                   // timeline band colour only
  lineAt?: number;                  // 0..1: where its line (the end of the phase) stands on the Tijdlijn (decision 60)
}
```

- `Project.phases` order is the phase order. No fixed number of phases (master prompt §9.5).
- Duplicating a phase copies name, description, times and colour; it does not copy sketches or tasks (they are linked, not owned).
- Deleting a phase removes its id from sketches, tasks and timeline entries; those remain.
- Added on 2026-12-18 (decision 61): `startTime?` ("HH:MM") on phases and tasks, a start of only a time without a date. Never stored together with `start` (integrity rule). Dated rules (a phase's period, a task starting outside it) ignore it.
- Added in stage R2 (decision 60): `lineAt` is a share of the Tijdlijn's width after its label strip, so the line follows when the block is resized. Lines rise in list order; a stored value that does not come after the one before counts as missing, and missing ones (phases from before R2) are spread evenly. Adding, moving, duplicating or deleting a phase stores every line. Moving a phase in the list keeps the lines where they are (the name moves to the other column); deleting a phase removes its line. No migration.
- Added in Phase 6 (plan choices 2 and 3): a start typed without a time is stored as 0000 and an end as 2359, in Dutch time. An end before its start is never stored. In the hour that is repeated in autumn, a typed time is the first one (summer time).

## 7. Tasks (Opgedragen deeltaken)

```ts
interface Task {
  id: string;
  name: string;
  description?: string;
  responsible?: string;             // unit or person, free text
  start?: string; end?: string;     // ISO 8601
  sketchId?: string;
  phaseId?: string;
}
```

- `Project.tasks` order is the user's order.
- A task appears on the timeline when it has a start time.
- Added in stage 6.2: the column headings of the table on the sheet are sheet labels: `deeltaakNr`, `deeltaakNaam`, `deeltaakWie`, `deeltaakTijd`, `deeltaakFase`. A project from before that does not have them; it shows the defaults of the template, and a heading is stored when it is renamed. No migration.

## 8. Timeline

```ts
interface Timeline {
  start?: string; end?: string;     // visible range; derived from content when undefined
  entries: TimelineEntry[];
}
interface TimelineEntry {
  id: string;
  kind: "milestone" | "event";
  time: string;                     // ISO 8601
  end?: string;                     // events may have a duration; milestones never
  label: string;
  phaseId?: string;
  sketchId?: string;
}
```

- Phases, tasks and sketches are shown on the timeline from their own data (phase start/end, task start/end, a sketch via its phases). They are not copied into `entries`. This keeps one source of truth.
- Decision 60 (2026-12-18): phases and tasks have only a start; a phase lasts until the next phase in the list starts. Phase `end` and `color`, task `end` and the timeline `entries` stay in the format, with no migration, but are not shown or used. An old end is dropped when a new start comes after it, so the order rule stays true. The timeline editor below was taken out again (its code is in commit `43bf37c`).
- Added in stage 6.3: the part of time shown in the timeline editor is view state, not stored, so zooming is not an undo step. `start` and `end` stay in the format but are not used. A sketch is on the timeline once per stretch of its timed phases (overlapping phases joined). Changing an event into a milestone removes its end.

## 9. Project template (master prompt §10.3)

```ts
interface ProjectTemplate {
  id: string; name: string; createdAt: string;
  schemaVersion: number;
  mode: Project["mode"];
  paper: Paper;
  sheet: { template: SheetTemplate; splitSizes: Sheet["splitSizes"]; labels: Sheet["labels"]; frames: Omit<SketchFrame, "id">[] };
  phases: { name: string; description?: string; lineAt?: number }[];  // names, order and line places, no times
  sketches: { name: string; widthMm: number; heightMm: number; layerTree: LayerNode[] }[];  // structure only
}
```

- **Amended in Phase 2 stage 2.2, approved by the owner on 2026-12-14 (CLAUDE.md decision 19):** template sketches have no ids, so `sheet.frames` items carry `sketchIndex: number` (an index into `sketches`) instead of `sketchId`, and `sheet.pageSketchIndex?: number` keeps a whole-page sketch. Without this a template could not say which sketch a frame shows, and a Blank canvas template would lose its page sketch. A project made from the template gives each sketch a new id and links the frames to it.
- A template keeps the structure: mode, paper, sheet layout and labels, frame positions, phase names, and each sketch's layer and folder structure.
- It never keeps content: no objects, no block text, no tasks, no timeline entries, no times. In stored layers, `objectIds` is empty.
- Templates are stored in the browser next to projects and can be exported as an `.endstate` file with `"kind": "template"` in the manifest.
- **Built in stage 7.5 (2026-12-19).** `src/project/projectTemplate.ts` (pure: `templateFromProject`, `projectFromTemplate`), `src/storage/templates.ts` (the `templates` table of Dexie version 4, one whole record per template, checked with `parseTemplate` when read back; a record that fails is listed as damaged and can only be deleted).
  - `lineAt` (decision 60) was added to template phases in 7.5, before any template was stored: where the phase lines stand is layout, not content. Phase descriptions are kept too.
  - Not kept: the phase links of sketches (`phaseIds`), because template phases have no ids. Layer ids stay as they are; they only need to be unique in their sketch.
  - A project from a template gets new ids for itself, its sketches, frames and phases, empty blocks and the template's paper (the paper cannot be changed in the New project dialog, because frames and the page sketch are measured in mm). `templateId` stays the sheet template's id.
  - Saved from the Project menu ("Save as template…", from what is on screen). Listed on the start screen under Templates (New project, Rename, Export, Delete) and as choices in the New project dialog. Importing a template file adds it as a new template with a new id; it is never encrypted.
  - Template file: `manifest.json` with `"kind": "template"` and `template.json`. File name `<name> (template) <dd-mm-yyyy>.endstate`. Template migrations are kept apart from project migrations (`TEMPLATE_MIGRATIONS` in `src/model/load.ts`).

## 10. Storage, file format and versioning

### 10.1 Browser storage (IndexedDB via Dexie)

The database is `endstate-db`. Until 2026-12-16 it was `nato-sketch-tool`; the app copies that one in once, marks this in `meta`, and leaves the old one as it was (CLAUDE.md decision 39).

| Table | Key | Content | Why separate |
|---|---|---|---|
| `projects` | id | Project without `sketches[].objects` | small, rewritten often |
| `sketches` | id | one sketch's objects, plus `projectId` | autosave writes only the sketch that changed |
| `templates` | id | ProjectTemplate; table made in Dexie version 4 (stage 7.4), filled in stage 7.5 | |
| `journal` | auto (`n`) | one entry per committed change since the last save: `projectId`, `session`, `seq`, `at` (modifiedAt after it) and its Immer patches; Dexie version 4 (stage 7.4) | crash recovery (master prompt §11.3) |
| `favorites` | id | saved symbols (name, order, SIDC fields, texts, rotation, size); Dexie version 2 | they are for all projects (decision 30) |
| `meta` | key | app settings: `copiedFromOldDatabase` (decision 39), and `lastExport:<projectId>` with the ISO time of that project's last export (stage 7.3; deleted with the project, never in a project file). Persistent storage is asked of the browser each time, not stored. | |

- Autosave writes the changed records after a short quiet period and on page hide. Each change is written to the journal at once; a save removes the entries it covers (this session, up to its `seq`) in the same transaction, so a change is always in one of the two.
- Opening a project with journal entries means the last session ended before a save; the app offers to restore them (replayed onto the saved project, then checked as on load) or to open it as last saved (the entries are deleted).
- Everything is validated with Zod when loaded. Invalid data is never silently fixed: the project is not opened for editing; a report lists the problems, shows read-only what can be shown (the list items that fail are left out of that view, never out of the stored data), and the stored data can be exported unchanged as an `.endstate` file (stage 7.4). Importing that file is refused with the same problems.
- Browser storage is unencrypted (decision 15), and may be cleared by the browser unless persistent storage is granted. The app asks for it and reminds users to export backups.

### 10.2 Project file `.endstate`

Called `.nsk` until 2026-12-16 (CLAUDE.md decision 39); no such files were ever made.

- A zip archive (fflate, deflate) containing:
  - `manifest.json`: `{ "format": "endstate", "kind": "project" | "template", "schemaVersion": n, "appVersion": "x.y.z", "createdAt": "..." }`
  - `project.json` (or `template.json`): the full object, sketches and objects included.
- Built in stage 7.1 (`src/storage/projectFile.ts`). Only these two entries are read; anything else in the zip is ignored, and a file that unpacks to more than 256 MB is refused.
- Encryption (decision 62, stage 7.2, `src/storage/crypto.ts`): the zip holds `manifest.json` and `project.json.enc` instead of `project.json`. The manifest stays readable and has `"encryption": { "method": "AES-256-GCM/PBKDF2-SHA-256", "iterations": 600000, "salt": <16 bytes, base64>, "iv": <12 bytes, base64> }`. The project JSON is deflated, then encrypted with AES-256-GCM; the key comes from the password (NFC) by PBKDF2-SHA-256; the exact bytes of `manifest.json` are the GCM additional data, so a changed manifest fails like a wrong password. A method or round count (100,000 to 10,000,000) this app does not know is refused before a password is asked. Templates are never encrypted. A restriction level for exports stays for Phase 8 (decision 40).
- Exported files contain no symbol pictures and no fonts. They are rendered again on import from the stored codes.
- Import always creates a new project (Phase 7 plan, question 1): a new project id and new sketch ids, with every reference to a sketch changed with them. Ids of layers, objects, phases and tasks stay, because they only need to be unique inside one project. Replacing a stored project is not offered.
- File name: the title and the Dutch date, `Brug Noord 18-12-2026.endstate`.

### 10.3 Schema versions and migrations

- `schemaVersion` starts at **1** with the first release in Phase 7. During development (Phases 2–6) the version stays 1 and stored test data may be discarded.
- A migration is a pure function `v(n) → v(n+1)`. Loading runs every migration from the stored version up to the current one, then validates with Zod.
- A file with a **newer** schema version than the app is refused with "This file was made with a newer version of the app. Update the app to open it." It is never partly loaded.
- Each migration has a test with a stored fixture file of the old version. The version-1 file is `src/storage/fixtures/project-v1.endstate` (stage 7.1, with every kind of stored entity); it is never written again.
- **The format is frozen from stage 7.1 (2026-12-18):** every change to the stored format from then on ships with a migration.
- **Version 2 (stage 8.4, 2026-12-19):** adds the optional `classification`. The migration 1 → 2 changes nothing (a version-1 project has no marking); the new number makes the 0.7 app refuse a file that may carry a marking ("made with a newer version") instead of calling it invalid. Tested on the version-1 fixture.
- **Version 3 (stage 9.6, 2026-12-21):** adds the optional `attach` of a symbol. The migration 2 → 3 changes nothing. Tested on the version-1 fixture.
- **Version 4 (1.0.1, 2026-12-22):** adds the optional `textTop` of a line or area. The migration 3 → 4 changes nothing. Tested on the version-1 fixture.
- Templates have their own version (`TEMPLATE_SCHEMA_VERSION`, still 1): they carry no marking, so template files and stored templates did not change.

## 11. Undo and redo

- All changes to a project go through one store (Immer). Each user action produces one undo step: the patches and inverse patches.
- Undoable: everything stored in the project (objects, layers, folders, sheet text, labels, dividers, frames, phases, tasks, timeline, sketch names, paper).
- Not undoable: view state (zoom, pan, selection, open panels, which sketch is open), and app settings.
- Dragging produces one step on release, not one per mouse move.
- The undo history is kept per project while it is open. It is not saved in the project file. The journal (10.1) is for recovery, not for undo after reopening.

## 12. Choices accepted by the owner (2026-12-14)

The owner chose variant A for item 1 and accepted the proposals for the others.

| # | Choice | Decision |
|---|---|---|
| 1 | Whole-page sketch | Variant A: under the blocks |
| 2 | Objects drawn before any layer exists | Go to an implicit base level that is not a layer and does not count |
| 3 | Sketch and phase | Many-to-many |
| 4 | Frame scale | A frame shows its sketch at 1:1, so what you draw prints at that size |
| 5 | One sketch in more than one frame | Not allowed |
| 6 | One paper size per project | Yes |
| 7 | Duplicate phase | Copies the phase only, not its sketches and tasks |
| 8 | Text blocks | Plain text with line breaks, no rich text |
| 9 | Undo history after reopening | Not kept |
