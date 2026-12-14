# project

Creating, holding and showing a project.

- `factory.ts`: new projects. Planning sheet = copy of the default template, Dutch labels, empty
  blocks, no frames. Blank canvas = blank template plus one page sketch at paper size, no layers.
- `store.ts`: the store. Immer patches; one user action = one undo step; a gesture (drag) is one
  step on release. `modifiedAt` is set outside the history. `useProject()` subscribes a component.
- `saveOnChange.ts`: Phase 2 saving: the whole project after each committed change, debounced,
  never overlapping, retried after a failure. Replaced by autosave with a journal in Phase 7.
- `StartScreen.tsx`: `#/`: the project list, New project (opens the dialog), Open, Delete with
  confirmation.
- `NewProjectDialog.tsx`: wireframe screen 4: title, type, paper (A4, A3, other ISO, Custom),
  orientation (preselected from the template's `suggestedOrientation`), custom width × height with
  per-side messages, printing note, page preview. `newProjectForm.ts` holds its logic, pure.
- `PaperPreview.tsx`: a white page at the true aspect ratio, optionally with the template's block
  outlines (by fractions only; the real layout engine is stage 2.4).
- `ProjectScreen.tsx`: `#/project/:id`: loads and validates; shows a report if the data is refused.
  Until stage 2.4 it shows the editable title, Undo/Redo, the paper and its page outline.
