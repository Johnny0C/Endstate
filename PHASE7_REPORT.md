# Phase 7 report: projects, files, recovery and hosting

Endstate · version 0.7.0 · 2026-12-19 · Status: **approved by the owner, 2026-12-19**

Written for: the owner, who decides whether Phase 8 (export and printing) can be planned.

## 1. Summary

Projects no longer live only in the browser they were made in. You can export a project as one `.endstate` file, with or without a password, and import it in any browser or on another computer. Projects can be renamed, duplicated, exported and deleted from the start screen. Projects can be saved as templates. If the browser or computer stops before a change is stored, the app offers the change back. Everything works offline. The app is also ready to be hosted on Cloudflare, but nothing is deployed: you choose the address first.

| Stage | What it added | State |
|---|---|---|
| 7.1 | The `.endstate` project file: export and import (the format is now frozen) | Done |
| 7.2 | A password on export (AES-256, decision 62) | Done |
| 7.3 | Managing projects: rename, duplicate, export and delete from the list; Save now and Ctrl+S; last export and a backup note; persistent storage | Done |
| Extra | Sheet text grows with the paper (decision 65) | Done |
| 7.4 | The recovery journal; Reload for an update waits for saves; a damaged project opens read-only | Done |
| 7.5 | Templates: save, start a project from one, rename, delete, export and import | Done |
| 7.6 | Hosting files for Cloudflare and the security policy; nothing deployed | Done |
| 7.7 | About, READMEs, screenshots, this report, version 0.7.0 | Done |

Screenshots are in `docs/phase7/screenshots/`.

## 2. What you can do

- **Export a project** from its Project menu or from the start screen. The file is named `<title> <dd-mm-yyyy>.endstate`. It holds the whole project as it is on screen, with any text still being typed. Favourites are not included (decision 30).
- **Protect a file with a password** of at least 8 characters, typed twice. The file is then encrypted with AES-256-GCM. The key is derived from the password with 600,000 rounds of PBKDF2-SHA-256. **A forgotten password cannot be recovered**, and the dialog says so. The project in the browser stays unencrypted (decision 15).
- **Import a file** with "Import file…" or by dropping it on the start screen. A project always becomes a new project with new ids; nothing is replaced. A wrong password and a changed file give the same message, on purpose. A file from a newer app version, or one that fails a check, is refused with what is wrong, and nothing is half-imported.
- **On the start screen**, each project has Open, Rename, Duplicate (" copy" is added to the title), Export and Delete. The list shows when each project was created, last changed and last exported. A **"Back up"** mark appears when a project has changes that are in no exported file and that export (or, if never exported, the project's creation) is 7 days old or more.
- **Save now** and **Ctrl+S**, next to autosave. The status shows the time of the last save.
- **Persistent storage:** the app asks the browser to keep its data. About and the start screen say whether the browser agreed.
- **Recovery:** every change is also written at once to a journal. If the browser or computer stops before the save, opening the project shows "Unsaved changes found" with "Restore the changes" or "Open as last saved".
- **A damaged project** shows its problems, an "Export stored data" button that saves the data unchanged, and a read-only view of what can still be shown.
- **Updates:** a new version is offered and never forced. Reload first stores whatever is being typed and waits for every pending save. It does not reload if a save fails.
- **Templates:** "Save as template…" in the Project menu keeps the structure only: paper, sheet layout and labels, frames, sketches and their layers, and phase names and lines. No drawings, symbols, texts or tasks. Templates appear on the start screen and as choices in the New project dialog. They can be renamed, deleted, exported and imported. A template file is never encrypted.
- **Sheet text grows with the paper** (decision 65): on A3, text is 1.41 times its A4 size, on A0 4 times.

## 3. Choices made in this phase

- **The file format is frozen** from stage 7.1: `schemaVersion` stays 1. Every later change to the stored format needs a migration with a test on `src/storage/fixtures/project-v1.endstate`.
- **The file** is a zip with a readable `manifest.json` and `project.json`. With a password it holds `project.json.enc` instead, and the manifest's exact bytes are part of the encryption check, so changing the manifest also makes the file refuse to open.
- **Backup note rule:** my reading of "after 7 days without an export (or never)". A project that is unchanged since its export never gets the note, and a new one not in its first week. Export dates are kept in the browser's settings, not in the project, so they are no undo step.
- **The journal** keeps each change as it was made and is cleared by the save that covers it, in the same database transaction. Restoring replays the changes onto the saved project and checks the result before it is stored.
- **Read-only view of a damaged project** (your wish, 2026-12-19): the parts that fail are left out round by round until the rest passes. The report says how many were left out. Nothing of it is stored or exported.
- **Templates keep phase line places and descriptions** as layout, but not the links between sketches and phases. The template sets the paper, because frames are in mm.
- **Hosting** follows your deployment brief, with two differences you accepted with the plan: the build uses relative paths (`./`), so it also runs from the zip; and the zip on port 8765 stays the second route.
- **The security policy** lets the app load only its own files and talk only to its own address. The whole e2e suite runs under it. It found two things, both fixed in the code: the build had placed a few tiny font files inside the stylesheet as `data:` addresses, and Zod (the data checker) probed once whether it may generate code. No exception for inline styles was needed.

## 4. Changes to scope

- **Decision 62:** project files can be encrypted. This settles decision 40 (b) for files; a classification marking is still for Phase 8.
- **Decision 63:** no "save back to the same file". The app uses export and import only, the same in every browser.
- **Decision 64:** hosting moved into Phase 7, as files and tests only. It refines decisions 7 and 11: Cloudflare Workers instead of Pages.
- **Decision 65:** sheet text grows with the paper. Accepted side effect: on paper larger than A4, existing frames sit a little further right (A3 2.5 mm, A0 18 mm) and may get the "clipped" mark.
- Not done, as the plan said: deploying, templates with sketch content, sharing or syncing, and encryption of the browser's storage. About lists these as "not planned now".

## 5. Test results

Run on 2026-12-19:

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` (unit and component) | **755 of 755 pass** (668 at the end of Phase 6) |
| `npm run e2e` (Edge; offline, launcher, install, all flows, under the security policy) | **350 of 350 pass** (298 at the end of Phase 6) |
| `npm run check:deploy -- localhost:4173 --http` against the local preview | 18 of 18 pass |
| `wrangler deploy --dry-run` (no login, nothing uploaded) | The configuration is accepted |
| `npm run package` | `out/endstate-0.7.0.zip`, 4.1 MB, the same as 0.6.0 |
| Zip walk-through: extracted to a clean folder, opened once on port 8765, then the launcher stopped and the network off | **12 of 12 pass**, 0 console errors (see below) |

The walk-through steps were:
1. Create a project and save it with Ctrl+S.
2. Export it without a password and with one.
3. Duplicate it, save it as a template, and make a new project from the template.
4. Crash the tab before the save, reopen, restore the change and reload.
5. In a fresh browser profile (opened once, then offline), import both files; the password file asks for its password.

The console-error count leaves out "network disconnected" load failures, which are expected while offline.

New end-to-end checks in this phase, on both the dev build and the zip launcher:
- the exported file's contents
- import in a fresh browser, also from the other route
- a password that is too short, wrong or right
- not-a-project files
- rename, duplicate and export from the list, and the backup note (with a clock set 8 days ahead)
- Save now and Ctrl+S
- a crash and its restore, and a refused restore
- Reload during typing
- a damaged project opening read-only
- a database from before the new name
- templates: save, start a project from one, export and import
- the build's commit hash in About
- no request to any other address during the whole run
- no violation of the security policy

**Not tested:**
- browsers other than Edge
- touch or pen input
- a real install by you
- a real deploy (nothing is deployed)
- the security policy as Cloudflare sends it: it is tested with the same file served by the local preview; `check:deploy` will compare them after your first deploy
- headless Edge never grants persistent storage, so only the message is tested, not a granted state
- file sizes of very large projects were not measured

### Known gaps

- **A save during a drag, then Esc:** the save stores the drag's preview, and cancelling with Esc saves nothing until the next change. Known since before 7.4; with the journal it only matters for changes that add to lists, which drags do not make.
- **Templates and phases:** the e2e project has no phases, so phases in templates are covered by the unit tests only.
- **The zip launcher sends no security policy.** Only the own-address check runs there.
- **The old database `nato-sketch-tool`** stays in browsers as a backup until version 1.0 (plan question 4).
- **Phase 8 (export)** must leave the editor marks out of exports. This was noted in Phase 6 and is still open.

## 6. Needed from you

1. ~~Your approval of this report.~~ Given on 2026-12-19. Phase 8 (export and printing) then starts with a plan for you to approve. In it I will raise the classification marking on exports (decision 40 (a)).
2. When you want the app online, your choices for hosting (`docs/DEPLOYMENT.md`): the address, whether the domain's DNS moves to Cloudflare, Git-connected builds or deploys by hand, and whether the app may be found in search (default: no). The deployment brief stays uncommitted, because the repository is public.
3. Still open from Phase 5, nothing waits for them: on the review page (`npm run compare`), mark Block (25:270501) "same" and judge the new Boundary (25:110100).
4. Before any public release: no trademark, domain or app-store search for "Endstate" has been done yet.
