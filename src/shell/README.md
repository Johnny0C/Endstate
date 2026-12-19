# shell

The application frame around every screen.

- `App.tsx`: the top bar, the routed main area, the About dialog and the update banner.
- `TopBar.tsx`: the logo, the tagline on the start screen, the slot for a screen's controls and About.
- `HoverHelp.tsx` (decision 55): `useHoverHelp`, a card beside the panel while the pointer rests on a
  control or it has the keyboard's focus. Not by touch.
- `router.ts`: hash routes (`#/`, `#/project/:id`, `#/project/:id/sketch/:sketchId`). Hash routes, not
  paths, because only they load offline on any host path and from the zip (spike c, finding 1).
  `parseHash` is pure and unit-tested.
- `topbarSlot.ts`: a slot in the top bar where a screen puts its own controls with a portal
  (the workspace's title, Undo/Redo, zoom and Project menu).
- `CommitField.tsx`: a text field whose edit is one change when the field is left (Enter in a
  single-line field); Escape restores the old text. Used for every in-place edit.
- `ConfirmDialog.tsx`: modal yes/no question.
- `UpdateBanner.tsx`: offers a new version and never applies it unasked (spike c, finding 3). Reload
  first commits the field being typed in and waits for every pending save (`flushAllSaves`); if a
  save fails it does not reload (stage 7.4).
- `AboutDialog.tsx`: the version with the build's commit hash (stage 7.6), what the app checks, does not check and cannot do yet (keep in step with
  `docs/phase4/validation-rules.md` and `docs/phase5/graphics-rules.md`), how many drawings of symbols, and of lines and areas, are checked (counted from the code list), NATO acknowledgement (decision 9), printing (8) and storage (15) notes, and the
  Licences view. `licences.ts` lists what is bundled; add every new dependency there, with its licence
  text in `public/licences/` (`brand.test.ts` checks both).
- `Footer.tsx`: the version, "Made in NL" and the Dutch and Ukrainian flags, drawn as pictures because Windows
  has no flag emoji.
- `BrandBlock.tsx`: the logo with the tagline, and the footer line. Logos are imported from `brand/svg/`.
- `tokens.css`: every UI colour, size and font as a CSS variable (decision 16), on top of the brand's
  values in `brand/css/brand.css` (decision 38). Components use only
  these variables, so a light theme can be added by overriding them. The paper stays white (`--paper-*`).
- `shell.css`: shared component styles (buttons, dialog, top bar).
