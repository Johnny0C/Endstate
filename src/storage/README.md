# storage

IndexedDB through Dexie (`docs/phase1/data-model.md` §10.1).

- `db.ts`: tables `projects` (project without objects) and `sketches` (one sketch's objects, with
  `projectId`). `templates`, `journal` and `meta` come in Phase 7 as a new Dexie version.
- `projects.ts`: save (one transaction; removes records of deleted sketches), load (reassembles,
  then `parseProject`), list (summary fields only; damaged records are listed as damaged), delete.

Browser storage is unencrypted (decision 15). Tests use `fake-indexeddb`.
