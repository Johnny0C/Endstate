"""Spike (b) verification: check every generated PDF against out/manifest.json.

Checks per page: page size in points equals the requested millimetres (1 mm = 72/25.4 pt,
tolerance 0.01 pt), orientation, no raster images (pure vector), expected text is extractable,
and every font used is embedded. Also renders a few pages to PNG for a visual check.

Run with the oracle venv (has pdfplumber + pypdfium2):
    tools/app6_oracle/.venv/Scripts/python -I spikes/b-pdf/verify.py spikes/b-pdf/out
"""
import json
import sys
from pathlib import Path

import pdfplumber
import pypdfium2
from pdfminer.pdftypes import resolve1

PT_PER_MM = 72 / 25.4
TOL = 0.01


def fonts_of(page) -> list[tuple[str, bool]]:
    res = resolve1(page.page_obj.resources) or {}
    found = []
    for _, ref in (resolve1(res.get("Font")) or {}).items():
        f = resolve1(ref)
        name = str(resolve1(f.get("BaseFont")))
        desc = resolve1(f.get("FontDescriptor"))
        if desc is None and f.get("DescendantFonts"):
            desc = resolve1(resolve1(resolve1(f["DescendantFonts"])[0]).get("FontDescriptor"))
        embedded = bool(desc) and any(k in desc for k in ("FontFile", "FontFile2", "FontFile3"))
        found.append((name.strip("/'"), embedded))
    return found


def main(out_dir: str) -> int:
    out = Path(out_dir)
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    failures = 0
    print(f"{'file':28} {'page':>4} {'requested mm':>16} {'actual pt':>20} {'expected pt':>20}  checks")
    for entry in manifest:
        if not entry["ok"]:
            print(f"{entry['file']:28} generation failed: {entry['error']}")
            failures += 1
            continue
        with pdfplumber.open(out / entry["file"]) as pdf:
            if len(pdf.pages) != len(entry["pages"]):
                print(f"{entry['file']}: page count {len(pdf.pages)} != {len(entry['pages'])}")
                failures += 1
            for i, (page, want) in enumerate(zip(pdf.pages, entry["pages"]), 1):
                x0, y0, x1, y1 = (float(v) for v in page.mediabox)
                aw, ah = x1 - x0, y1 - y0
                ew, eh = want["w"] * PT_PER_MM, want["h"] * PT_PER_MM
                notes = []
                size_ok = abs(aw - ew) <= TOL and abs(ah - eh) <= TOL
                if not size_ok:
                    notes.append(f"SIZE OFF by {aw - ew:+.2f} x {ah - eh:+.2f} pt")
                if (aw > ah) != (want["w"] > want["h"]) and want["w"] != want["h"]:
                    notes.append("ORIENTATION WRONG")
                if page.images:
                    notes.append(f"{len(page.images)} RASTER IMAGES")
                # Join raw characters: extract_text() splits rotated labels (e.g. along a phase line).
                text = (page.extract_text() or "") + "".join(c["text"] for c in page.chars)
                for must in ("NATO Operational Sketch", "mm ruler", "BLUE"):
                    if must not in text:
                        notes.append(f"text missing: {must!r}")
                # jsPDF lists the 14 standard fonts on every page; only fonts that text uses matter.
                used = {c["fontname"].split("+")[-1] for c in page.chars}
                fonts = [(n, e) for n, e in fonts_of(page) if n.split("+")[-1] in used]
                not_embedded = [n for n, e in fonts if not e]
                if not_embedded:
                    notes.append(f"NOT EMBEDDED: {not_embedded}")
                ok = not notes
                failures += 0 if ok else 1
                status = "ok" if ok else "; ".join(notes)
                print(f"{entry['file']:28} {i:>4} {want['w']:>7} x {want['h']:<7} {aw:>9.2f} x {ah:<9.2f} {ew:>9.2f} x {eh:<9.2f}  {status}")
        if entry["file"] == "A4-portrait.pdf":
            print("   fonts in A4-portrait:", sorted({n for n, _ in fonts}))
    # Visual check renders.
    for name in ("A4-portrait.pdf", "A6-landscape.pdf", "custom-500x250.pdf"):
        doc = pypdfium2.PdfDocument(str(out / name))
        doc[0].render(scale=2 if "A6" in name else 1.5).to_pil().save(out / name.replace(".pdf", ".png"))
    print(f"\n{failures} page(s) failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
