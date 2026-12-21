"""Cuts the standard's pictures of the sector modifiers, frames and amplifiers out of the PDF (stage 9.3).

Usage: tools/app6_oracle/.venv/Scripts/python tools/app6_compare/extract_modifiers.py reference/APP-06_EdE_V1.pdf

Writes out/modifiers/<set>-<sector>-<code>.png (set "common": tables 1-3 and 1-4), out/figures/<page>-<n>.png and
out/modifiers.json. The out folder is git-ignored, like the pictures of extract_icons.py: they are the standard's own.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import pdfplumber
import pypdfium2
from PIL import ImageOps

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "app6_oracle"))
from extract import row_rules  # noqa: E402

OUT = HERE / "out"
SCALE = 3
# PDF pages (printed page + 34): set, sector, first, last.
TABLES = [
    ("common", 1, 42, 51), ("common", 2, 52, 55),
    ("10", 1, 182, 192), ("10", 2, 193, 203),
    ("11", 1, 207, 209), ("11", 2, 209, 209),
    ("15", 1, 253, 253), ("15", 2, 254, 254),
    ("20", 1, 280, 280), ("20", 2, 281, 282),
    ("27", 1, 301, 304), ("27", 2, 305, 310),
    ("40", 1, 421, 423),
]  # fmt: skip
# Frames, status, HQ, task force, feint/dummy, echelon, mobility, leadership: every picture on these pages, and for
# the tables that are drawn on the page instead of placed as images, every cell: <page>-r<row>c<column>.
FIGURES = [38, 40, 41, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 100, 105, 311]
DRAWN = {40, 41, 83, 84, 91, 92, 93, 94, 105}
# The identities (table 1-1) and present/planned (table 1-2): their rows run through the cells' borders, so by place.
COLUMNS = {
    40: {"10": (321, 374), "15": (380, 445), "20": (445, 511), "40": (582, 635), "27": (647, 701)},
    41: {"10": (180, 236), "15": (236, 293), "20": (293, 353), "40": (407, 464), "27": (464, 520)},
}
ROWS = {
    40: {"identity0": (125, 174), "identity1": (175, 224), "identity2": (227, 276), "identity3": (277, 325),
         "identity4": (325, 373), "identity5": (375, 424), "identity6": (425, 475)},
    41: {"status0": (374, 419), "status1": (422, 469)},
}  # fmt: skip


def main(pdf_path: str) -> None:
    for name in ("modifiers", "figures"):
        shutil.rmtree(OUT / name, ignore_errors=True)
        (OUT / name).mkdir(parents=True)
    index: dict[str, dict] = {}
    renderer = pypdfium2.PdfDocument(pdf_path)
    bitmap = lambda n: renderer[n - 1].render(scale=SCALE).to_pil().convert("RGB")  # noqa: E731
    with pdfplumber.open(pdf_path) as pdf:
        for symbol_set, sector, first, last in TABLES:
            column = None
            for n in range(first, last + 1):
                page = pdf.pages[n - 1]
                words = page.extract_words()
                images = [i for i in page.images if i["x1"] - i["x0"] > 12 and i["bottom"] - i["top"] > 12]
                picture = None
                square = [i for i in images if 60 < i["x1"] - i["x0"] < 80]
                if square:
                    column = (square[-1]["x0"], square[-1]["x1"])
                if symbol_set == "common":
                    codes = [w for w in words if re.fullmatch(r"\d{3}", w["text"]) and w["x0"] < 90]
                else:
                    # "10" and below or beside it "01": set and modifier, in the first two columns.
                    codes = [w for w in words if re.fullmatch(r"\d{2}", w["text"]) and 95 < w["x0"] < 135]
                rules = [0.0, *sorted(row_rules(page, 0, page.height)), float(page.height)]
                middle = lambda x: (x["top"] + x["bottom"]) / 2  # noqa: E731
                for top, bottom in zip(rules, rules[1:]):
                    row = [w for w in codes if top <= middle(w) < bottom]
                    boxes = [i for i in images if top <= middle(i) < bottom]
                    for w in row:
                        key = f"{symbol_set}-{sector}-{w['text']}"
                        if key in index:
                            continue
                        # Some rows have no line between them: the nearest picture is this row's.
                        near = [i for i in boxes if min(row, key=lambda o: abs(middle(o) - middle(i))) is w]
                        if near:
                            i = max(near, key=lambda i: i["x0"])
                            b = [i[k] for k in ("x0", "top", "x1", "bottom")]
                        elif column and bottom - top < 160:
                            # Drawn on the page instead of placed as an image: the picture column of the row.
                            centre = (top + bottom) / 2 if len(row) == 1 else middle(w)
                            b = [column[0] - 4, max(top + 1, centre - 42), column[1] + 4, min(bottom - 1, centre + 42)]
                        else:
                            continue
                        picture = picture or bitmap(n)
                        file = f"{key}.png"
                        picture.crop([round(v * SCALE) for v in b]).save(OUT / "modifiers" / file)
                        index[key] = {"page": n - 34, "file": file, **({} if near else {"drawn": True})}
                page.close()
        for n in FIGURES:
            page = pdf.pages[n - 1]
            boxes = [
                (i["x0"], i["top"], i["x1"], i["bottom"])
                for i in page.images
                if i["x1"] - i["x0"] > 20 and i["bottom"] - i["top"] > 12
            ]
            sheet = bitmap(n)
            for k, b in enumerate(sorted(boxes, key=lambda b: (round(b[1] / 20), b[0])), 1):
                if n not in DRAWN:
                    sheet.crop([round(v * SCALE) for v in b]).save(OUT / "figures" / f"{n}-{k}.png")
            for t, table in enumerate(page.find_tables() if n in DRAWN else []):
                for r, row in enumerate(table.rows):
                    for c, cell in enumerate(row.cells):
                        # A little inside the cell, without its border.
                        if cell and cell[2] - cell[0] > 12 and cell[3] - cell[1] > 12:
                            b = [cell[0] + 1, cell[1] + 1, cell[2] - 1, cell[3] - 1]
                            name = f"{n}-{'' if t == 0 else f't{t}'}r{r}c{c}.png"
                            cut = sheet.crop([round(v * SCALE) for v in b])
                            if n == 91:  # The echelons: small signs in a wide cell.
                                ink = ImageOps.invert(cut.convert("L")).getbbox() or (0, 0, *cut.size)
                                cut = ImageOps.expand(cut.crop(ink), border=(30, 12), fill="white")
                            cut.save(OUT / "figures" / name)
            for row, (top, bottom) in ROWS.get(n, {}).items():
                for symbol_set, (left, right) in COLUMNS[n].items():
                    b = [left + 1, top + 1, right - 1, bottom - 1]
                    sheet.crop([round(v * SCALE) for v in b]).save(OUT / "figures" / f"{row}-{symbol_set}.png")
            page.close()
    (OUT / "modifiers.json").write_text(json.dumps(index, indent=1), encoding="utf8")
    code_list = json.loads((HERE.parent.parent / "data/app6e-v1/codelist.json").read_text(encoding="utf8"))
    for s in code_list["symbolSets"]:
        for sector in (1, 2):
            table = s[f"sector{sector}"]
            if not table or s["code"] == "25":
                continue
            codes = [m["code"] for m in table["modifiers"] if m["code"] != "00"]
            missing = [c for c in codes if f"{s['code']}-{sector}-{c}" not in index]
            print(f"set {s['code']} sector {sector}: {len(codes) - len(missing)}/{len(codes)}; without a picture: {' '.join(missing)}")
    print("common:", sum(k.startswith("common") for k in index), "figures:", len(list((OUT / "figures").iterdir())))


if __name__ == "__main__":
    main(sys.argv[1])
