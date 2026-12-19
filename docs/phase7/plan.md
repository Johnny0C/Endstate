# Phase 7 plan: projects, files, recovery and hosting

Endstate · 2026-12-18 · Status: **approved by the owner, 2026-12-18**

Written for: the owner. The answers are decisions 62 to 64 in CLAUDE.md.

## Context
Phase 6 is approved (2026-12-18). Projects now live only in the browser they were made in: there is no file to back up, move to another computer or share, no recovery after a crash, no templates, and the app is not hosted yet. Phase 7 closes these gaps (master prompt 10, 11 and 12.4; roadmap "Projects, autosave, import/export, installation"), settles encryption of project files before the first file exists (decision 40), and prepares hosting on Cloudflare from the owner's deployment brief.

Already there: autosave to the browser 300 ms after each change and on page hide (`src/project/saveOnChange.ts`), the save status in the top bar, rename and delete, a start screen, the loader with migrations and the "newer version" refusal (`src/model/load.ts`), offline PWA with an update prompt, and the zip launcher on port 8765.

## Your answers (to record as decisions)
- **62 Encryption:** when exporting a project you may set a password; the file is then encrypted. Browser storage stays unencrypted (decision 15 still holds).
- **63 No "save back to the same file":** export and import only, the same in every browser. Direct folder access (File System Access) is not used.
- **64 Hosting goes into Phase 7** (2026-12-18), from `docs/Endstate deployment brief for Claude Code.md`. The domain, DNS, deploy method and findability are decided by you later; nothing is deployed in this phase.

## What you will be able to do
- **Export a project** as one `.endstate` file, with or without a password, and **import** it again on any computer or browser, also to move between the hosted app and the zip launcher (decision 11).
- **Duplicate** a project, and rename, export or delete it from the start screen.
- **Save now** (button and Ctrl+S) as well as autosave, with a clear status: "Saved in this browser 1432", "Saving…", or an error.
- **Recover** after a crash: if the browser closed before the last changes were stored, the app offers to bring them back.
- **Templates:** save a project's structure (paper, sheet layout and labels, frames, phase names, layer structure; no content) and start new projects from it. Templates can be exported and imported too.
- **Be reminded** to export a backup, and see whether the browser has promised to keep your data.
- **Host the app** (once you choose a domain): all files for Cloudflare are ready, with a strict security policy that blocks any request to another site.

## Key design choices
1. **The file:** a zip (fflate, MIT, small, offline) with `manifest.json` (`format: "endstate"`, `kind: project | template`, `schemaVersion`, `appVersion`, `createdAt`, and `encryption` when used) and `project.json`. No pictures or fonts: symbols are drawn again from their codes. Favourites stay out (decision 30).
2. **The format is frozen from stage 7.1.** `schemaVersion` stays 1, and from then on every change to the stored format ships a migration with a test on a stored version-1 file. A file from a newer app is refused, never partly opened.
3. **Encryption** (only for project files, not templates): AES-256-GCM from the browser's own Web Crypto, key from the password with PBKDF2-SHA-256 (600,000 rounds), random salt and IV per file. The manifest says which method, so an older app refuses the file clearly. The password is never stored. A wrong password or a damaged file gives the same message. **A forgotten password cannot be recovered**; the export dialog says so and asks for the password twice.
4. **Import always makes a new project** with new ids, keeping the title. Replacing an existing project is not offered. An invalid file is refused with what is wrong; nothing is half-imported.
5. **Duplicate** gives the project and its sketches new ids (the sketches table is keyed by sketch id) and adds " copy" to the title.
6. **Recovery journal:** each change is also appended to a `journal` table (Dexie version 4) and cleared after a successful save. Opening a project with journal entries offers "Restore unsaved changes". With saves every 300 ms this covers a small gap, but it is what master prompt 11.3 asks for.
7. **A stored project that does not pass the checks** opens read-only with the list of problems and an Export button, instead of not opening at all (data model 10.1).
8. **Update banner:** "Reload" first waits for pending saves, and never reloads while a save is still running (from the brief).
9. **Persistent storage:** the app asks the browser for it when the first project is made, and About and the start screen say whether it was granted.
10. **Backup reminder:** the start screen shows when each project was last exported; after 7 days without an export (or never), a quiet note suggests exporting. This date is kept in browser settings, not in the project, so it is no undo step.
11. **Hosting files** follow the brief, with two differences you already accepted: Vite `base` stays `./` (it also serves the zip launcher), and the zip on port 8765 stays the second route.

## Not in Phase 7
- Deploying, logging in to Cloudflare, or changing DNS (you decide the domain later).
- Classification markings on exports (Phase 8, decision 40).
- Encrypting browser storage; cloud accounts, sync or sharing (master prompt 11.5).
- Saving back to the same file on disk (decision 63).
- Templates with sketch content (master prompt 10.3 leaves that for a later version).

## Stages (one per session, each tested, then committed)
### 7.1 The project file (DONE 2026-12-19)
- `src/storage/projectFile.ts` (pure where possible): write and read `.endstate`, using `parseProject` from `src/model/load.ts`. Export from the Project menu (`src/workspace/ProjectMenu.tsx`) and import on the start screen (button, and dropping a file). File name: title and date, `Brug Noord 18-12-2026.endstate`.
- A stored version-1 fixture file for later migration tests.
- **Tests:** unit (round trip of a rich project with symbols, graphics, layers, phases, tasks; newer version refused; invalid file refused; new ids); e2e (export, import in a fresh profile, between the dev host and the launcher).

### 7.2 Password on export (DONE 2026-12-19)
- `src/storage/crypto.ts`: encrypt and decrypt with Web Crypto; the export and import dialogs ask for the password (twice on export, 8 characters at least).
- **Tests:** unit (round trip, wrong password, changed byte, unknown method refused); e2e (export with a password, import asks for it, a wrong one is refused).

### 7.3 Managing projects (DONE 2026-12-19)
- Start screen: Duplicate, Rename, Export per row; "last exported" and the backup note. Save now and Ctrl+S; the status with the time of the last save. Persistent storage request and its state in About.
- **Tests:** unit (duplicate gives new ids and a valid project); e2e (duplicate, rename, Ctrl+S, the note after 7 days with a set clock).

### 7.4 Recovery and safe updates (DONE 2026-12-19)
- Dexie version 4 with `journal` (and `templates` for 7.5). Restore offer; read-only open with a report for a damaged project; "Reload" waits for saves.
- **Tests:** unit (journal replays onto the saved project; cleared after save); e2e (close the tab during the save delay, reopen, restore; the update banner with a pending change; a damaged stored project opens read-only); a test that a database from version 1 to 3 still opens.

### 7.5 Templates (DONE 2026-12-19)
- Save as template (Project menu), templates listed in the New project dialog (`src/project/NewProjectDialog.tsx`), rename, delete, export and import (`kind: "template"`). Built on `ProjectTemplate` (data model 9, decision 19) and `createProject` (`src/project/factory.ts`).
- **Tests:** unit (a template keeps structure and no content; a project from it has new ids); e2e (save, new project from it, export and import).

### 7.6 Hosting files (DONE 2026-12-19)
- `wrangler.jsonc` (assets only, no script), `public/_headers` (CSP, HSTS, nosniff, caching per path), `public/robots.txt`, `scripts/check-deploy.mjs`, `npm run deploy` and `check:deploy`, manifest `id`, the short commit hash next to the version in About, `docs/DEPLOYMENT.md`, a Deployment section in CLAUDE.md. `wrangler` as a pinned dev tool.
- **Tests:** e2e runs the whole suite with the CSP header on, fails on any CSP violation, and checks that every request goes to the app's own address. Any violation is fixed in the code, never by loosening the policy.

### 7.7 Check and close the phase (DONE 2026-12-19)
- About lists (decision 44), READMEs, screenshots, `PHASE7_REPORT.md`, version 0.7.0, zip walk-through offline.

## Critical files
- New: `src/storage/projectFile.ts`, `src/storage/crypto.ts`, `src/storage/journal.ts`, `src/storage/templates.ts`, `scripts/check-deploy.mjs`, `wrangler.jsonc`, `public/_headers`, `public/robots.txt`, `docs/DEPLOYMENT.md`.
- Changed: `src/storage/db.ts` (Dexie version 4), `src/storage/projects.ts`, `src/project/StartScreen.tsx`, `src/project/saveOnChange.ts`, `src/project/NewProjectDialog.tsx`, `src/workspace/ProjectMenu.tsx`, `src/workspace/Workspace.tsx`, `src/shell/UpdateBanner.tsx`, `src/shell/AboutDialog.tsx`, `src/i18n/en.ts`, `vite.config.ts`, `e2e/pwa.e2e.mjs`, `docs/phase1/data-model.md`.
- Reused: `parseProject` and the migrations in `src/model/load.ts`, `toRecords`/`saveProject`/`loadProject` in `src/storage/projects.ts`, `createProject` and `templateFor` in `src/project/factory.ts`, `uuidv7`, `ConfirmDialog`, `CommitField`, `savesSettled`.

## Verification (each stage, and at the end)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e` (from PowerShell).
- End of phase: `npm run package`, then offline from the extracted zip on 8765: export a project with and without a password, import both in a fresh browser profile, duplicate, make a template and a project from it, crash and restore, reload offline.

## Risks
- **A forgotten password loses the file.** The dialog warns, and an unencrypted export stays possible.
- **The browser may clear its storage** when the disk is full, unless persistent storage is granted; exporting stays the real backup.
- **The CSP may show that a library does something it forbids** (for example code from text). Then that part needs a fix or a replacement, which can take time.
- **Big projects** (thousands of objects) make bigger files; zipping keeps them small, but it is not measured yet.

## Questions, with my proposal (accepted by the owner with the plan, 2026-12-18; 5 stays open)
1. **Import always as a new project**, never replacing one? Proposal: yes.
2. **Backup note after 7 days** without an export? Proposal: yes, 7 days.
3. **Password at least 8 characters**, no other rules? Proposal: yes.
4. **The old database `nato-sketch-tool`** (kept as a backup since decision 39): keep it until version 1.0? Proposal: yes, keep.
5. Still open from the brief, for later: the web address, DNS on Cloudflare, the deploy method (I recommend building from GitHub), and whether the app is findable in search (default: not).
