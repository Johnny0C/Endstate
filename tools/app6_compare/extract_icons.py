"""Cuts the standard's symbol pictures out of the PDF, for comparison on this computer only.

Usage: tools/app6_oracle/.venv/Scripts/python tools/app6_compare/extract_icons.py reference/APP-06_EdE_V1.pdf

Writes out/icons/<set>-<code>-<n>.png and out/icons.json. The out folder is git-ignored: the pictures
are the standard's own and are never committed or shipped. In the symbol tables each row has the code
in the first column and its picture(s) to the right. Chapter 8 has two: the template with its field
letters, then an example.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

import pdfplumber
import pypdfium2

PAGE_OFFSET = 34  # PDF page = printed page + 34
# Symbol set: printed pages of its main icon tables (3-2, 3-7, 3-11, 3-16, 4-2 and 4-3, 7-2, chapter 8).
TABLES = {
    "10": (109, 147),
    "11": (171, 173),
    "15": (179, 217),
    "20": (227, 245),
    "27": (255, 266),
    "40": (367, 386),
    "25": (399, 662),
}
# Pictures in a row that cannot be matched by itself: Boundary has its own above each other (p. 399), and the
# others are drawn on the page instead of placed as an image.
EXTRA = {
    "25:110100": (399, [(173, 308, 513, 498), (168, 508, 518, 700)]),
    "25:190100": (461, [(167, 473, 304, 545), (380, 473, 538, 545)]),
    "25:190200": (462, [(167, 170, 304, 235), (380, 170, 538, 235)]),
    "25:218400": (497, [(169, 372, 308, 442), (400, 372, 548, 450)]),
}
SCALE = 3  # 216 dpi

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "app6_oracle"))
from extract import row_rules  # noqa: E402
OUT = HERE / "out"


def chapter8_lines(page) -> list[float]:
    """Y positions of the row lines in a chapter 8 table.

    row_rules() of the Annex A extractor does not work there: small boxes inside the pictures look
    like column lines, and the third column may span two rows. A row line here runs without a gap
    through the whole first column (the boxes around lines of text stop short of the column lines)
    and covers at least three quarters of the table.
    """
    heights: dict[int, float] = defaultdict(float)
    for e in page.edges:
        if e["orientation"] == "v":
            heights[round(e["x0"])] += e["height"]
    tall = sorted(x for x, h in heights.items() if h > 100)
    if not tall:
        return []
    left, right = tall[0], tall[-1]
    second = next((x for x in tall if x > left + 30), right)
    groups: list[list[dict]] = []
    for e in sorted((e for e in page.edges if e["orientation"] == "h"), key=lambda e: e["top"]):
        if groups and e["top"] - groups[-1][0]["top"] <= 1:
            groups[-1].append(e)
        else:
            groups.append([e])
    ys: list[float] = []
    for g in groups:
        covered, end, unbroken = 0.0, left - 1.0, left - 1.0
        for e in sorted(g, key=lambda e: e["x0"]):
            if e["x0"] <= unbroken + 1.5:
                unbroken = max(unbroken, e["x1"])
            covered += max(0.0, e["x1"] - max(e["x0"], end))
            end = max(end, e["x1"])
        if unbroken >= second + 2 and covered >= 0.75 * (right - left):
            y = sum(e["top"] for e in g) / len(g)
            if not ys or y - ys[-1] > 3:
                ys.append(y)
    return ys


def rows_of(page, codes: set[str], find_lines) -> list[tuple[str, list[tuple[float, float, float, float]]]]:
    """Each code on a page with the boxes of the pictures in its table row, from left to right."""
    words = [w for w in page.extract_words() if re.fullmatch(r"\d{6}", w["text"]) and w["text"] in codes]
    # Codes outside the first column are cross-references in remarks.
    words = [w for w in words if w["x0"] < 135]
    images = [i for i in page.images if i["x1"] - i["x0"] > 12 and i["bottom"] - i["top"] > 12]
    rules = [0.0, *sorted(find_lines(page)), float(page.height)]
    out = []
    for top, bottom in zip(rules, rules[1:]):
        inside = [w["text"] for w in words if top <= (w["top"] + w["bottom"]) / 2 < bottom]
        boxes = [
            (i["x0"], i["top"], i["x1"], i["bottom"]) for i in images if top <= (i["top"] + i["bottom"]) / 2 < bottom
        ]
        # Two codes in one row would make the match a guess: leave both without a picture.
        if len(inside) == 1 and boxes:
            out.append((inside[0], sorted(boxes)))
    return out


def cut_extra(renderer, index: dict[str, dict]) -> None:
    for key, (printed, boxes) in EXTRA.items():
        bitmap = renderer[printed + PAGE_OFFSET - 1].render(scale=SCALE).to_pil().convert("RGB")
        files = [f"{key.replace(':', '-')}-{n}.png" for n in range(1, len(boxes) + 1)]
        for name, box in zip(files, boxes):
            bitmap.crop([v * SCALE for v in box]).save(OUT / "icons" / name)
        index[key] = {"page": printed, "files": files}


def main(pdf_path: str) -> None:
    root = HERE.parent.parent
    code_list = json.loads((root / "data/app6e-v1/codelist.json").read_text(encoding="utf8"))
    shutil.rmtree(OUT / "icons", ignore_errors=True)
    (OUT / "icons").mkdir(parents=True)
    index: dict[str, dict] = {}
    renderer = pypdfium2.PdfDocument(pdf_path)
    with pdfplumber.open(pdf_path) as pdf:
        for symbol_set in code_list["symbolSets"]:
            s = symbol_set["code"]
            codes = {e["code"] for e in symbol_set["entities"]}
            first, last = TABLES[s]
            find_lines = chapter8_lines if s == "25" else lambda page: row_rules(page, 0, page.height)
            for printed in range(first, last + 1):
                page = pdf.pages[printed + PAGE_OFFSET - 1]
                rows = [(c, b) for c, b in rows_of(page, codes, find_lines) if b and f"{s}:{c}" not in index]
                if rows:
                    bitmap = renderer[printed + PAGE_OFFSET - 1].render(scale=SCALE).to_pil().convert("RGB")
                for code, boxes in rows:
                    files = []
                    for n, (x0, y0, x1, y1) in enumerate(boxes[:2], 1):
                        name = f"{s}-{code}-{n}.png"
                        bitmap.crop([round(v * SCALE) for v in (x0, y0, x1, y1)]).save(OUT / "icons" / name)
                        files.append(name)
                    index[f"{s}:{code}"] = {"page": printed, "files": files}
                page.close()
            usable = {
                e["code"]
                for e in symbol_set["entities"]
                if not e["trainingOnly"] and e.get("geometry", {}).get("kind") == "point"
            }
            missing = sorted(c for c in usable if f"{s}:{c}" not in index)
            print(f"set {s}: {len(usable) - len(missing)}/{len(usable)} point symbols; without a picture: {' '.join(missing)}")
    cut_extra(renderer, index)
    (OUT / "icons.json").write_text(json.dumps(index, indent=1), encoding="utf8")


if __name__ == "__main__":
    main(sys.argv[1])
