Outputs of the **unmodified** `measure.mjs` (commit 773192b, the fork as installed) on the fixtures, recorded
2026-12-09 for A-01 (the module split changes nothing). Two runs were byte-identical, PNGs included.
`<ROOT>` is the repo root and `<OUT>` the output folder; `png.sha256` hashes every PNG written.
Regenerate only when a change to the outputs is intended, and say so in the commit.

`png.sizes.json` gives each PNG's width × height. `check` shoots canvas pieces whose gradients and
blur render slightly differently from run to run even with the unmodified code (observed
2026-12-09), so those shots are compared by name and size. Site and image PNGs are compared by
hash: they were stable.
