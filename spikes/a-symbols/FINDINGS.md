# Spike (a): symbol source, findings

Date: 2026-12-14. Source: APP-6 Edition E Version 1 (SHA-256 in `docs/provenance.md`).
Libraries: `milsymbol` 3.0.6 (MIT), `@armyc2.c5isr.renderer/mil-sym-ts` 2.11.1 (Apache-2.0, LICENSE file checked).

## How to reproduce

```
python -m venv tools/app6_oracle/.venv
tools/app6_oracle/.venv/Scripts/python -m pip install -r tools/app6_oracle/requirements.txt
tools/app6_oracle/.venv/Scripts/python -I tools/app6_oracle/extract.py reference/APP-06_EdE_V1.pdf
cd spikes/a-symbols && npm ci && npm run compare && npm run negatives && npm run multipoint
```

Outputs go to `tools/app6_oracle/out/` and `spikes/a-symbols/out/`. Both folders are git-ignored because they contain text derived from the standard.

## 1. The oracle (our own reading of Annex A)

- Page offset verified: PDF page = printed page + 34.
- 23 tables extracted:
  - entity tables for symbol sets 10, 11, 15, 20, 25, 27 and 40
  - their sector 1 and sector 2 modifier tables
  - the common modifier tables A-50 and A-51
  - Table A-4 (the symbol set list)
- 1,250 entity codes and 396 modifier rows (383 excluding the "00 unspecified" rows). 0 parsing anomalies.
- Internal checks pass:
  - every type and subtype has its parent
  - no code is defined twice
- Two codes appear twice in Table A-32, and both are deliberate cross-references in the standard (the mission-task list re-lists 151204 "Contain" and 230200 "Deceive/Feint"). They are recorded, not counted twice.
- **Independent cross-check:** the Chapter 3 icon tables (Land Unit, Land Equipment, Land Installation) list their codes separately. All 457 of those codes are found in Annex A. The only Annex codes without a Chapter 3 icon are "unspecified" or heading entries.
- Not verified: names are taken as printed, and the line breaks inside cells were rejoined automatically. A person has not proofread all 1,678 rows.
- **Fixed in Phase 1 (2026-12-14):** the extractor mistook the thin box drawn around each line of cell text for a row rule, which split tall cells. As a result, 30 names were cut short or had words from the next row (e.g. 260100 read "Coordination Line" instead of "Fire Support Coordination Line (FSCL)"), and 5 had broken hyphens. Mis-decoded dashes were also repaired. A row rule must now cross every column line. Same 1,678 rows and codes, 0 anomalies. Each changed name was checked against the page text and agrees with the mil-sym-ts name. Odd but faithful: 25:213506 is printed as "Command Active Sonobuoy Directional Command Active Sonobuoy System (CASS)".

## 2. milsymbol (single symbols)

| Symbol set | Usable codes* | Accepted by `isValid()` |
|---|---|---|
| 10 Land unit | 184 | 184 |
| 11 Land civilian | 11 | 11 |
| 15 Land equipment | 175 | 175 |
| 20 Land installation | 77 | 77 |
| 25 Control measures, point type | 277 | 265 |
| 25 Control measures, line/area type | 300 | **0** |
| 27 Dismounted individual | 43 | 41 |
| 40 Stability activities | 76 | 76 |

\* Leaves out the rows the standard marks "for training or hierarchical purposes only".

- **Confirmed: milsymbol draws single-point symbols only.** It draws no line or area tactical graphics.
- Rejected point codes:
  - 12 in symbol set 25, such as "Base Defence Zone" and the "Protection of Cultural Property" group
  - 2 in set 27: NGO member and Government Organization
- Sector modifiers: 371 of 383 are accepted, and each one visibly changes the drawing. The 12 rejected are all control-measure sector 1 modifiers.
- **`isValid()` is not an APP-6(E) Ver 1 validator.** It accepted 160 of 52,539 invented codes. It also accepted 19 codes that exist only in later revisions, not in Ver 1. The app therefore needs its own list of allowed codes.
- Not checked: whether each drawing matches the icon in the standard. That needs a visual comparison, which is planned for Phase 4.

## 3. mil-sym-ts (lines and areas)

- **It renders line and area control measures (boundaries, phase lines, assembly areas) to SVG fully offline in Node.** That works without a map: paper coordinates are passed as a small fake geographic area. The labels are drawn too.
- **Version caveat:**
  - The library supports APP-6(D) fully and APP-6(E) only partly ("APP6Ev2, icons only").
  - It treats version code 14 (APP-6(E) Ver 1) as MIL-STD-2525E Change 1 internally.
  - Its symbol list follows later change proposals, not Ver 1.
- Coverage against Ver 1:
  - 1,243 of 1,250 entity codes are present.
  - 40 codes exist in the library but not in Ver 1 (2 of them are "unspecified" entries).
  - 7 Ver 1 codes are missing, among them 142000 "Named Area of Interest Line" and some land-unit "Jamming" entries.
  - 80 names differ beyond British/American spelling.
- **Some codes mean a different symbol than in Ver 1.** This was confirmed against the PDF text:
  - 141200 is "Probable Line of Deployment" in Ver 1 but "Named Area of Interest Line" in the library.
  - 152300 is "Avenue of Approach" in Ver 1 but "Supporting Attack" in the library.
  - Using the library's list directly would therefore show wrong symbols for some codes.
- Sector modifiers: 353 of 383 are present. The control-measure sector 2 list and the land-civilian sector 2 list are effectively missing.
- Its geometry data (point, line or area; minimum and maximum control points) is useful for the tactical graphics module.

## 4. Consequences for the design

1. **Rendering:** use milsymbol for single-point symbols and mil-sym-ts for line and area tactical graphics, both behind the planned `SymbolEngine` interface.
2. **Validation and the symbol list:** neither library's list is safe as the definition of "valid APP-6(E) Ver 1". The app needs its own allow-list of codes per symbol set, checked against the oracle in tests.
3. **Decided by the owner on 2026-12-14:** the app ships the Ver 1 code list with the official names, derived from Annex A, under NATO's promulgation terms (free, acknowledge on reproduction). The NATO acknowledgement goes on the About screen. See CLAUDE.md decision 9. The alternatives (the libraries' later-revision names, or names written by us) were rejected.
4. Symbols the libraries can't draw (the 14 rejected point codes, the 7 codes missing from mil-sym-ts, and the Ver 1 versions of reassigned codes) need a decision: leave them out at first and list them as known gaps, or draw them ourselves later after checking against the PDF.
5. One error in the standard itself: the worked example in A.14 calls symbol set `10` "Land Equipment", but Table A-4 gives `10` as Land Unit. This doesn't affect the tables.
