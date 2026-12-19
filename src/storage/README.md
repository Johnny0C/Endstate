# storage

IndexedDB through Dexie (`docs/phase1/data-model.md` §10.1).

- `db.ts`: tables `projects` (project without objects) and `sketches` (one sketch's objects, with
  `projectId`) and `meta`. `favorites` came with Dexie version 2. `templates` and `journal`
  came with version 4 (stage 7.4). On first
  use, the projects of the old database `nato-sketch-tool` are copied in, once (decision 39); the old
  database is not changed.
- `projects.ts`: save (one transaction; removes records of deleted sketches), load (reassembles,
  then `parseProject`), list (summary fields only; damaged records are listed as damaged), delete,
  and (stage 7.3) duplicate and rename, which load and check the project first.
- `projectFile.ts` (stage 7.1): the `.endstate` file (§10.2): write, read with every check,
  `withNewIds` for an import, and the file name. Pure; `download.ts` hands the bytes to the browser.
  `fixtures/project-v1.endstate` is the stored version-1 file that later migrations must keep reading.
- `crypto.ts` (stage 7.2): password protection of project files with Web Crypto (decision 62); the
  format is in §10.2. `readEncryptedProjectFile` and `writeEncryptedProjectFile` in `projectFile.ts` use it.
- `journal.ts` (stage 7.4): the recovery journal: append, read, clear (`clearCovered` runs inside the save's
  transaction in `projects.ts`), and `replayJournal`, which puts the entries on the saved project and checks it.
  `rawProject` in `projects.ts` reads a stored project without checks, for exporting a damaged one.
- `exportDates.ts` (stage 7.3): when each project was last exported, in `meta`
  (`lastExport:<id>`), and `needsBackup`, the rule for the start screen's backup note.
- `persist.ts` (stage 7.3): asks the browser for persistent storage and reads whether it was granted.
- `templates.ts` (stage 7.5): project templates in this browser: save (checked first), list by name
  (damaged records listed without a template), load, rename, delete. `writeTemplateFile` and
  `readTemplateFile` in `projectFile.ts` make and read their files (`kind: "template"`, never encrypted).
- `favorites.ts` (stage 4.6): saved symbols for all projects, in the user's order. Never in a project file.
  Damaged records are listed as such.

Browser storage is unencrypted (decision 15). Tests use `fake-indexeddb`.
