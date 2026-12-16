# Endstate: brand guide

## Name
**Endstate**, one word, capital E. In the logo lockup it is set in capitals (ENDSTATE); in running text write "Endstate".
Descriptor line: *Operational sketching with APP-6(E) symbology*.

The name comes from the "Endstate" heading on the owner's planning sheet: the condition an operation works toward. It reads the same in Dutch and English.

**Do not use "NATO" in the product name, the logo or the app icon.** NATO's name and emblem belong to NATO, and using them can suggest an endorsement. The standard is referred to factually ("APP-6(E)") in the descriptor and About screen.

**Open checks (not done):** no trademark, domain or app-store search has been made for "Endstate". The owner should do this before any public release.

## The mark
Concentric rings (the end state), an amber centre (the objective) and one dark arrow arriving at it (the plan). Original geometry, drawn for this project.

## Files (svg/)
| File | Use |
|---|---|
| `lockup.svg`, `lockup-dark.svg` | Mark plus wordmark (text is outlined, no font needed). App header, splash, documents. Use the dark one on dark backgrounds. |
| `mark.svg`, `mark-dark.svg` | Mark alone, 64 px and larger. |
| `mark-small*.svg` | 32 to 64 px. Inner ring removed, strokes thickened. |
| `mark-tiny*.svg` | 16 to 32 px. Single ring. |
| `mark-mono-ink.svg`, `mark-mono-white.svg`, `lockup-mono-*.svg` | One-colour use: stamps, fax, single-colour print, watermarks. |
| `app-icon*.svg`, `../favicon.svg` | Dark rounded tile for the favicon and installed-app icon. `app-icon-maskable.svg` is full-bleed for Android maskable icons. |

Always use the SVG file that matches the size. Never scale the full mark down to 16 px.

## Clear space and minimum size
- Clear space: at least a quarter of the mark's height on every side.
- Minimum size: lockup 120 px wide; full mark 64 px; small variant 32 px; tiny variant 16 px.

## Colour
| Token | Hex | Use |
|---|---|---|
| Ink | `#1B2421` | Text, dark backgrounds, arrow |
| Field green | `#2F5D50` | Rings, accents, primary buttons |
| Light green | `#7FB3A2` | Rings and accents on dark |
| Signal amber | `#C8892B` | The objective dot and one-off highlights |
| Paper | `#EEF0EC` | App background |
| Surface / Panel / Border | `#FAFBF9` / `#E2E6E0` / `#CBD2CB` | Cards, panels, dividers |
| Muted | `#4A5651` | Secondary text (about 7:1 on surface) |

**Amber is for graphics and large accents only.** It is about 2.6:1 on Paper, so it must never carry body text or small text on light backgrounds. On Ink it is about 5.3:1.

**Brand colours are for the app interface only.** APP-6(E) symbols and tactical graphics follow the standard's own colours and must not be recoloured to match the brand. The drawing-tool colour presets are a separate feature.

## Typography
- Display and wordmark: **Space Grotesk** 500/600.
- Interface and body: **Inter** 400/500/600.
- Both are SIL Open Font License 1.1, bundled as woff2 in `fonts/` with licences. Load them locally; the app must work offline.

## Do and don't
- Do keep the mark upright, with the arrow rising from the lower left.
- Do use the dark lockup on dark backgrounds, not the light one.
- Don't recolour, rotate, outline, add shadows or stretch the mark.
- Don't put the mark inside a circle, star or shield, or combine it with any military emblem.
- Don't write "NATO" next to or inside the logo.
