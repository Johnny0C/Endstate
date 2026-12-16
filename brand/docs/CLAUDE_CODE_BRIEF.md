# Task for Claude Code: apply the Endstate brand v2 (new logo and cool palette)

Paste this whole file as your message in the project session. The brand package is the folder `endstate-brand/` that came with it. The app is already being built, so this is an update to existing work, not a first install. Keep the app's structure and only change what is listed.

## Context
- The product name is **Endstate**. This package (v2) replaces the earlier rings-and-arrow package (v1): new logo, new colours (green to cool blue-gray), plus a tagline and a footer line.
- `CLAUDE.md` is the source of project decisions, and its current status section decides how much you may build. **If a phase gate has not been approved by the owner, write no application code.** In that case do steps 0 to 3 and put the rest on the relevant checklist in `CLAUDE.md`.
- `docs/master-prompt.md` stays unchanged.

## Steps
0. **Take stock first.** Read `CLAUDE.md`. Check whether `brand/` already exists (v1) and whether the app shell, a theme file, a manifest or a splash/About screen exist yet. Tell me in one short list what you found before you change anything.
1. **Install the package.** Put this folder at `brand/` at the repo root. If a v1 `brand/` exists, replace it completely (delete the old files, do not merge). Do not edit the SVGs.
2. **Update `CLAUDE.md`.** Apply `brand/docs/CLAUDE_MD_SNIPPET.md`: it replaces the existing "Name and brand" section if there is one. Do not rewrite other decisions.
3. **Public assets.** Copy `brand/favicon.svg`, `brand/favicon.ico` and, from `brand/icons/`, `apple-touch-icon-180.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png` to the web app's `public/` folder, overwriting the v1 files of the same names. (`icon-16/32/48.png` are for reference or a Windows tile; the app does not need them.)
4. **Colours (only when an app shell or theme file exists).**
   - If the app imports `brand/css/brand.css`, the new colours come with it. If the app keeps its own copy of the tokens, replace the values with the ones in `brand.css` (light, dark, and the `prefers-color-scheme` block). Keep the existing theme-switching logic.
   - The semantic names (`--bg`, `--surface`, `--panel`, `--text`, `--text-muted`, `--border`, `--accent`, `--objective`, `--focus`) did not change. Primitives were renamed: `--es-green` to `--es-steel`, `--es-green-light` to `--es-steel-light`, `--es-amber` to `--es-orange`. Search for the old names and update any use.
   - **Search for hard-coded v1 hex values** and replace them with the variables: `#1B2421 #232E2A #2B3733 #EEF0EC #C9D2CC #3A4741 #7FB3A2 #C8892B #2F5D50 #FAFBF9 #E2E6E0 #CBD2CB #4A5651`. Report any you leave and why.
   - `--objective` is now signal orange `#E2572B` (was amber). Anything that marks the objective in the interface (the objective marker, timeline end state, and so on) uses this token.
5. **Logo, tagline and footer (only when the screens exist).**
   - Header and splash: use `brand/svg/lockup-on-dark.svg` on dark and `lockup-on-light.svg` on light. `snippets/brand-block.html` shows how to switch with CSS and no JavaScript. Inline the SVG or import it as an asset; either must work offline.
   - There are **no size variants** any more: if v1 code picks `small` or `tiny` variants by size, remove that logic. Below a 32 px lockup height use `mark-on-*.svg` instead.
   - Add the tagline and the footer line to the central strings file (values in `brand/snippets/strings.json`) and show them on the splash/About screen as in `brand-block.html`. The footer line also serves as the meta description and manifest `description`. Do not hard-code them elsewhere.
   - About screen: use `brand/snippets/about-text.md`. Mark the wording as proposed, for the owner to confirm.
6. **Head and manifest.** Use `brand/snippets/head.html` and `brand/snippets/manifest-icons.json` (name, short name, description, `theme_color` #1B2329, `background_color` #EBF0F4, icons). With `vite-plugin-pwa`, pass these values to its `manifest` option.
7. **Report back** in the normal phase report format: what changed, what was tested, what is still open.

## Rules
- **Fonts load locally.** Bundle the woff2 files in `brand/fonts/`; nothing from Google Fonts or a CDN. Keep the licence files with them and list the fonts in a Licences view.
- **Brand colours are interface-only.** APP-6(E) symbols and tactical graphics keep the standard's colours, and the drawing-tool colour presets are a separate feature. Do not recolour any symbol to match the brand.
- **Signal orange is for graphics only, never text.** Contrast figures are in `docs/BRAND.md`.
- **Do not alter the logo.** No recolouring, rotating, outlining or stretching, no extra emblem, circle or star around it.
- **No "NATO" in the product name, logo or icons.** NATO appears only as the factual reference to the standard (APP-6(E)) and in the acknowledgement text.
- **Do not change the project file extension.** `CLAUDE.md` may still list `.nsk` from the old working title. Raise it with the owner; the suggestion is `.endstate`.

## Acceptance checks
- Header or splash, favicon and installed icon all show the new mark. No reference to a removed v1 file remains (`mark-small`, `mark-tiny`, `lockup.svg`, `lockup-dark.svg`, `app-icon-tiny`).
- A search for the v1 hex values listed in step 4 finds nothing in the app source (it may remain in `brand/docs/BRAND.md`).
- Window title, header, manifest and About screen show "Endstate"; the tagline and footer line come from the strings file and appear nowhere as copies.
- The app works with the network off: no font or asset request leaves the origin (check the browser's network panel).
- The installed PWA shows the correct icon (a maskable one on Android) and the dark `theme_color`.
- Text meets 4.5:1 contrast in both light and dark themes; orange is used only for graphics.

## Open items to remind the owner about
- No trademark, domain or app-store search has been done for "Endstate".
- The About-screen wording and the NATO acknowledgement need the owner's approval.
- The light theme is derived from the owner's dark tokens and has not been reviewed.
- The objective colour changed from amber to orange. To go back to amber, change the `--objective` token and ask for the logo's orange square to be regenerated, so the two stay equal.
