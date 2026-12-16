# Task for Claude Code: apply the Endstate name and logo

Paste this whole file as your first message in the project session. The brand package is the folder `brand/` that came with it.

## Context
- The product was specified as "NATO Operational Sketch Tool" (a working title in `docs/master-prompt.md`). The final name is **Endstate**. Do not edit `docs/master-prompt.md`; it stays the original specification.
- `CLAUDE.md` is the source of project decisions. Its current status section decides how much you may build. **If Phase 0 has not been approved by the owner, write no application code.** In that case do steps 1 to 3 only, and put step 4 on the Phase 2 checklist in `CLAUDE.md`.

## Steps
1. **Install the package.** Copy the package folder to `brand/` at the repo root and treat it as the source of truth. Do not edit the SVGs.
2. **Update `CLAUDE.md`.** Apply `brand/docs/CLAUDE_MD_SNIPPET.md` (new "Name and brand" section, heading renamed to Endstate). Do not rewrite other decisions.
3. **Prepare the public assets.** Plan to copy these to the web app's `public/` folder: `favicon.svg`, `favicon.ico`, and from `icons/`: `apple-touch-icon-180.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`.
4. **Wire it into the app (only when an app shell exists).**
   - **Name:** one constant `APP_NAME = "Endstate"` in the central strings file, used for the window title, header, PWA manifest and About screen. No hard-coded copies.
   - **Head:** use `brand/snippets/head.html` (title, theme-color, icons).
   - **PWA manifest:** use `brand/snippets/manifest-icons.json` for `name`, `short_name`, colours and icons. With `vite-plugin-pwa`, pass these values to its `manifest` option.
   - **Styles:** import `brand/css/brand.css` once at app start and build the interface on its CSS variables (`--bg`, `--surface`, `--text`, `--accent` and so on). It includes light and dark themes.
   - **Header logo:** `brand/svg/lockup.svg` (or `lockup-dark.svg` on dark). Inline the SVG or import it as an asset; either must work offline. Pick the variant by size as described in `brand/docs/BRAND.md`.
   - **About screen:** use `brand/snippets/about-text.md`. Mark the wording as proposed, for the owner to confirm.
   - **Storage names:** use the prefix `endstate` for IndexedDB and cache names (for example `endstate-db`).
5. **Report back** in the normal Phase report format: what changed, what was tested, what is open.

## Rules
- **Fonts load locally.** Bundle the woff2 files in `brand/fonts/`; nothing from Google Fonts or a CDN. Keep the licence files with them and list the fonts in a Licences view.
- **Brand colours are interface-only.** APP-6(E) symbols and tactical graphics keep the standard's colours, and the drawing-tool colour presets are a separate feature. Do not recolour any symbol to match the brand.
- **Amber is never text on a light background** (about 2.6:1 contrast).
- **Do not alter the logo.** No recolouring, rotating, outlining or stretching; no extra emblem, circle or star around it.
- **No "NATO" in the product name, logo or icons.** NATO appears only as the factual reference to the standard (APP-6(E)) and in the acknowledgement text.
- **Do not change the project file extension.** `CLAUDE.md` still lists `.nsk` from the old working title. Raise it with the owner; the suggestion is `.endstate`.

## Acceptance checks
- Window title, header, manifest `name`/`short_name` and About screen all show "Endstate", and `grep -ri "nato operational sketch"` finds it only in `docs/master-prompt.md`.
- The app works with the network off: no font or asset request leaves the origin (check the browser's network panel).
- The installed PWA shows the correct icon (including a maskable one on Android) and the dark `theme_color`.
- The header logo and the favicon use the size-appropriate variant.
- Text meets 4.5:1 contrast in both light and dark themes.

## Open items to remind the owner about
- No trademark, domain or app-store search has been done for "Endstate".
- The About-screen wording and the NATO acknowledgement need the owner's approval.
