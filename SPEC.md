# deep-taste: SPEC (loop 3: finish products)

Loop 2's spec is archived at `docs/specs/2026-12-14-loop2-SPEC.md`, and loop 1's at
`docs/specs/2026-12-09-loop1-SPEC.md`. Their requirements stay in force as shipped behaviour
(R-09 below keeps them true).

## Sources

- **The A-14 re-run on 1.2.0** (2026-12-17, `~/Documents/deep-taste-bench/A14-v120.md`): GitHub and
  ClickUp, 3 blind rebuilds and a blind judge each. Overall judge scores were flat at 7.2–7.3:
  gains in type, palette and icons were cancelled out by guessed surfaces and layout. Its
  "recommended next loop" list is the core of this spec.
- **The guard design for 1.2.1** (`docs/design/2026-12-17-guard-121.md`, "Check pass 2"): the
  word-based loosening (U2–U4) failed two security reviews and was withdrawn. Four view-only
  controls still ask.
- **Loop 2's deferred walk issues** (the archived loop-2 spec, "Exclusions"): 11 single-product
  run-log issues logged as loop-3 candidates.
- **Probes made today** (`docs/leverage/2026-12-18-manifest.md`).
- **The head-to-head with ibelick/skills** (`~/Documents/deep-taste-bench/github-ibelick/`): its
  baseline (ibelick's extract + refine against deep-taste 1.2.0) feeds R-07; the final run
  against the shipped loop 3 is A-10.

## Settled decisions (2026-12-18)

- **Scope:** products only. Websites move to loop 4.
- **In scope:** icon artwork and logo, surfaces per region, a guard that asks less and decides by
  structure, rendered-font scoring in the bench, the deferred walk issues still present, and the
  gaps the ibelick baseline exposes.
- **Benchmark:** GitHub, the three A-14 screens and briefs.
  - ibelick's side runs its full pipeline: `extract-taste`, then one auto run of `refine-taste`
    (the user: "ibelick uses two skills to do the job, extract and refine, so check it to be fair").
  - It sees the two public screens measured signed out, plus the signed-in screenshots of all three
    screens as images. That is the best its own instructions allow for an app.
  - deep-taste's side is the shipped loop-3 version, not 1.2.0 (the user: "make the updates of
    loop 3, ship it and then test").
- **Close:** the loop stops at an open PR, and the user merges.

## Target class

**agent-skill**, unchanged: `SKILL.md` plus Node scripts the agent runs.

- Nothing in this loop needs hooks, agents, commands or tools exposed to the model, so a plugin or
  MCP server would add surface with no requirement behind it.
- Portable tier (frontmatter `name` and `description` only).

## Purpose and users

Unchanged from loop 2: a canvas of a product's measured style for a coding agent to build from.

- **Primary user:** the repo owner.
- **Secondary users:** people who install it from github.com/koushikeverything/deep-taste.

Loop 3 closes the gaps that still make blind rebuilds of a product guess:

- the icons and the logo;
- which surface each region of the screen sits on, in each theme;
- approvals the walk asks for on controls that only change the view.

## Trigger moments

All loop-2 moments are kept. New this loop, in the user's words:

- "use the product's real icons", "draw the icons the way they look", "the icons are wrong"
- "the sidebar colour is wrong in dark mode", "get the surfaces of each region", "style each region
  of the page"
- "it keeps asking me to approve things that only open a menu"

Not this skill:

- cloning a site's layout and pages (`clone-it`);
- Figma files and variables (Figma connector);
- deep capture of a marketing website (loop 4).

## Requirements

### R-01 Icon artwork in the canvas

Evidence: icons were the weakest judge dimension in every run, at 5.7–7.0. On 1.2.0, ClickUp's
builders "drew every icon by guess" from Unicode stand-ins. ClickUp's view-tab icons are coloured
tiles but were recorded as `#202020 · link`.

- **Open sets** (`vendorable: true`, for example Octicons): every recurring icon a piece shows uses
  the path drawn on screen, at the measured box, paint and colour. `coverage.md` carries the
  licence line.
- **Product-own icons** (`vendorable: false`): the canvas uses the nearest glyph from an
  allow-listed open set, chosen by the icon's meaning, which comes from its symbol id, label or
  accessible name (for example `cu3-icon-v4IaSidebarCalendar` → a calendar glyph). It is drawn at
  the measured box, paint, stroke and colour, and `coverage.md` labels it "stand-in for <symbol>".
- **Icon containers:** when an icon sits in a filled tile, badge or circle, the digest records the
  container's fill, radius and box with the icon, and the piece draws both.
- **No text glyphs as icons:** Unicode symbols and emoji standing in for an icon are forbidden in a
  piece. `M check` fails on them.
- **A recurring-icon piece:** the canvas has one `Icons · …` piece showing each icon the key
  screens repeat (rail, tabs, row states, header), in its states and colours.

### R-02 The logo mark

Evidence: the 1.2.0 GitHub judge named the swapped logo "the biggest gap". The digest already
flags the logo (`logo: true`) and keeps it out of what is copied into the canvas.

- A product logo is a trademark, whatever the licence of the icon set it ships in. It is kept as
  a reference-only file beside the canvas (`logo.svg`, git-ignored like `source.*`), never drawn
  into a piece as the product's own mark.
- The canvas records the logo's slot: box, colour per theme, and position in the header. The header
  piece draws a neutral mark of the same size, shape class and colour, labelled as a stand-in.
- `SKILL.md`'s "Building with a taste" says a build for the user's own use may place the
  reference logo itself, and that the canvas never does.

### R-03 Surfaces per region, per theme

Evidence: in GitHub dark, the 1.2.0 builders swapped the sidebar and canvas tones and made the
header 12px too tall. ClickUp's board columns were tinted to full height, and its chips came out
round. `elements.json` records `fill: null` on `main` (the colour is painted by an ancestor), so
the colour a region actually shows is never written down.

- **The digest records regions:** the header, sidebars, main canvas, right rail, footer, and repeated
  columns or lanes. For each: its box and height, the **effective painted background** (the first
  painted ancestor, including `body` and `html`), the edges that separate it from its neighbours
  (border side, width and colour, or none), and whether its fill spans the full height or ends
  with its content. This is done per theme.
- **`app-digest.md`** has a region table per theme.
- **The canvas** carries region tokens (`--surface-header`, `--surface-sidebar`, `--surface-canvas`,
  …) with a dark value for each. A `Layout · regions` piece shows the screen's regions at their
  true proportions, with their surfaces and edges.
- **`M check`** warns when a region token has no dark value, when two regions' measured surfaces
  are swapped in a piece, and when a header or rail piece's height differs from the measurement
  by more than 2px.

### R-04 The guard asks less, deciding by structure

Evidence: GitHub "Files changed" and "Close user navigation menu", and ClickUp "Goals" and
"Close window", still ask. The label-based fix failed two security reviews (pass 2: P1-A, P2-B,
P2-C, P3-D–F).

- A control passes without a code only on **structural** evidence, never on looser wording:
  - **a close of the interface:** the control is the close control of an open `dialog`, `menu`,
    `popover` or `[aria-modal]` container (its own button, or the button whose `aria-controls` or
    `aria-expanded` points at that container), and the container itself holds no form to submit;
  - **a tab or link:** an `<a href>` (any role) whose resolved URL is same-origin and passes
    `goCheck`, with no script handler attributes, and which sits in a `tablist`, `nav`, or a
    `menu` whose items are all links. Its label is not read at all;
  - **anything else** keeps 1.2.1's rules.
- Every refused row in the 1.2.1 tests stays refused, including the security lens's scenarios
  (P1-A "Hide navigation" with `aria-expanded=true`, P2-B "Collapse sidebar" in a dialog, P2-C,
  P3-D–F).
- The check stage's security lens must pass. Per the jr rule, after two failed rounds the
  question goes back to the user.

### R-05 The bench scores the rendered font

- `~/Documents/deep-taste-bench/tools/compare.mjs` scores type family by the face that rendered,
  by default, with the declared family kept as a second column. `rendered-family.py` is retired.
- This is a local bench tool. It is never part of a release.

### R-06 Loop 2's deferred walk issues

Re-verify each at design, and fix those still present:

- `E key Escape` and menu closing (Figma #7);
- submenu hover (Figma #8);
- tree rows in `look` (Figma #9);
- `E links` on canvas apps (Figma #10);
- content colours in merge (Figma #11);
- hashed icon labels (GitHub #8): this overlaps with R-01's naming;
- inline link text in samples (GitHub #9);
- the consent message (Figma #15);
- header width for Swaps (Figma #17);
- `look`/`snap` viewport text (Vercel #13);
- waiting for SPA routes (Notion #10).

### R-07 Gaps from the ibelick baseline

Baseline (2026-12-18, `~/Documents/deep-taste-bench/github-h2h/`): one blind judge saw the three
candidates per screen, unlabelled and in random order; the key was kept outside the bench. Averages
over the three screens and both themes:

| side | palette | type | spacing | shape | components | icons | layout | overall | measured (rendered font) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| deep-taste 1.2.0 | 8.0 | 7.7 | 7.0 | 7.7 | 7.3 | 7.3 | 7.0 | 7.0 | 97 |
| ibelick extract only | 7.8 | 6.3 | 7.3 | 7.7 | 6.7 | 7.0 | 7.7 | 6.7 | 84 |
| ibelick extract + refine | 7.7 | 6.3 | 7.0 | 7.7 | 6.7 | 7.0 | 7.0 | 7.0 | 85 |

deep-taste wins on type (system font as rendered; ibelick loads Mona Sans), components, palette
and icons. ibelick's raw canvas wins on spacing and layout: on the repository screen, the judge
ranked ours last, because its tab bar was about 12px too tall and its About column about 24px too
wide. ibelick's canvas has a `Layout` piece with measured column shares (74:22), and deep-taste has
nothing like it. Every side missed the sidebar and canvas surfaces (light sidebar grey instead of
white; dark sidebar and main swapped), the Languages bar, and centred table headers.

Gaps added to this loop:

- **R-07a, region geometry:** this is folded into R-03. The `Layout · regions` piece carries the measured
  column widths and shares and the header, tab-bar and rail heights, and `M check` holds pieces to
  them (±2px).
- **R-07b, key-screen components:** each distinct component on a key screen (for example a
  language bar, or a rendered table with its alignment) gets a piece, or a `coverage.md` line with
  a reason. `M check` warns when a component the digest saw on a key screen has neither.

### R-08 Refine pass: dropped

The rule set at define was to adopt refine-taste's loop only if it gained a judged point or more. It
gained 0.33 overall (6.67 → 7.0), and it lowered spacing and layout. ibelick's extraction-time
measurements of region proportions are what beat us, and R-07a takes that over. The judged
overall tie met the manifest's written flip condition, but the evidence puts the cause in region
geometry, not in a refine loop, so the verdict stays hybrid with that slice added.

### R-09 Compatibility

- Loops 1 and 2 stay true (their R-IDs, A-IDs and the 1.2.1 guard rows).
- The CLI stays backward compatible. New output sits in new keys and files.
- No runtime dependencies. Icon data comes from the page itself, or from the allow-listed open sets
  over the network permitted below.
- `SKILL.md` stays under 500 lines.
- New code has `node:test` tests on fixtures, without the network.

## Acceptance

- **A-01 (R-01):**
  - On fixtures with Octicons, a symbol-sprite set with meaningful ids, hashed classes, and an icon
    in a coloured tile, the digest records the name or meaning, paint, box and container.
  - The canvas written from the 1.2.0 GitHub and ClickUp runs has an `Icons` piece with no Unicode
    or emoji icon. `M check` fails on a planted `☰`.
- **A-02 (R-02):** GitHub's `mark-github` is saved as `logo.svg`, git-ignored. No piece contains its
  path. The header piece has a stand-in in the measured slot.
- **A-03 (R-03):**
  - On a fixture whose `main` is transparent over a painted `body`, the region table gives `body`'s
    colour.
  - On GitHub dark (the saved 1.2.0 snaps, re-measured), the sidebar and canvas surfaces differ
    and match the originals' pixels within ΔE 2.
  - `M check` flags a planted swap and a header 12px off.
- **A-04 (R-04):**
  - The four named controls pass on recorded DOM fixtures.
  - Every 1.2.1 refused row still refuses.
  - The check-stage security lens reports no P0 or P1.
- **A-05 (R-05):** compare.mjs on the 1.2.0 GitHub run scores type by rendered face: 97, ±1.
- **A-06 (R-06):** each issue still present has a fixture test that failed before the fix.
- **A-08 (R-07b):** on the 1.2.0 GitHub run, `M check` warns about the missing Languages bar and
  README table pieces, and is silent once they exist or are dismissed in `coverage.md`.
- **A-07 (R-09):** the full suite passes; `tsc` is clean; `SKILL.md` is under 500 lines.
- **A-10 (benchmark, after ship):**
  - The shipped loop-3 deep-taste and ibelick's extract + refine are run on the same 3 GitHub
    screens and briefs: blind rebuilds, one blind judge seeing both sides unlabelled and in random
    order, compare.mjs, and attribution.
  - **Pass:** deep-taste's overall judge score is above ibelick's refined canvas; its iconography
    and surface/layout scores are each at least 8.0; and no dimension is below ibelick's by more
    than 0.5. Every dimension where it loses is written up with its cause.

## Failure and edge behaviour

- **F-01:** an icon with no name, symbol or label (a hashed class only). Matching by outline is out of scope, so it is drawn as a measured box with
  the right paint and listed in `coverage.md` as "unnamed icon, size only".
- **F-02:** no allow-listed open set is reachable (offline). Stand-ins fall back to drawn
  primitives, and the canvas says so. The walk never fails for it.
- **F-03:** the logo is an `<img>` or a CSS background, not inline SVG. Save the reference file
  as-is; the slot is still recorded.
- **F-04:** a region has no landmark role (div soup). Find it by geometry: a full-height block at the
  left or right edge is a sidebar, and a full-width block at the top is a header. Label it as
  inferred.
- **F-05:** the structural guard cannot decide. It falls back to 1.2.1's refusal, never to a pass.

## Exclusions (this loop)

- Marketing websites (loop 4).
- Copying a product's own icon artwork that is not openly licensed, and drawing any logo into a
  piece.
- Matching icons by outline shape (image similarity).
- Spoofing user agents, hiding automation flags, or solving challenges.
- Loop 1's still-deferred plan tasks (lint-build, web components, contrast, OKLab, limits as
  flags, eval harness changes, changelog).

## Leverage verdict

**hybrid.** See [docs/leverage/2026-12-18-manifest.md](docs/leverage/2026-12-18-manifest.md).

- **Leverage:**
  - `@primer/octicons` (MIT, 410 icons) and `lucide-static` (ISC), from jsdelivr, for open glyphs
    and stand-ins (R-01);
  - the page's own inline SVG paths for vendorable sets;
  - the 1.2.0 bench runs as fixtures.
- **Build:** the deep-taste logic for every R-ID.
- **The contender:** ibelick's `extract-taste` + `refine-taste`, the upstream deep-taste was forked
  from. It cannot sign in, has no app walk, no dark pass, no icon or region capture, and its
  instructions forbid using the source's icons. Baseline: tied on the judged overall (7.0), behind on
  measured (85 vs 97), ahead on spacing and layout. R-07a takes that slice over.
- **What would flip it:** the baseline shows extract + refine matching or beating deep-taste 1.2.0
  overall on GitHub. Then loop 3 would adopt its refine loop first, before the capture work.

## Permissions, network, secrets

Loop 2's table stands. New this loop:

| Need | Why (R-ID) | Scope |
| --- | --- | --- |
| Fetch `cdn.jsdelivr.net/npm/@primer/octicons@<pinned>/…` and `…/lucide-static@<pinned>/icons/<name>.svg` | R-01 | GET only, pinned versions, allow-listed packages, only the glyphs a canvas uses. User approved 2026-12-18: "Yes, open sets only". Amended at check 2026-12-19, user chose "Amend to add both": also exactly `@primer/octicons@19.44.0/build/data.json` and `lucide-static@1.94.0/tags.json` (the catalogues, sha256-pinned, cached once); nothing else in those packages |
| Read the logo's inline SVG and save it beside the canvas | R-02 | Reference only, git-ignored, never inside a piece |
| Read computed styles of ancestors for regions | R-03 | In-page, read-only, as the existing digest |

No secrets. Sign-ins stay in the local Chrome profile.

## Publish channel

The user's GitHub repo, through a curated `release-1.3.0` branch from `origin/main`, with only the
release paths. The loop stops at an open PR; merging is the user's act.
