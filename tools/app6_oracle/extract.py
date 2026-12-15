"""Extract the APP-6(E) Annex A Symbol Identification Code tables into a local test oracle, with the
amplifier fields of Table 1-5 and the control measures that may be rotated (Chapter 8).

Usage:
    python -I tools/app6_oracle/extract.py reference/APP-06_EdE_V1.pdf

Writes tools/app6_oracle/out/oracle.json (git-ignored: derived text of the standard,
for local testing only, never shipped).

Method: each table row in Annex A is bounded by horizontal rules. For every page we
locate the code column from the position of its numeric codes and the nearest vertical
rules, cut the page into bands at the horizontal rules that cross the code column, and
read name (left of the code column), code and remarks (right of it) from each band.
Rows with no code (headers, titles) are skipped. Bands with more than one code are
reported as anomalies rather than guessed.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import pdfplumber

PAGE_OFFSET = 34  # 1-based PDF page = printed page + 34 (verified on printed p.7 and Annex A)
ANNEX_FIRST, ANNEX_LAST = 693, 796  # printed pages

# Table id -> (symbol set, kind, code length)
TABLES: dict[str, tuple[str, str, int]] = {
    "A-4": ("--", "symbol_set", 2),
    "A-20": ("10", "entity", 6), "A-21": ("10", "mod1", 2), "A-22": ("10", "mod2", 2),
    "A-23": ("11", "entity", 6), "A-24": ("11", "mod1", 2), "A-25": ("11", "mod2", 2),
    "A-26": ("15", "entity", 6), "A-27": ("15", "mod1", 2), "A-28": ("15", "mod2", 2),
    "A-29": ("20", "entity", 6), "A-30": ("20", "mod1", 2), "A-31": ("20", "mod2", 2),
    "A-32": ("25", "entity", 6), "A-33": ("25", "mod1", 2), "A-34": ("25", "mod2", 2),
    "A-35": ("27", "entity", 6), "A-36": ("27", "mod1", 2), "A-37": ("27", "mod2", 2),
    "A-45": ("40", "entity", 6), "A-46": ("40", "mod1", 2),
    "A-50": ("common", "mod1", 3), "A-51": ("common", "mod2", 3),
}

TITLE_RE = re.compile(r"^Table (A-\d+):")


def lines_of(words: list[dict], tol: float = 3.0) -> list[list[dict]]:
    """Group words into visual lines by their top coordinate."""
    out: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])):
        if out and abs(out[-1][0]["top"] - w["top"]) <= tol:
            out[-1].append(w)
        else:
            out.append([w])
    return [sorted(l, key=lambda w: w["x0"]) for l in out]


def text_of(words: list[dict]) -> str:
    s = " ".join(" ".join(w["text"] for w in l) for l in lines_of(words)).strip()
    s = re.sub(r"(\w)[-–] (\w)", r"\1-\2", s)  # undo line breaks after a hyphen ("Anti- handling")
    return s.replace("/ ", "/")  # undo line breaks after a slash


def table_titles(page) -> list[tuple[float, str]]:
    found = []
    for l in lines_of(page.extract_words()):
        m = TITLE_RE.match(" ".join(w["text"] for w in l))
        if m:
            found.append((l[0]["top"], m.group(1)))
    return found


def row_rules(page, top: float, bottom: float) -> list[float]:
    """Y positions of real row rules: horizontal segments that together span >= 90% of the table.

    The PDF also draws a small box around each line of cell text; those cover only one or a few
    columns at a given height and are ignored by the coverage test.
    """
    vs = [e for e in page.edges if e["orientation"] == "v" and e["height"] > 8
          and e["bottom"] > top and e["top"] < bottom]
    if not vs:
        return []
    tx0, tx1 = min(e["x0"] for e in vs), max(e["x0"] for e in vs)
    hs = sorted((e for e in page.edges if e["orientation"] == "h" and top - 2 <= e["top"] <= bottom + 2),
                key=lambda e: e["top"])
    groups: list[list[dict]] = []
    for e in hs:
        if groups and e["top"] - groups[-1][-1]["top"] <= 1.0:
            groups[-1].append(e)
        else:
            groups.append([e])
    # Interior column lines. A real row rule also covers the joint where it crosses each of them;
    # the per-line text boxes stop short of the column lines (they reach about 98% coverage, which
    # the 90% test alone mistook for rules and so split tall cells into several rows).
    joints: list[float] = []
    for x in sorted(e["x0"] for e in vs):
        if tx0 + 2 < x < tx1 - 2 and (not joints or x - joints[-1] > 3):
            joints.append(x)
    ys: list[float] = []
    for g in groups:
        if not all(any(e["x0"] - 0.6 <= j <= e["x1"] + 0.6 and e["x1"] - e["x0"] < 4 or
                       e["x0"] < j - 1 and e["x1"] > j + 1 for e in g) for j in joints):
            continue
        covered, end = 0.0, tx0
        for e in sorted(g, key=lambda e: e["x0"]):
            s, t = max(e["x0"], end), min(e["x1"], tx1)
            if t > s:
                covered += t - s
                end = t
        if covered >= 0.9 * (tx1 - tx0):
            y = sum(e["top"] for e in g) / len(g)
            if not ys or y - ys[-1] > 3:  # thick rules are drawn as several close segments
                ys.append(y)
    return ys


def parse_region(page, top: float, bottom: float, code_len: int, anomalies: list, tid: str, printed: int):
    words = [w for w in page.extract_words() if top <= w["top"] < bottom]
    codes = [w for w in words if re.fullmatch(rf"\d{{{code_len}}}", w["text"])]
    if not codes:
        return []
    cx0 = min(w["x0"] for w in codes)
    cx1 = max(w["x1"] for w in codes)
    vx = sorted({round(e["x0"]) for e in page.edges if e["orientation"] == "v" and e["height"] > 8})
    left = max([x for x in vx if x <= cx0 + 1], default=cx0 - 2)
    right = min([x for x in vx if x >= cx1 - 1], default=cx1 + 2)
    hy = row_rules(page, top, bottom)
    bands = list(zip(hy, hy[1:]))
    rows = []
    for y0, y1 in bands:
        bw = [w for w in words if y0 - 0.5 <= (w["top"] + w["bottom"]) / 2 < y1]
        cw = [w for w in bw if left <= (w["x0"] + w["x1"]) / 2 <= right]
        digits = "".join(w["text"] for w in sorted(cw, key=lambda w: (w["top"], w["x0"])) if w["text"].isdigit())
        if not digits:
            continue
        if len(digits) != code_len:
            anomalies.append({"table": tid, "page": printed, "issue": "code length", "raw": digits,
                              "text": text_of(bw)})
            continue
        name = text_of([w for w in bw if (w["x0"] + w["x1"]) / 2 < left])
        remarks = text_of([w for w in bw if (w["x0"] + w["x1"]) / 2 > right])
        rows.append({"code": digits, "name": name, "remarks": remarks, "page": printed})
    return rows


def level_of(code: str) -> str:
    if code[2:] == "0000":
        return "entity"
    if code[4:] == "00":
        return "type"
    return "subtype"


# ---- Code fields, amplifier fields and rotation (Phase 4, stage 4.1) ----
#
# These tables have another shape (digits in two columns, merged cells), so they are read with
# pdfplumber's own table finder. Every table is checked against the shape seen when this was written;
# anything unexpected stops the script instead of giving a guess.

def clean(x) -> str:
    s = re.sub(r"\s+", " ", x or "").strip()
    s = re.sub(r"(\w)[-–] (\w)", r"\1-\2", s)
    return s.replace("/ ", "/")


def table_rows(pdf, printed: int, title: str) -> list[list[str]]:
    """Rows (non-empty cells only) of the tables on a page whose first cell starts with `title`."""
    out = []
    for t in pdf.pages[printed + PAGE_OFFSET - 1].extract_tables():
        if clean(t[0][0]).startswith(title + ":"):
            out += [row for row in ([c for c in (clean(x) for x in r) if c] for r in t[1:]) if row]
    if not out:
        raise SystemExit(f"{title} not found on printed page {printed}")
    return out


def named(name: str) -> dict:
    """Splits off a footnote number ("EXERCISE1")."""
    m = re.fullmatch(r"(.*[A-Z])(\d)", name)
    return {"name": m.group(1), "footnote": m.group(2)} if m else {"name": name}


def sidc_fields(pdf) -> dict:
    context, identity, group = [], [], None
    for r in table_rows(pdf, 695, "Table A-2"):
        if r in (["Context"], ["Standard Identity"]):
            group = r[0]
        elif len(r) == 2 and re.fullmatch(r"\d", r[1]):
            (context if group == "Context" else identity).append({"code": r[1], **named(r[0]), "page": 695})

    groups = {}
    for r in table_rows(pdf, 696, "Table A-3"):
        if len(r) == 2 and r[0] != "Standard Identity Group":
            groups[r[0]] = r[1]

    def single(title: str) -> list[dict]:
        return [{"code": r[1], "name": r[0], "page": 700} for r in table_rows(pdf, 700, title)
                if len(r) == 2 and re.fullmatch(r"\d", r[1])]

    amplifier, tens, heading = [], None, None
    for printed in (701, 702):
        for r in table_rows(pdf, printed, "Table A-8"):
            if r[0] == "Description":
                continue
            if len(r) == 3:  # "UNKNOWN 0 0"
                amplifier.append({"code": r[1] + r[2], "name": r[0], "page": printed})
            elif len(r) == 2 and re.match(r"(ECHELON AT|EQUIPMENT MOBILITY|NAVAL TOWED|LEADERSHIP)", r[0]):
                heading, tens = r
            elif len(r) == 2:
                amplifier.append({"code": tens + r[1], "name": r[0], "group": heading, "page": printed})
    version = [r for r in table_rows(pdf, 695, "Table A-1") if "APP-06(E)(1)" in r]
    out = {"version": "".join(version[0][:2]), "context": context, "standardIdentity": identity,
           "standardIdentityGroups": groups, "status": single("Table A-6"),
           "hqTfDummy": single("Table A-7"), "amplifier": amplifier}
    sizes = {k: len(v) for k, v in out.items() if isinstance(v, list)}
    print(f"code fields: {sizes}")
    if sizes != {"context": 9, "standardIdentity": 7, "status": 6, "hqTfDummy": 8, "amplifier": 29}:
        raise SystemExit(f"unexpected code field tables: {sizes}")
    return out


def amplifier_fields(pdf) -> list[dict]:
    """Table 1-5: id, name, format and length, symbol sets. Descriptions are not extracted."""
    fields: list[dict] = []
    for printed in range(23, 48):
        for t in pdf.pages[printed + PAGE_OFFSET - 1].extract_tables():
            for r in t:
                if len(r) != 9:
                    continue
                c = [clean(x) for x in r]
                if c[0] == "Field" or c[0].startswith("Table"):
                    continue
                if c[0]:
                    fields.append({"id": c[0], "name": c[1], "type": c[3], "formats": [c[4]] if c[4] else [],
                                   "symbolSets": re.findall(r"\d\d", c[7]), "page": printed})
                elif c[4] and not c[4].startswith("Values") and fields:
                    fields[-1]["formats"].append(c[4])
    ids = [f["id"] for f in fields]
    if len(ids) != len(set(ids)):
        raise SystemExit(f"Table 1-5: a field was read twice: {ids}")
    return fields


def rotatable(pdf) -> list[dict]:
    """Control measures whose draw rules say the symbol can be rotated.

    A draw-rule cell can be merged across several symbols (p. 589 covers 281300 and 281301), so the
    note counts for every code beside the cell's full height.
    """
    out = []
    for printed in range(396, 692):
        page = pdf.pages[printed + PAGE_OFFSET - 1]
        if "rotated" not in (page.extract_text() or ""):
            continue
        codes = [w for w in page.extract_words() if re.fullmatch(r"\d{6}", w["text"])]
        for t in page.find_tables():
            for cell in t.cells:
                text = clean(page.crop(cell).extract_text())
                if not re.search(r"can be rotated", text):
                    continue
                step = re.search(r"in (\d+) degree", text)
                out += [{"code": w["text"], "stepDegrees": int(step.group(1)) if step else None, "page": printed}
                        for w in codes if cell[1] <= w["top"] <= cell[3]]
    if [r["code"] for r in out] != ["130400", "218600", "281300", "281301"]:
        raise SystemExit(f"unexpected rotatable symbols: {out}")
    return out


def main(pdf_path: str) -> None:
    pdf_bytes = Path(pdf_path).read_bytes()
    sha = hashlib.sha256(pdf_bytes).hexdigest().upper()
    pdf = pdfplumber.open(pdf_path)

    # Check the page offset assumption against the printed footer.
    for printed in (7, ANNEX_FIRST, ANNEX_LAST):
        footer = pdf.pages[printed + PAGE_OFFSET - 1].extract_text().splitlines()[-1]
        assert footer.startswith(f"{printed} "), f"page offset wrong at printed {printed}: {footer!r}"

    rows_by_table: dict[str, list] = defaultdict(list)
    anomalies: list = []
    cross_refs: list = []
    current: str | None = None
    for printed in range(ANNEX_FIRST, ANNEX_LAST + 1):
        page = pdf.pages[printed + PAGE_OFFSET - 1]
        titles = table_titles(page)
        # Regions: from each title (or the page top, continuing the previous table) to the next.
        starts = ([(0.0, current)] if current else []) + titles
        for i, (y, tid) in enumerate(starts):
            y_end = starts[i + 1][0] if i + 1 < len(starts) else page.height
            current = tid
            if tid not in TABLES:
                continue
            rows_by_table[tid] += parse_region(page, y, y_end, TABLES[tid][2], anomalies, tid, printed)

    tables = {}
    for tid, (ss, kind, _) in TABLES.items():
        rows = rows_by_table.get(tid, [])
        # A code listed twice is a cross-reference in the standard (e.g. the 34xxxx mission-task
        # group re-lists "Contain" 151204). Keep the first definition; drop and record the repeat.
        first: dict[str, dict] = {}
        for r in rows:
            if r["code"] in first:
                cross_refs.append({"table": tid, "code": r["code"], "defined_as": first[r["code"]]["name"],
                                   "defined_page": first[r["code"]]["page"], "listed_again_as": r["name"],
                                   "listed_page": r["page"]})
                continue
            first[r["code"]] = r
            if kind == "entity":
                r["level"] = level_of(r["code"])
            r["for_training_only"] = "for training or hierarchical purposes only" in r["remarks"].lower()
        rows = list(first.values())
        seen = set(first)
        if kind == "entity":  # every type/subtype needs its parent in the table
            for r in rows:
                parent = {"type": r["code"][:2] + "0000", "subtype": r["code"][:4] + "00"}.get(r["level"])
                if parent and parent not in seen:
                    anomalies.append({"table": tid, "issue": "missing parent", "raw": r["code"], "parent": parent})
        for r in rows:
            if not r["name"]:
                anomalies.append({"table": tid, "issue": "empty name", "raw": r["code"], "page": r["page"]})
        tables[tid] = {"symbol_set": ss, "kind": kind, "count": len(rows), "rows": rows}

    out = {
        "source": {"file": Path(pdf_path).name, "sha256": sha, "edition": "APP-6 Edition E Version 1",
                   "page_offset": PAGE_OFFSET},
        "tables": tables,
        "cross_references": cross_refs,
        "anomalies": anomalies,
        "sidc_fields": sidc_fields(pdf),
        "amplifier_fields": amplifier_fields(pdf),
        "rotatable": rotatable(pdf),
    }
    out_dir = Path(__file__).parent / "out"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "oracle.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")

    print(f"sha256 {sha}")
    for tid, t in tables.items():
        lv = defaultdict(int)
        for r in t["rows"]:
            lv[r.get("level", "-")] += 1
        print(f"{tid:5} SS {t['symbol_set']:6} {t['kind']:10} {t['count']:4}  {dict(lv)}")
    print(f"amplifier fields: {len(out['amplifier_fields'])}; rotatable: {out['rotatable']}")
    print(f"cross-references: {len(cross_refs)}")
    for c in cross_refs:
        print("  ", c)
    print(f"anomalies: {len(anomalies)}")
    for a in anomalies[:40]:
        print("  ", a)


if __name__ == "__main__":
    main(sys.argv[1])
