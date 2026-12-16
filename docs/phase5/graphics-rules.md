# Lines and areas: which APP-6(E) rules the app enforces

Phase 5, stage 5.1 · 2026-12-16 · Standard: APP-06 Edition E Version 1. Page numbers are the printed ones.

This covers the 302 lines and areas of symbol set 25. Single symbols are in `docs/phase4/validation-rules.md`.
The data is `data/app6e-v1/graphics.json`: for each code the page, the rule for its points, and the texts of its
template with their places. It was read by hand from the draw rules and from the templates as pictures. The rules are in
`src/symbols/graphics.ts` and `validateGraphic()` in `src/symbols/validate.ts`. For about 30 codes the draw rule has no text
beside them, because its cell started on an earlier page; they have the rule of the codes before them in the same table, which
fits their templates. **Reading by eye can go wrong.** The comparison in stages 5.5 and 5.6 is the check.

## Enforced

| Rule | Source |
|---|---|
| The code is a line or area of set 25, not a heading or a single symbol | Table A-32, Chapter 8 |
| Each graphic has the number of points of its draw rule, in a fixed order with a fixed meaning | "Anchor Points" in the tables of Chapter 8 |
| Axes of advance: 3 to 50 points. Zones such as ATI and CFF (irregular): 3 to 6. Munition flight path: at most 300. Multiple strike: an even number, at least 6 | pp. 430, 532, 521, 588 |
| Only the text fields of the graphic's own template, with the length and format of Table 1-5 | Templates in Chapter 8; Table 1-5 |
| An echelon only where the template has field B: Boundary, Mobility Corridor and three kinds of battle position | pp. 397, 446, 424 |
| A mobility corridor must have an echelon | p. 446 |
| Modifiers only where the template has a place for them: 7 codes for sector 1, 2 for sector 2. No common modifiers | Templates; Table A-33 |
| Status "present" or "planned" only; no headquarters, task force or dummy | Table 1-5 |
| No rotation value: the points set the direction | Draw rules |

## Where the standard contradicts itself, and what we do

| Code | Contradiction | Choice |
|---|---|---|
| 110100 Boundary | Table A-32 (p. 742) marks it as a heading; Chapter 8 (pp. 396-399) gives it a template and draw rules | It can be placed (owner, decision 45) |
| 151204 Contain | The text asks for two points, then describes a third, "the end of the arrow". Template and example have two points and no arrow | Two points |
| 151205 Retain | The text asks for two points, then describes a third. The template has two | Two points: centre and start |
| 270504, 344700 Turn | "Requires two anchor points", but describes three, and the template shows three | Three points |
| 142100 Mobility Corridor | The text asks for two or more points; the template labels four | Two or more |
| 260200 Coordinated Fire Line | The text puts the information once in the middle; template and example show it twice | As in the template |
| 271500, 271600 Ford | The draw-rule cell is empty (p. 582) | Three points, read from the template |
| 290101 Mineline | Its template has "Modifier 1"; the remark in Table A-33 names only minefields and mined areas | The mine types can be used |
| 260300 and others, field T2 | Table 1-5 allows 7 characters; the standard's own example "II CORPS" (p. 520) has 8 | Up to 30, as for other designations (owner, decision 49) |

## Our own choices

- **Distances are drawn.** The app has no map scale. Where the standard gives a radius, width, length, range or angle,
  the app stores an extra point in mm (`added` in the data). The distance itself is offered as a text only where the
  template prints it: air corridors and range fans.
- **Range fans:** the standard allows as many ranges as needed. The app takes as many as the template shows: three
  circles, or four parts of a sector.
- **X1, AM1 and the like** are in the templates but not in Table 1-5. They follow the rules of X and AM.
- **Country codes (AS)** are in some templates. The standard does not list the codes, so a country can only be typed in the designation.
- **A unit symbol inside a graphic** (field A, for example in Seize) is not part of it: place the symbol yourself.

## Not enforced

- Whether lines cross each other, whether points lie on top of each other, and whether a shape makes tactical sense.
- Rules on the surroundings, such as "the opening faces the enemy".
- A missing text field. Only the mobility corridor's echelon is mandatory.

## For the drawing (stage 5.2)

- **Dashed in present status too** (`dashed`): 17 codes, read from the templates. They are the same 17 that the library
  does not change when planned, so the library is right there. For these, "planned" may not be visible.
- **The library has another number of points** for 9 codes: 142100, 151204, 240701, 240702, 240703, 290500, 342400,
  342500 and 343100. It does not have 142000. Our points must be translated, or we draw them ourselves.
- "ENY" (field N) is in the templates, but is only required when red cannot be used (8.1.4, p. 393).
- Labels are in capitals and readable from the bottom of the page (8.1.6, p. 394).
- The texts of 110100, 110200, 110300 and all supply routes repeat on every segment (`segments`).

## The library

`@armyc2.c5isr.renderer/mil-sym-ts-web` 2.11.3 (Apache-2.0), loaded only when a sketch has a line or area, and kept for
offline use. Its network function, `SVGLookup.getData()`, is not called anywhere in the library. A test draws all
301 codes that it has and fails if it tries to use the network.
