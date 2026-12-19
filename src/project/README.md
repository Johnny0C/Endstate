# project

Creating, holding and showing a project.

- `factory.ts`: new projects. Planning sheet = copy of the default template, Dutch labels, empty
  blocks, no frames. Blank canvas = blank template plus one page sketch at paper size, no layers; further sketches are
  frames over the page (decision 21).
- `projectTemplate.ts` (stage 7.5): `templateFromProject` (structure only, data model §9) and
  `projectFromTemplate` (new ids, empty content, the template's paper). Pure.
- `store.ts`: the store. Immer patches; one user action = one undo step; a gesture (drag) is one
  step on release. `modifiedAt` is set outside the history. `useProject()` subscribes a component.
- `saveOnChange.ts`: Phase 2 saving: the whole project after each committed change, debounced,
  never overlapping, retried after a failure. `flush()` is Save now and Ctrl+S (stage 7.3); the
  status carries the time of the last save. A recovery journal joins it in stage 7.4.
- `journalOnChange.ts` (stage 7.4): writes each committed change's patches to the journal at once;
  `covered()` tells the save which entries it includes. `flushAllSaves` in `saveOnChange.ts` is used by
  the update banner's Reload.
- `StartScreen.tsx`: `#/`: the project list, New project (opens the dialog), Import, and per
  project Open, Rename (`RenameDialog.tsx`), Duplicate, Export and Delete with confirmation; the last
  export and the backup note (stage 7.3); the Templates section with New project, Rename, Export and
  Delete, and import of template files (stage 7.5).
- `NewProjectDialog.tsx`: wireframe screen 4: title, type, paper (A4, A3, other ISO, Custom),
  orientation (preselected from the template's `suggestedOrientation`), custom width × height with
  per-side messages, printing note, page preview; stored templates as further choices, which set the
  type and the paper (stage 7.5). `newProjectForm.ts` holds its logic, pure.
- `PaperPreview.tsx`: the dialog's page preview, with the template's block outlines by fractions
  only (the real layout, with minimum sizes, is `sheet/layout.ts`).
- `ProjectScreen.tsx`: `#/project/:id`: loads and validates; offers changes left in the recovery
  journal back first ("Unsaved changes found", stage 7.4); shows a report if the data is refused, with
  "Export stored data" and a read-only view of what can be shown (`model/salvage.ts`, in an `inert`
  container); otherwise opens the workspace (`workspace/`).
- `PasswordDialog.tsx` (stage 7.2): asks for the password when an encrypted project file is imported.
