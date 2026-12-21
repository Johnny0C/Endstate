# Which APP-6(E) rules the app enforces

Phase 4 · last checked 2026-12-16 · Standard: APP-06 Edition E Version 1. Page numbers are the printed ones.

The rules are in `src/symbols/validate.ts`. Codes, names, lengths and symbol sets come from the
standard's tables through `data/app6e-v1/codelist.json`. The formats and the "only with" lists were
turned into rules by hand in `tools/app6_codelist/fields.mjs`. This covers single symbols only; lines
and areas are in `docs/phase5/graphics-rules.md`. **Passing these rules is not a claim of full compliance:** see "Not enforced".

The About screen names the main limits (`about.yourself.*` in `src/i18n/en.ts`). That is the owner's text (decision 75): propose changes, do not make them.

## Enforced

| Rule | Source |
|---|---|
| The symbol exists in its symbol set | Annex A entity tables |
| Rows marked for training or hierarchy only are headings, never placed. Boundary (25:110100) is the exception: Chapter 8 gives it a template | Annex A remarks; pp. 396-399; owner, decision 45 |
| Two control points without a symbol of their own are headings too: 25:160200 and 25:212900 | pp. 428 and 480; owner, decision 42 |
| A line or area is not placed as a single symbol | Geometry in the code list, see the note below |
| Context, identity, status, headquarters/task force/dummy and amplifier are existing codes | Tables A-2, A-6, A-7, A-8 |
| Operational condition (status 2 to 5) only for units, equipment and installations (sets 10, 15, 20) | Table 1-5, field AL |
| Planned and an operational condition never together | Both are SIDC digit 7 (Table A-6) |
| Echelon only for sets 10 and 25; mobility for 10, 15, 20, 27; leadership for 27; naval towed arrays for none | Table 1-5, fields B, R, AV, AG |
| Feint/dummy only for sets 10, 15, 20, 27; headquarters for 10, 20, 40; task force for 10; combinations need all their parts | Table 1-5, fields AB, S, D; Table A-7 |
| A sector modifier exists in the symbol set's own table or in the common table | Annex A; Tables A-50, A-51; A.13 (pp. 703-704) |
| 65 modifiers only with the entities their remark names (electric power, telecommunication, CBRN, limited access areas, mined areas) | Annex A remarks, sets 20 and 25 |
| An "Unspecified" symbol has no sector modifiers | A.11 (pp. 701-702) |
| A text field only for the symbol sets it belongs to, within its length | Table 1-5 |
| A single control measure has exactly the text fields of its own template (decision 33) | Chapter 8, read by hand: `data/app6e-v1/point-fields.json`, with the page of each |
| "ENY" (field N) is not typed in: it appears by itself on a hostile symbol whose template has N | Templates in Chapter 8 |
| Field T1 at most 7 characters on a point symbol | Table 1-5 (p. 32) |
| Format of C, J, Q, W, W1, X, Z, AE, AM, AN, AP, AP1, AT | Table 1-5 |
| Location (Y) 10 to 22 characters. The table prints 12 to 22, but the standard's own examples on p. 589 have 10 ("HS10211948") | Table 1-5 (p. 35); 10 characters: owner, decision 43 |
| Controlling headquarters (T2) up to 30 characters. The table prints 7, but the standard's own example on p. 520 has 8 ("II CORPS"). Only lines and areas have this field | Table 1-5; 30 characters: owner, decision 49 |
| Date-time groups (W, W1) with a year of four digits, as printed, or of two digits, e.g. `151700ADEC26` | Table 1-5; two digits: owner, decision 34 |
| Fixed values of F, K, L, AD, AR, AX | Table 1-5 |
| Reinforced/reduced (F) only at division level and below | 1.2.13 (p. 57) |
| No rotation, except the four symbols below | p. 402 and the draw rules |

**Rotation.** Page 402 says point control measures cannot be rotated. The draw rules of four point
symbols make an exception: Centre of Main Effort (130400, any angle, p. 410), Sea Mine-Like (218600, steps
of 90°, p. 498), Chemical Event (281300) and Toxic Industrial Material (281301), both in steps of 90°
(p. 589). The direction of a unit or of equipment is shown with field Q.

## Not enforced

- **Geometry** (point, line or area) is not in Annex A. It comes from the rendering libraries. Since stage 5.1
  every line and area was seen in its template in Chapter 8, and so was every control point except the 14 below.
  25:142000 (line, p. 446) and 25:213800 (point, p. 486) were read from their templates. 142000 has a drawing of our own since stage 5.6; 213800 has none yet.
- **Text fields of 14 point codes** are not known: they have no template, or it was not found ("notRead" in
  `point-fields.json`, without the two headings above: 212904 and headings and space debris). No fields are offered for them.
- **P** (IFF/SIF/AIS), **Y** (location) and **AO** (engagement bar): only the length is checked.
- **Dates:** the day is checked as 01 to 31, not against the month.
- **US-only codes:** exercise, simulation, Joker and Faker are allowed, with the standard's note in the code list.
- **Common modifiers:** A.13 limits them to no symbol set, so they are accepted for all of them, also
  where a combination makes little sense.
- **Hatching colours** (set 25, sector 2): the standard's table names no entities, so any entity is accepted.
- **Rules that are only in running text**, such as where amplifiers go, are left to the renderer and
  are checked when the drawings are compared (stage 4.2).

## Allowed, but not drawn by the library

Found by leaving each field out and comparing the drawings (`undrawn()` in `src/symbols/engine.ts`).
milsymbol 3.0.6 does not show:

- context 3 to 8 (restricted target, no strike entity): drawn by the app itself since stage 9.4 (`targetSigns.ts`, approved);
  on control measures, no context at all, and no
  "planned" status on the one tried (25:130100);
- fields T2, AM, AN and AT: it has no option for them, and no single symbol's template has them;
- AR (special designator) on the symbols tried so far;
- on single control measures every field of the template is drawn since stage 4.3b, by the app itself.

The builder and the card over a placed symbol say so when such a field is used (stage 4.5; with more than 20
symbols selected, the builder does not).

## Not supported

- **Geographical entity** (SIDC digits 28-30, field AS): the standard does not give the list of codes.
  A code that uses digits 23-30 is refused.
- **Area of uncertainty** (fields AH, AH1) and **YP** (data exchange only).

## What happens to an invalid symbol

- The builder offers only allowed values (stage 4.5). A text that breaks a rule is not applied; the field
  keeps it and says why. Missing capitals ("151700adec26") and zeros (a direction of "45") are added.
- When a change makes another value invalid (e.g. another echelon and field F), that value is dropped and
  reported. Problems that were there before are left as they are.
- When another base symbol is picked, values that no longer apply are dropped and reported. A symbol
  set's own modifier is always dropped on a change of set, because its code means something else there.
- A stored symbol that fails is kept unchanged and listed by `invalidSymbols()`. It is drawn with an
  orange dashed outline and a "!" (stage 4.2). A value that does not exist at all gives the placeholder,
  and a rotation that is not allowed is not applied.
