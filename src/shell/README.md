# shell

The application frame around every screen.

- `App.tsx`: the top bar, the routed main area, the About dialog and the update banner.
- `router.ts`: hash routes (`#/`, `#/project/:id`, `#/project/:id/sketch/:sketchId`). Hash routes, not
  paths, because only they load offline on any host path and from the zip (spike c, finding 1).
  `parseHash` is pure and unit-tested.
- `UpdateBanner.tsx`: offers a new version and never applies it unasked (spike c, finding 3).
- `AboutDialog.tsx`: NATO acknowledgement (decision 9), printing (8) and storage (15) notes.
- `tokens.css`: every UI colour, size and font as a CSS variable (decision 16). Components use only
  these variables, so a light theme can be added by overriding them. The paper stays white (`--paper-*`).
- `shell.css`: shared component styles (buttons, dialog, top bar).
