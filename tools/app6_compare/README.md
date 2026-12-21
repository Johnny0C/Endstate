# app6_compare

Compares the app's symbol drawings with the pictures in the standard, so a person can judge them
(decision 28). For use on this computer only: the pictures go to `out/`, which is git-ignored, and are
never committed or shipped.

1. Once, cut the pictures out of the PDF (a few minutes; the second one takes half a minute):
   `tools/app6_oracle/.venv/Scripts/python tools/app6_compare/extract_icons.py reference/APP-06_EdE_V1.pdf`
   `tools/app6_oracle/.venv/Scripts/python tools/app6_compare/extract_modifiers.py reference/APP-06_EdE_V1.pdf`
2. `npm run compare`, then open http://127.0.0.1:8770. The first time it compares all drawings (about
   two minutes); `npm run compare -- --build` does that again, e.g. after a library update.
   `--build` also measures at which size and place the standard prints each land icon, and writes the
   factors to `data/app6e-v1/icon-fit.json` (decision 36). The app uses them; commit the file.
   **Text fields** lists the control points with every field filled in (decision 33), hostile where the
   template has field N. Judge whether each text is in the place of its letter in the template. These
   verdicts go to `fields` in the same file; they change nothing by themselves and are for correcting
   `data/app6e-v1/point-fields.json`. A changed place must be judged again.
3. **New drawings**: our own drawings (`data/app6e-v1/own-drawings.json`, decision 35) for the
   symbols judged different. Each one is used in the app only after it is marked "same". The verdict
   belongs to that very drawing: when the drawing changes, it must be judged again.
   Six of them are marked `refines` (decision 37): the library has the right symbol, but lines that run
   to the frame, where the standard keeps them in the main sector. Until ours is approved, the library's
   drawing stays in use instead of a placeholder.
   Judge the other pairs under "To check": same, different or unsure. They are sorted by type (the headings of
   the standard), the most different first; the Type menu shows one type at a time. When only equal
   pairs are left in a type, "Mark the other … as same" finishes it. Each choice is saved at once in
   `data/app6e-v1/drawing-review.json`. You can stop and go on later.
4. `npm run codelist` applies the verdicts: "different" becomes the placeholder, "same" is marked as
   checked. Then run the tests and commit.

The score only sorts. For land symbols it compares the shape of the icon, scaled to the same size; the
card says when size or place differ. For control measures it looks for our drawing inside the
standard's template or example, so extra lines in ours raise it, but missing parts and wrong colours
may not. Flagged: from 25 (land) or 10 (control measures). The sample is 40 of the rest, always the same
ones; if several of those are wrong, the limits are too high.

**Lines and areas** (Phase 5, decision 47) are on the review page too. "Corrected lines and areas" are ours after the template, because
the library's differed: each is a placeholder in the app until it is marked "same" and `npm run codelist` has run. "Other lines
and areas to judge" are those with a remark and the common ones. What was found is in `data/app6e-v1/graphic-review.json`; the
verdicts go to `graphics` in `drawing-review.json`. A verdict holds for the drawing as it was: when the drawing changes, the page asks
again and `src/symbols/graphicReview.test.ts` fails.

For pictures of many at once: `node tools/app6_compare/graphics.mjs` puts our drawing of each one beside the
standard's template and example, with the same kind of points, in `out/graphics/`. Options: `--enemy`, `--planned`,
`--empty` (no texts), `--smooth`, `--large`, `--label=6` (text height in mm), and codes or their first digits. It gives no score: the shapes stretch, so a person looks (decision 47).

**Common symbols** and **Frames and amplifiers** (Phase 9, decision 73) were compared by eye. The two lists "to judge" hold the
pairs where a difference was found; the full lists show the rest too. The codes are in `data/app6e-v1/common-symbols.json`, the
findings in `data/app6e-v1/symbol-review.json`. Verdicts on frames, amplifiers and sector modifiers go to `amplifiers` in
`drawing-review.json`, with a hash of the drawing.

**New, waiting for you** (stage 9.4) holds everything that we corrected and that is not approved yet: new symbols, sector modifiers
(`data/app6e-v1/own-modifiers.json`), the restricted target and no strike signs (both must be "same") and the colour of
civilians (all five frames must be "same"). Until then the app keeps the
placeholder for a symbol, and the library's sign or colour for the rest. `npm run codelist` applies the approval.

Contact sheets in `out/graphics/`: `node tools/app6_compare/symbols.mjs [set:code ...]` and
`node tools/app6_compare/amplifiers.mjs [beginning of a key, e.g. modifier/10/1]`.

Not compared: the modifiers of control measures (placeholders), most text fields, and symbols that are already placeholders.

Size corrections (`fit.mjs`): only icons with the right shape (judged same, or scored under 25) that are more
than 15% off in size or 10% in place. Not corrected, and listed by `--build`: icons with lines that follow
the frame, as one factor cannot fix those. "Other proportions" lists icons that are much taller or wider
than the standard's; these are scaled down to size, but only enlarged until they fill the standard's box.
