# storage

IndexedDB through Dexie (`docs/phase1/data-model.md` §10.1).

- `db.ts`: tables `projects` (project without objects) and `sketches` (one sketch's objects, with
  `projectId`) and `meta`. `templates` and `journal` come in Phase 7 as a new Dexie version. On first
  use, the projects of the old database `nato-sketch-tool` are copied in, once (decision 39); the old
  database is not changed.
- `projects.ts`: save (one transaction; removes records of deleted sketches), load (reassembles,
  then `parseProject`), list (summary fields only; damaged records are listed as damaged), delete.

Browser storage is unencrypted (decision 15). Tests use `fake-indexeddb`.
