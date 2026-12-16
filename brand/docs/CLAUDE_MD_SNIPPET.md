Append this section to the project's `CLAUDE.md` (and replace any working title such as "NATO Operational Sketch Tool" in the heading with "Endstate"; keep `docs/master-prompt.md` unchanged as the original specification).

---

## Name and brand

- Product name: **Endstate** (one word). Descriptor: "Operational sketching with APP-6(E) symbology". The master prompt's title "NATO Operational Sketch Tool" was a working title; do not use "NATO" in the product name, logo, icons or window title.
- Brand package: `brand/` (logo SVGs, icons, fonts, `css/brand.css`, `docs/BRAND.md`). Read `brand/docs/BRAND.md` before touching any branding.
- The product name lives in ONE constant (e.g. `APP_NAME` in the central strings file). Never hard-code it elsewhere.
- Use the logo SVG variant that matches the display size (full / small / tiny). Do not edit or recolour the SVGs.
- Brand colours apply to the app interface only. APP-6(E) symbols and tactical graphics keep the standard's colours.
- Fonts (Space Grotesk, Inter) are bundled from `brand/fonts/`. Nothing loads from Google Fonts or any CDN.
- About screen text: `brand/snippets/about-text.md` (proposed wording, the owner confirms). It acknowledges NATO as the source of the standard and states that Endstate is independent and not endorsed by NATO.
- Open item: no trademark, domain or app-store search for "Endstate" has been done. Remind the owner before any public release.
- Open item: the project file extension proposed as `.nsk` came from the old working title. Do not change it silently; ask the owner. Suggested: `.endstate`.
