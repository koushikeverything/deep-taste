# deep-taste — SPEC (loop 1: high-priority improvements)

Source brief: `extract-taste-improvement-plan.md` (written for upstream extract-taste, cloned
2026-12-09). This loop applies its high-priority tasks to the user's fork, **deep-taste**, which
already adds a whole-product walk (`explore.mjs`) on top of the original.

Decisions settled at intake (2026-12-09): improve the fork, not upstream. The project lives at
`~/Documents/deep-taste`, with the skill in `skills/deep-taste/`. Scope: high priority first.
Publish channel: the user's own GitHub repo. `tsc` and `tailwindcss` are dev-only installs. A
tracker is kept.

## Target class

**agent-skill.** The artifact is a `SKILL.md` plus scripts that the agent runs. That is the
smallest class that serves every R-ID. Nothing needs a plugin (no hooks, agents or commands), an
MCP server (the scripts are run as CLI calls, not exposed as tools), or a connector. The tier
(portable or Claude-native) is decided at design. Today's frontmatter (`name`, `description`)
already fits the portable tier.

## Purpose and users

Gives a coding agent working examples of a product's visual style: values, rules and rebuilt
elements on a canvas, measured from what the browser renders. Primary user: the repo owner,
building UIs "in the style of" a source. Secondary: anyone who installs the skill from the
owner's GitHub repo.

This loop makes measurement more complete (dark theme, interaction states), makes the output
reusable outside the canvas (standard token files), and makes the code safe to change (modules
and tests).

## Trigger moments

What the user says when this skill should be used (existing ones, keep them):

- "extract the taste of <url>", "capture this site's style", "study this app's design system"
- "build this in the style of <product>", "make it look like <site>"
- "cover the whole app / every page / logged in"
- "use the canvas in taste/ to build …"

New this loop:

- "capture the dark mode too", "get both themes"
- "show me its focus states / pressed states / input styles"
- "export the tokens", "give me tokens.json", "a Tailwind theme from the taste", "use these tokens
  in another project"

Not this skill: cloning a site's layout and pages (`clone-it`), Figma variables (Figma connector),
general Tailwind setup.

## Requirements

- **R-01 Split the measuring script into modules** (source task 3.1).
  - `measure.mjs` stays the CLI entry.
  - Browser control, site, image, check and digest formatting move to `lib/*.mjs`.
  - The in-page probes (DIGEST, CONSENT, SETTLE, CHECK, palette, GRID) move to `page/*.js` as
    plain-JS IIFEs, loaded with `readFileSync`.
  - Every `.mjs` gets `// @ts-check` and JSDoc on its public functions.
  - Remove the double escaping.
  - Keep every name `measure.mjs` exports today: `findChrome`, `sleep`, `timeout`, `evaluate`,
    `screenshot`, `viewport`, `hoverShots`, `digestMarkdown`, `SETTLE`, `DIGEST`, `CONSENT`.
    `explore.mjs` and `pane-probes.src.mjs` import them.
- **R-02 Tests with `node:test`** (source task 3.2).
  - No runtime dependencies. Tests assert on specific values, not whole snapshots.
  - Chrome-dependent tests skip with a clear message when Chrome is absent.
  - Fixtures: `basic.html`, `dark.html`, `states.html`, `palette.png` (known shares),
    `canvas-ok/`, `canvas-bad/` (expected problem list), and a tokens fixture canvas.
  - `npm test` runs them.
- **R-03 Dark theme pass on `M site`** (source task 1.1).
  - `--themes light,dark` (default `light,dark`).
  - Before each desktop pass, call `Emulation.setEmulatedMedia` with `prefers-color-scheme`.
  - Outputs:
    - `digest.json` is light, same shape as today.
    - `digest.dark.json` and `desktop-dark-N.png` are written only when the dark digest differs.
    - `digest.diff.md` lists the colours, fills and variables that change.
    - On a light-only page, print `no dark theme detected` and write no dark files.
  - `explore.mjs snap --theme` keeps working.
  - SKILL.md step 2: when the diff isn't empty, tokens get light and dark values.
- **R-04 Focus, pressed, input and disabled states on `M site`** (source task 1.2).
  - Generalise `hoverShots()` to `stateShots()`.
  - States per target:
    - rest and hover
    - focus, reached by keyboard (`Input.dispatchKeyEvent` Tab until the target is
      `document.activeElement`), falling back to `.focus()` with a note
    - press: `mousePressed`, screenshot, `mouseReleased`
  - The first visible input, select or textarea: rest, focused, and with typed text.
  - Disabled controls (`:disabled`, `[aria-disabled=true]`).
  - `--states N` (default 4).
  - Files: `state-<i>-<rest|hover|focus|press>.png`. The `hover-<i>-rest|hover.png` names stay as
    aliases.
  - `hoverShots` stays exported and keeps its behaviour for `explore.mjs`.
- **R-05 Token export** (source task 2.1).
  - `M tokens taste/<slug>/index.html` reads the `--taste-*` custom properties.
  - It writes, beside the canvas:
    - `tokens.json`: W3C Design Tokens (DTCG) format, with `$type` `color`, `dimension`,
      `fontFamily`, `cubicBezier` or `duration`.
    - `tailwind.theme.css`: a Tailwind v4 `@theme` block.
  - Dark values, when the canvas has them, go in a dark mode group and a dark block.
  - SKILL.md runs `M tokens` at the end of step 5 and lists the files in step 6.
- **R-06 Compatibility.**
  - The CLI stays backward compatible: commands, arguments and output file names and shapes. New
    behaviour sits behind new flags or new files.
  - The installed skill has zero runtime dependencies (Node built-ins and CDP only).
  - The `canvas.js` template contract is untouched, so existing canvases still load.
  - `explore.mjs` and `pane-probes.js` still work. Regenerate `pane-probes.js` if DIGEST's text
    changes.
  - SKILL.md stays under 500 lines and is updated wherever the agent's steps change.
- **R-07 No relative links outside the skill folder** (source task 5.1). **Already covered** by
  the fork (manifest row 5). This loop only keeps it true.

## Acceptance

- **A-01 (R-01)**
  - Before and after the split, `M site`, `M image` and `M check` on the test fixtures give a
    byte-identical `digest.json` and `palette.json`, and the same check output (timestamps
    ignored).
  - `tsc --noEmit --allowJs --checkJs` passes.
  - `node explore.mjs` (usage) and `node pane-probes.src.mjs` run without error.
- **A-02 (R-02)** `npm test` passes with Chrome. With `CHROME_PATH` pointing nowhere and no
  Chrome found, Chrome tests are reported as skipped, not failed.
- **A-03 (R-03)** On `fixtures/dark.html`, `digest.dark.json` holds the dark values and
  `digest.diff.md` lists them. On `fixtures/basic.html` (light only), no dark files exist and the
  message is printed.
- **A-04 (R-04)** On `fixtures/states.html` (distinct `:hover`, `:focus-visible`, `:active`,
  `:disabled` styles):
  - The rest, hover, focus and press shots of a target differ pairwise (pixel compare).
  - The disabled control and the input (rest, focused, typed) are captured.
  - The printed summary lists each state's transition.
  - The `hover-*` alias files exist.
- **A-05 (R-05)** On the tokens fixture canvas:
  - `tokens.json` parses, and every `--taste-*` value appears exactly once.
  - `tailwind.theme.css` builds with Tailwind v4 (dev install).
  - A fixture with dark values gets a dark group and a dark block.
- **A-06 (R-06)** On a pre-change canvas (`canvas-ok/`), `M check` passes before and after. Every
  pre-existing CLI command's usage line is unchanged except for new optional flags.
  `skills/deep-taste/` contains no `package.json` dependencies.
- **A-07 (R-07)** `grep -E "\]\(\.\./" SKILL.md` finds nothing.

## Failure and edge behaviour

- **F-01** No Chrome: `M` commands fail with the existing "no Chrome found" guidance. Tests skip
  and don't fail.
- **F-02** Dark emulation does nothing (site ignores `prefers-color-scheme`, or theme set by a
  class or JS toggle): treat as light-only. The message says media-query dark themes only, and
  suggests `E snap --theme` or toggling by hand.
- **F-03** Tab never reaches the target (focus trap, `tabindex=-1`, more than N tabs): fall back to
  `.focus()` and mark the focus shot `forced`. `:focus-visible` may not apply.
- **F-04** No input or disabled control on the first screen: skip those shots and say so in the
  summary. Not an error.
- **F-05** A canvas with no `--taste-*` properties: `M tokens` exits non-zero with a message
  naming what it expected. A value with an unknown type is exported with no `$type` and listed as
  a warning.
- **F-06** Typing into an input never submits a form: no Enter key, and the text is a fixed
  harmless sample.

## Exclusions (this loop)

The plan's medium and low priority tasks:

- 1.3 multi-page: largely covered by `explore.mjs merge`
- 1.4 motion
- 2.2 lint-build
- 2.3 web components
- 2.4 contrast
- 3.3 OKLab
- 3.4 limits as flags. Only `--themes` and `--states` are added now.
- 4.1 eval
- 5.2 changelog

Also excluded: an upstream PR to ibelick/skills, and changes to `canvas.js` and to the
`explore.mjs` walk beyond keeping it working.

## Leverage verdict

**hybrid.** See [docs/leverage/2026-12-09-manifest.md](docs/leverage/2026-12-09-manifest.md).

- Covered: R-07 by the existing fork (row 5).
- Partly covered, on the whole-product path only: theme and state capture (rows 2–3). Those don't
  reach `M site`.
- Build: R-01 to R-06.

## Permissions, network, secrets

| Need | Why (R-ID) | Scope |
|---|---|---|
| Launch local headless Chrome over `--remote-debugging-pipe` | R-03, R-04 (existing behaviour) | Throwaway profile, no extensions, no network port. Unchanged. |
| Fetch the URL the user gives | R-03, R-04 (existing) | Only that URL. No new network egress. |
| Load a local canvas file in Chrome | R-05 | `file://` only, no network |
| Keyboard and mouse input into the measured page | R-04 | Tab, a press without submit, typing a fixed sample into one input. Never Enter, never a password, payment or code field (F-06). |
| Write files into the output dir and beside the canvas | R-03, R-05 | Only the paths the CLI is given |
| Dev-only packages `typescript`, `tailwindcss` | A-01, A-05 | Repo-root `package.json` `devDependencies` only, never inside `skills/deep-taste/` |
| Link `~/.claude/skills/deep-taste` to `skills/deep-taste/` | Install (intake decision) | Done at ship, after backing up the installed copy |

No secrets.

## Publish channel

The user's own GitHub repo (`gh` is authenticated, there's no remote yet). Creating the remote and
pushing public are the human's acts. Licence: keep the MIT `LICENSE` with Julien Thibeaut's
copyright, and add the fork's notice.
