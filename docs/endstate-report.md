# Endstate: name and brand

2026-12-16 · Status: **built and tested; the installed icon still needs the owner's check**

## What works

- The name "Endstate" comes from one place (`src/i18n/en.ts`) and shows in the window title, header, install name and About. The launcher text and the zip (`endstate-<version>.zip`) use it too.
- New favicon and app icons, and the full logo on the start screen and in About.
- The interface uses the brand's colours and fonts. The planning sheet stays in Roboto, and symbols keep the standard's colours.
- About has a Licences view with the licence texts of all 7 components and 5 fonts.
- Projects made before the new name are copied to the new browser storage on first start. The old storage stays as a backup.

## Checked

| Check | Result |
|---|---|
| Unit tests | 426 of 426 |
| End-to-end in Edge, on a web server and from the launcher | 182 of 182 |
| Offline: app, fonts, logo, favicon and all licence texts | pass |
| Old projects are copied, listed and open; deleted ones do not come back | pass |
| Text contrast of at least 4.5:1 on the dark background, panels and buttons | pass |
| Screens looked at: start, New project, About, Licences, planning sheet | good |

## Differences from the brief (approved by the owner)

- Dark only. The brand's light colours are in `brand/css/brand.css`, but the app has no light theme, so contrast was checked for dark only.
- The header has the small mark with the name as text, because the full logo does not fit with the clear space `BRAND.md` asks for.
- Icon links are relative, so the app also works in a subfolder. The install splash is dark.
- The old working title stays in the approved phase reports, plans, wireframes and early experiments, and once in `CLAUDE.md`, where the brand rules name it.

## Not checked

- The icon of an app that is already installed. Windows may keep the old icon and name until the app is removed and installed again.
- If two windows are open during the update, work done in the window that still runs the old version goes to the old storage only.

## For the owner

1. Install the app and look at the icon in the taskbar and the Start menu. If you have to remove the old installation, do **not** tick the option to delete its data: your projects are in it.
2. Before any public release: check "Endstate" as a trademark, domain and app-store name. Nobody has done this yet.
