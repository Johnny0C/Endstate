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
| 242200 Range fan, fields AM and AN | Table 1-5 wants a unit ("100 M", "045 DGT"); the example (p. 550) prints bare numbers | As in Table 1-5 |
| 200201 Defended area | The note says it may be grey; the example of the ellipse is black without a fill, that of the rectangle (200202) is grey | Both grey |
| 260300 and others, field T2 | Table 1-5 allows 7 characters; the standard's own example "II CORPS" (p. 520) has 8 | Up to 30, as for other designations (owner, decision 49) |

## Our own choices

- **Distances are drawn.** The app has no map scale. Where the standard gives a radius, width, length, range or angle,
  the app stores an extra point in mm (`added` in the data). The distance itself is offered as a text only where the
  template prints it: air corridors and range fans.
- **Range fans:** the standard allows as many ranges as needed. The app takes as many as the template shows: three
  circles, or four parts of a sector.
- **X1, AM1, AN1 and the like** are in the templates but not in Table 1-5. They follow the rules of X, AM and AN.
- **Country codes (AS)** are in some templates. The standard does not list the codes, so a country can only be typed in the designation.
- **A unit symbol inside a graphic** (field A, for example in Seize) is not part of it: place the symbol yourself.

## Not enforced

- Whether lines cross each other, whether points lie on top of each other, and whether a shape makes tactical sense.
- Rules on the surroundings, such as "the opening faces the enemy".
- A missing text field. Only the mobility corridor's echelon is mandatory.

## The drawing (stage 5.2)

All 302 have a drawing since stage 5.6. Those that were corrected or drawn by us are placeholders in the app until the owner
approves them, and so are those that the owner judged different (see "Compared with the standard").

**From the standard**

- Colours (8.1.4, p. 393): friend black, enemy red, the 34 obstacles green for every identity, contaminated areas
  hatched in yellow. The obstacles are the codes whose example is printed in green, measured in the pictures.
  Overhead wire (282003) is one of them; the library makes it purple.
- A few graphics have a printed colour of their own: 200101 (orange), 200201, 200202 and 200600 (blue-grey), 200700 (teal).
- Planned is dashed (8.1.5). 17 codes have dashes in present status too, wholly or in part; for these, planned may
  not be visible. The library agrees on all 17.
- Texts are in capitals, along the line or level, and never upside down (8.1.6, p. 394). A line is interrupted where
  its template puts a text on it. On boundaries, engineer work lines and supply routes they repeat on every piece.

**Our own choices**

- Neutral and unknown graphics are black: the standard gives them no colour, and the single control points do the same.
  Suspect is red like hostile.
- "ENY" (field N) is written on hostile graphics where the template has it, as on the control points (decision 33).
- A line of a template that only names its field ("MIN ALT:") is left out when the field is empty.
- A period takes two lines, as in the examples. With one end filled in, the dash goes.
- Where there is no room for a repeated text, it stands on the line once.
- Marks and texts scale together with `labelMm` (3 mm by default), not with the length of the line.
- Follow and Assume, Follow and Support and the convoys are as high as their text needs.

**What we draw, and what the library draws**

- Ours: plain lines and areas, circles, ellipses, rectangles, range fans, radar search, corridors, all hatching and all
  texts; and 110500, 120400, 140605, 142100, 151204, 290500, 330100, 330200, 341200, 341300, 342300, 343000, 343100,
  343500, 343600, 344500 and 344600, for which the library wants other points or leaves a part out. Since stage 5.5 also
  140602, 152200, 270503, 270504, 270601 to 270603, 271100, 271204, 271300, 271600, 280100, the traffic arrows of supply routes
  (330301 to 330303, 330401 to 330403, 330501, 330502), 344000, 344700 and all circle tasks. Since stage 5.6 also 141200, 142000, 218400, 240701 to 240703 and 291000.
- Changed for the library: 152300 is drawn as a Supporting Attack (151404), which has the same arrow; 342400 and 342500 are drawn as Retire (342000), whose bend follows the third point; 270502
  and 290400 get their first two points the other way round; 151406 is a Supporting Attack behind a dashed arrowhead;
  340700 is a Counter-Attack behind our bracket; 342900 is a Supporting Attack with our two zigzag arrows.
- The library's: lines with teeth, waves or wire, axes of advance and most mission tasks. Coarse curves are rounded.
- Modifiers in sector 1 come from the library's pictures. It has none for "Dismounted" (51): placeholder. The code
  list still calls 01 to 12 placeholders, which is true for single symbols only.

**Compared with the standard (stage 5.5)**

All 196 lines and areas of the groups 11, 12, 14, 15, 26, 27, 28, 29, 31, 33 and 34 were laid beside their template and example
(192 drawn, 4 without a drawing). The findings are in `data/app6e-v1/graphic-review.json`, one sentence for each code:

- **Corrected (14):** the library drew another shape, side or order: 270503, 271204, 271600, 280100, 290400, 330302, 330402, 340700,
  341500, 342600, 342700, 342900, 343200, 343400. A placeholder until approved (decision 35).
- **Changed in small parts,** used at once: arrowheads, barbs, the place of a letter, the colour of a text. In axes of advance
  the name now stands at the rear and the period in front of it, where there is room. Texts along an upright line read upward.
- **Left as it is:** the hatching of 151100 is less steep; teeth (290100) stand closer together; mines on a
  mineline (290101) stand together as in the template, not spread as in the example; the rotor of 151402 leans with the arrow.
- Line widths and the length of dashes are the same for every graphic here; the standard's pictures vary.

**The other groups (stage 5.6):** 17, 19 to 24, 30 and 37, 106 codes. Their shapes agree with the standard, except:

- **New (4),** a placeholder until approved: 141200, 142000, 152300 and 291000. The standard gives no depth for the legs of 291000,
  and says that only its length varies: they are 9 mm with texts of 3 mm, and at most half the front.
- **Changed in small parts,** used at once: texts of airspace zones and airspace coordination areas start at one left edge; letters and
  information of bearing lines are level; longer bars on linear targets and longer legs on Navigational (218400); in the sector range
  fan (242200) the ranges stand beside the arrow and the azimuths (AN to AN7) can be filled in; a bold N (200300); a lighter fill (200700).
- **Left as it is:** the values in the list above an air corridor follow their names directly, not in a column; the white edge of
  200600 cannot be seen on white paper.

**Drawn again after the owner's verdicts (2026-12-17),** a placeholder until approved: 151000 (fewer and larger battlements), 270503,
271204 (mirrored narrow lanes), 271600 (seven bends, whatever the width) and 280100 (a larger tooth of a fixed size). The draw rule of Fix (270503) says
that it varies only in length; we let its jag and arrowhead grow with the arrow, up to 12 mm on either side with texts of 3 mm,
because a small jag in a long arrow does not look like the template.

**Names on boundaries (decision 56).** On 25:110100 the standard writes the names level, left and right of an upright line, with the
echelon between them (p. 399). It gives no angle for the change: **ours is 60 degrees with the level**. On flatter lines the names stay
along the line. What is above a flat line is left of an upright one, whichever way it was drawn. ENY follows the same rule.

**Attack arrows that bend** (owner's question, 2026-12-16; solved in 5.4b, see "Smooth" below)

- The standard allows it: axes of advance, Counter-Attack, Counterattack by Fire and Advance to Contact have 3 to 50
  points, directions of attack 2 or more. It prints the axes and Advance to Contact (342900) curved, the two
  counterattacks with corners and the directions of attack straight. Attack by Fire (152000) has exactly 3 points and
  its arrow must be perpendicular to its base, so it cannot bend.
- Tried with 4 points and with a curve of 14: the body follows both. With many points close together, the texts of the
  axes pile up at the rear, and the crossing of 151401 and 151402 is squeezed against the arrowhead. So smoothing must
  not simply hand more points to the drawing: texts and crossing have to be placed from the points of the user.

## Smooth (decisions 48 and 51, stage 5.4b)

- The switch is there where the shape between the points is free: lines, areas, attack arrows, directions of attack, the
  flight path and Multiple Strike. Not for an overhead wire (282003: straight from pylon to pylon), air corridors
  and fixed shapes. New axes of advance, Avenue of Approach and Advance to Contact start smooth; everything else starts straight.
- **The curve is ours, not the standard's:** the standard prints curves but gives no rule for them. It goes through every
  point of the user. The front of an arrow stays straight over the length of its head.
- A line or arrow is drawn stretched out and then laid along the curve, so teeth, wire, arrowheads, texts and the crossing
  of 151401 and 151402 keep their size and place. An area with teeth is drawn with straight sides first, and each side is
  then laid on its part of the curve.
- In a bend tighter than half the width of an arrow, its inner line gets a corner, and the crossing is pulled out of shape.
  Move the points further apart, or make the arrow narrower.

## The library

`@armyc2.c5isr.renderer/mil-sym-ts-web` 2.11.3 (Apache-2.0), loaded only when a sketch has a line or area, and kept for
offline use. Its network function, `SVGLookup.getData()`, is not called anywhere in the library. A test draws all
301 codes that it has and fails if it tries to use the network.

## Placing and editing (stage 5.3)

- A graphic is placed point by point, in the order of its draw rule. With a fixed number of points the last click
  places it; otherwise Enter or a double-click. Backspace takes back a point, Esc drops the graphic in progress.
- Points can be added and deleted only where the shape between them is free: lines, areas, attack arrows. Not for air corridors (owner, 2026-12-17: left as it is for now).
  The number never goes below the draw rule's minimum. The point that sets an arrow's width stays.
- "Reverse direction" is offered for plain lines (rules `line` and `span`), where it moves the marks to the other side.
- Resizing moves the points. Texts and marks keep their size (`labelMm`).
- A graphic is picked by its lines and texts, not by the inside of an area.
- Since stage 5.4a all text fields of the template, the echelon, the modifiers and the text height can be filled in, before and
  after placing. Tiles cannot be dragged: a graphic is placed by its points.
- A favourite (5.4b) keeps the code, all fields, text height, TAA and smooth, but no points. It is kept in this browser,
  in a list of its own.
- The card over a placed one appears on its lines and texts, not inside an area, and stands beside the pointer.
- Lines and areas with the same name show the heading of the standard behind it, e.g. "Main Attack (Axis of Advance)".

## Names, and the tactical assembly area (decision 53)

- "Name" is field T of the template, 1 to 30 characters, shown where the template has it. It is drawn in capitals.
- "Tactical assembly area (TAA)" writes TAA for AA in 25:150200. **This is not in APP-6(E) Ver 1**, which has no
  symbol or text for a TAA; AAP-15 has the abbreviation. The code stays that of an assembly area.
- The name stands below "AA" or "TAA", in the middle of the area (owner; stage 9.5). The standard prints it beside it, "AA BLUE" (p. 420).

## Text at the top (owner, 2026-12-22, version 1.0.1)

- The 65 areas whose text stands in the middle (rule `area` with a `centre` label, e.g. 120100, 150200, 151000, 151100, 151600, 151700) have a switch "Text at the top", so symbols inside stay readable. Off by default, so nothing drawn before changes. **The standard prints the text in the middle; the top is the owner's choice**, like TAA.
- The whole text block (also "AA" with the name below) moves as one: centred over the same middle from left to right, just below the highest edge of the outline; where that edge slants it steps down until it touches no line, never below the middle.
- Stored as `textTop` (format version 4).
