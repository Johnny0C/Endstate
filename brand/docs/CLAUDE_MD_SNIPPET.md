Apply this to the project's `CLAUDE.md`. If a "Name and brand" section already exists (v1), replace it with the section below. Keep `docs/master-prompt.md` unchanged as the original specification.

---

## Name and brand

- Product name: **Endstate** (one word). Tagline: "From mission to end state." Footer line / descriptor: "Operational sketching with APP-6(E) symbology". The master prompt's title "NATO Operational Sketch Tool" was a working title; do not use "NATO" in the product name, logo, icons or window title.
- Brand package (v2): `brand/` (logo SVGs, icons, fonts, `css/brand.css`, `docs/BRAND.md`). Read `brand/docs/BRAND.md` before touching any branding. It replaces the v1 rings-and-arrow package; v1 files must not be referenced.
- Name, tagline and footer line live in ONE central strings file (values in `brand/snippets/strings.json`). Never hard-code them elsewhere.
- One mark at every size, no size variants. Use the `-on-dark` or `-on-light` SVG that matches the background. Do not edit or recolour the SVGs.
- Colours: cool blue-gray interface (tokens in `brand/css/brand.css`, light and dark). Signal orange `#E2572B` is the `--objective` colour and is for graphics only, never text. Brand colours apply to the app interface only; APP-6(E) symbols and tactical graphics keep the standard's colours.
- Fonts (Space Grotesk, Inter) are bundled from `brand/fonts/`. Nothing loads from Google Fonts or any CDN.
- About screen text: `brand/snippets/about-text.md` (proposed wording, the owner confirms). It acknowledges NATO as the source of the standard and states that Endstate is independent and not endorsed by NATO.
- Open item: no trademark, domain or app-store search for "Endstate" has been done. Remind the owner before any public release.
- Open item: the project file extension proposed as `.nsk` came from the old working title. Do not change it silently; ask the owner. Suggested: `.endstate`.
- Open item: the light theme tokens are derived from the owner's dark tokens and have not been reviewed.
