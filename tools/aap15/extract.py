"""Reads AAP-15(2013), the NATO glossary of abbreviations, once, into out/aap15.json (git-ignored).

    tools/app6_oracle/.venv/Scripts/python tools/aap15/extract.py "docs/NATO abriviations.pdf"

The glossary has two columns; the font tells the parts apart: bold = abbreviation, upright = the full form
in the language of the abbreviation, italic = the other language, 9 pt = source. Several abbreviations of
one full form carry a rating: preferred (no mark), admitted, deprecated or obsolete.
"""
import json
import re
import sys
from pathlib import Path

import pdfplumber

MIDDLE = 306  # x between the columns
FIRST_PAGE = 20  # the glossary proper starts after the title page of part 1
RATING = re.compile(r"\s*\((admitted|deprecated|obsolete|preferred)\b[^)]*\)")
# Signs that a full form is French: the entry is then for a French abbreviation.
FRENCH = re.compile(r"[àâçéèêëîïôùûœ]|\b(de|du|des|la|le|les|et|en|aux?|pour|par|sur)\b|\b[dl]['’]", re.I)


def lines(page):
    words = page.extract_words(extra_attrs=["fontname", "size"], x_tolerance=1.5)
    # Under 7 pt: the raised numbers that tell entries with the same letters apart. Not needed here.
    words = [w for w in words if 50 < w["top"] < 785 and 7 < w["size"] < 10.2]
    for left in (True, False):
        rows = []
        for w in sorted((w for w in words if (w["x0"] < MIDDLE) == left), key=lambda w: w["bottom"]):
            if rows and abs(w["bottom"] - rows[-1][0]["bottom"]) < 4:
                rows[-1].append(w)
            else:
                rows.append([w])
        for row in rows:
            yield sorted(row, key=lambda w: w["x0"])


def abbreviation(text):
    m = RATING.search(text)
    return {"text": RATING.sub("", text).strip(), **({"rating": m.group(1)} if m else {})}


def main(pdf):
    entries, entry, term = [], None, None
    with pdfplumber.open(pdf) as doc:
        for number, page in enumerate(doc.pages[FIRST_PAGE - 1 :], FIRST_PAGE):
            for row in lines(page):
                text = " ".join(w["text"] for w in row)
                first = max(row, key=lambda w: w["size"])
                bold, italic = "Bold" in first["fontname"], "Italic" in first["fontname"]
                if bold and first["size"] > 9.5:
                    # Abbreviations directly under each other belong to one full form.
                    if entry is None or entry["started"]:
                        entry = {"abbr": [], "terms": [], "other": "", "page": number, "started": False}
                        entries.append(entry)
                    entry["abbr"].append(abbreviation(text))
                    term = None
                elif entry is None:
                    continue
                elif first["size"] < 9.5:  # A source ends the full form above it.
                    if term is not None and not italic:
                        term["source"] = (term.get("source", "") + " " + text).strip()
                    # Directly under an abbreviation it is the source of the abbreviation itself.
                    entry["started"] = entry["started"] or bool(entry["terms"] or entry["other"])
                elif italic:
                    entry["started"], term = True, None
                    entry["other"] = (entry["other"] + " " + text).strip()
                elif not entry["started"] and RATING.search(text) and text.split("(")[0].strip().count(" ") < 2:
                    entry["abbr"].append(abbreviation(text))
                else:
                    entry["started"] = True
                    if term is None or "source" in term:
                        term = {"text": text}
                        entry["terms"].append(term)
                    else:
                        term["text"] += " " + text
    for e in entries:
        del e["started"]
        for t in e["terms"]:
            m = RATING.search(t["text"])
            if m:
                t["rating"] = m.group(1)
                t["text"] = RATING.sub("", t["text"]).strip()
            if FRENCH.search(t["text"]):
                t["french"] = True
    out = Path(__file__).parent / "out" / "aap15.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(entries, ensure_ascii=False, indent=0), encoding="utf8")
    english = [e for e in entries if any("french" not in t for t in e["terms"])]
    print(len(entries), "entries,", len(english), "not French,", sum(not e["terms"] for e in entries), "only refer")


if __name__ == "__main__":
    main(sys.argv[1])
