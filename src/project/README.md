# project

Creating, holding and showing a project.

- `factory.ts`: new projects. Planning sheet = copy of the default template, Dutch labels, empty
  blocks, no frames. Blank canvas = blank template plus one page sketch at paper size, no layers.
- `store.ts`: the store. Immer patches; one user action = one undo step; a gesture (drag) is one
  step on release. `modifiedAt` is set outside the history. `useProject()` subscribes a component.
- `saveOnChange.ts`: Phase 2 saving: the whole project after each committed change, debounced,
  never overlapping, retried after a failure. Replaced by autosave with a journal in Phase 7.
- `StartScreen.tsx`: `#/`: the project list, New project, Open, Delete with confirmation.
  Until stage 2.3, New project makes an A4 landscape planning sheet.
- `ProjectScreen.tsx`: `#/project/:id`: loads and validates; shows a report if the data is refused.
  Until stage 2.4 it shows the editable title, Undo/Redo and the paper.
