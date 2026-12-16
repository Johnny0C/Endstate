"""Reads the draw rules of the lines and areas of symbol set 25 (Chapter 8) into a local test file.

Usage:
    tools/app6_oracle/.venv/Scripts/python tools/app6_oracle/draw_rules.py reference/APP-06_EdE_V1.pdf

Writes out/draw-rules.json (git-ignored: text of the standard, for local use only, never shipped).
data/app6e-v1/graphics.json was written by hand with it and with the templates as pictures.

A draw-rule cell can be merged across several symbols, so it counts for every code beside its height.
A rule that runs on over the next page is joined to the rule of the same code there.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pdfplumber

HERE = Path(__file__).parent
PAGE_OFFSET = 34
FIRST, LAST = 396, 662  # printed pages; after these, other chapters use the same numbers


def clean(x: str | None) -> str:
    return re.sub(r"\s+", " ", x or "").strip()


def main(pdf_path: str) -> None:
    root = HERE.parent.parent
    code_list = json.loads((root / "data/app6e-v1/codelist.json").read_text(encoding="utf8"))
    entities = next(s for s in code_list["symbolSets"] if s["code"] == "25")["entities"]
    wanted = {e["code"] for e in entities if e.get("geometry", {}).get("kind") != "point"}
    rules: dict[str, dict] = {}
    with pdfplumber.open(pdf_path) as pdf:
        for printed in range(FIRST, LAST + 1):
            page = pdf.pages[printed + PAGE_OFFSET - 1]
            # Codes outside the first column are cross-references.
            codes = [w for w in page.extract_words() if w["text"] in wanted and w["x0"] < 135]
            if codes:
                for table in page.find_tables():
                    for cell in table.cells:
                        if cell[0] < 135 or cell[2] - cell[0] < 30:
                            continue
                        beside = [w["text"] for w in codes if cell[1] <= w["top"] <= cell[3]]
                        if not beside:
                            continue
                        text = clean(page.crop(cell).extract_text())
                        if not re.search(r"anchor|point|size|shape|orientation|rule", text, re.I) or len(text) < 25:
                            continue
                        for code in beside:
                            row = rules.setdefault(code, {"page": printed, "text": ""})
                            if text not in row["text"]:
                                row["text"] = clean(row["text"] + " " + text)
            page.close()
    (HERE / "out").mkdir(exist_ok=True)
    (HERE / "out" / "draw-rules.json").write_text(json.dumps(rules, indent=1, ensure_ascii=False), encoding="utf8")
    real = {e["code"] for e in entities if not e["trainingOnly"]} & wanted
    print(f"{len(rules)} codes with a rule; without: {' '.join(sorted(real - rules.keys()))}")


if __name__ == "__main__":
    main(sys.argv[1])
