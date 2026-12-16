# Endstate: brand guide (v2)

## Name, tagline, footer line
- **Endstate**, one word, capital E. In the lockup it is set in capitals (ENDSTATE); in running text write "Endstate".
- **Tagline:** *From mission to end state.* Shown under the logo on the splash and About screens. Two words "end state" on purpose: the standard English spelling, easy for non-native readers.
- **Footer line:** *Operational sketching with APP-6(E) symbology.* Small print at the bottom of the splash and About screens, and the meta description. It is the factual description of the product.
- **Do not use "NATO" in the product name, the logo or the app icon.** The name and emblem belong to NATO, and using them can suggest an endorsement. The standard is named factually ("APP-6(E)") in the footer line and the About screen.
- **Open check (not done):** no trademark, domain or app-store search has been made for "Endstate". The owner should do this before any public release.

## The mark
A square plate with a rising arrow cut out of it, arriving at one orange square: the plan reaching its objective. The arrow is a true cut-out, so the plate colour shows through whatever is behind it. One solid arrow at every size; there are no size variants. Original geometry, drawn for this project. Wordmark: Space Grotesk SemiBold, capitals, wide tracking, outlined to paths (no font needed).

## Files (svg/)
| File | Use |
|---|---|
| `lockup-on-light.svg` | Mark plus wordmark on light backgrounds (slate plate, ink text). |
| `lockup-on-dark.svg` | Mark plus wordmark on dark backgrounds (paper plate, paper text). App header and splash in the dark theme. |
| `mark-on-light.svg`, `mark-on-dark.svg` | Mark alone, same colours. Use when the lockup would be too small. |
| `wordmark-ink.svg`, `wordmark-paper.svg` | Wordmark alone, for rare cases where the mark sits elsewhere. |
| `mark-mono-*.svg`, `lockup-mono-*.svg` | One colour (ink or paper): stamps, fax, single-colour print, watermarks. The orange square becomes a square within a square. |
| `app-icon.svg` (and `../favicon.svg`) | Rounded slate tile for the favicon and installed-app icon. |
| `app-icon-square.svg` | Full-bleed square, source of the Apple touch icon. |
| `app-icon-maskable.svg` | Full-bleed with the artwork inside the safe zone, source of the Android maskable icons. |

## Clear space and minimum size
- Clear space: at least a quarter of the mark's height on every side.
- Minimum size: lockup 32 px high (the letters are then about 9 px tall); below that use the mark alone. Mark alone: 16 px.

## Tagline and footer layout
- Tagline: Space Grotesk 500, about one eighth of the lockup's height (24 px under a 190 px lockup), colour `--text-muted`, left edge aligned with the plate. Never smaller than 14 px.
- Footer line: Inter 400, 13 px, colour `--text-muted` at 75% opacity, under a 1 px `--border` rule.
- Reference markup: `snippets/brand-block.html`; helper classes `.es-tagline` and `.es-footer-line` are in `css/brand.css`.

## Colour
The interface is a cool blue-gray. Lightness is the same as v1, so contrast is unchanged; only the hue moved from green to blue-gray.

### Dark theme
| Token | Hex | Was (v1) |
|---|---|---|
| `--bg` | `#1B2329` | `#1B2421` |
| `--surface` | `#232C35` | `#232E2A` |
| `--panel` | `#2B353E` | `#2B3733` |
| `--text` | `#EBF0F4` | `#EEF0EC` |
| `--text-muted` | `#C9D0D7` | `#C9D2CC` |
| `--border` | `#39454F` | `#3A4741` |
| `--accent`, `--focus` | `#7DAFBF` | `#7FB3A2` |
| `--objective` | `#E2572B` | `#C8892B` (amber) |

### Light theme (derived the same way; not reviewed by the owner yet)
| Token | Hex |
|---|---|
| `--bg` | `#EBF0F4` |
| `--surface` | `#F7F9FB` |
| `--panel` | `#DFE6EC` |
| `--text` | `#1B2329` |
| `--text-muted` | `#4A545E` |
| `--border` | `#C8D1D9` |
| `--accent`, `--focus` | `#2C5A68` |
| `--objective` | `#E2572B` |

### Logo colours
Plate (`--brand-plate`) `#2B3A47`, paper `#EBF0F4`, ink `#1B2329`, objective `#E2572B`.

### Contrast (WCAG ratios)
- Dark: text on page 13.9:1, muted 10.2:1, accent 6.6:1 (on panel 5.2:1).
- Light: text 13.9:1, muted 6.7:1, accent 6.6:1.
- **Signal orange is for graphics only.** It is 4.3:1 on the dark page, 3.3:1 on the dark panel and 3.2:1 on the light page, so it must never carry text. On the logo plate it is 3.1:1.

**Brand colours are for the app interface only.** APP-6(E) symbols and tactical graphics follow the standard's own colours and must not be recoloured to match the brand. The drawing-tool colour presets are a separate feature.

## Typography
- Display, wordmark and tagline: **Space Grotesk** 500/600.
- Interface and body: **Inter** 400/500/600.
- Both are SIL Open Font License 1.1, bundled as woff2 in `fonts/` with licences. Load them locally; the app must work offline.

## Do and don't
- Do keep the mark upright, with the arrow rising from the lower left to the upper right.
- Do use the `-on-dark` files on dark backgrounds and the `-on-light` files on light ones.
- Don't recolour, rotate, outline, add shadows or stretch the mark. Don't change the orange square.
- Don't put the mark inside a circle, star or shield, or combine it with any military emblem or APP-6 symbol frame.
- Don't write "NATO" next to or inside the logo.

## What changed from v1
v1 was a rings-and-arrow mark in green and amber. v2 replaces it: new mark, new lockups, new icons, cool blue-gray palette, new tagline and footer line. v1 files (`mark-small*`, `mark-tiny*`, `lockup.svg`, `lockup-dark.svg`, `app-icon-tiny.svg`, ...) no longer exist and must not be referenced.
