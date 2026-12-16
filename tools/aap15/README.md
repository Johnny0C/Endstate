# AAP-15 abbreviations

Which abbreviations of the NATO glossary AAP-15(2013) name something in the app's symbol list, so that the
symbol search can understand them.

1. `extract.py` reads the PDF once into `out/aap15.json` (5,182 entries, git-ignored). Run it again only when
   that file is missing. The PDF itself (`docs/NATO abriviations.pdf`) is never committed.
2. `node tools/aap15/select.mjs` writes `data/aap15/abbreviations.json`: "sure" (the full form is in an
   official name, or means the same) and "ask" (the owner decides). The hand-made choices are in `choices.json`.
3. `npm run abbreviations` opens the review page (http://127.0.0.1:8771). Verdicts go to
   `data/aap15/review.json`.
4. Run `select.mjs` again: it writes `data/aap15/search.json`, which the app uses (the sure ones that were not
   refused, and the others that were approved).

Left out: French abbreviations, obsolete ones (except NBC, which is asked), single letters, and everything
that names no symbol, line, area, modifier or field value.
