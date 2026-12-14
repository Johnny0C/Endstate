# i18n

All user-visible UI strings live in `en.ts` (decision 5). Components call `t('key', { vars })`;
never write UI text inline. To add a language later, add a file with the same keys and choose the
table in `t.ts`.

The planning-sheet labels (Opdracht, Rol, ...) are not UI strings: they are project data with Dutch
defaults from the sheet template, renamable per project.
