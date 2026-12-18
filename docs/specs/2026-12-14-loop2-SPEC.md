# deep-taste: SPEC (loop 2: products done properly)

Loop 1's spec is archived at `docs/specs/2026-12-09-loop1-SPEC.md`. Its requirements stay in force
as shipped behaviour; R-13 below keeps them true.

## Sources

- **The benchmark** (2026-12-11, `~/Documents/deep-taste-bench/REPORT.md`, `tools/synthesis.json`): deep-taste
  1.1.0 on 5 signed-in products (Vercel, Notion, GitHub, Figma, ClickUp), 15 key screens rebuilt
  blind from the canvas. It traced 474 differences to a cause. Only 8 were never seen; 76% (84% of
  high and medium) were measured and then left out of the canvas or written wrong. It proposed 8
  fixes. Per-product evidence is in `<product>/judging/attribution.md` and `run-log.md`.
- **The user's observations** (2026-12-14), settled at intake:
  1. classify the link;
  2. don't take over the screen: option 1, sign in visible, walk hidden;
  3. read the docs to cover every module.

## Settled decisions (2026-12-14)

- **Scope:** the 8 benchmark fixes, the 3 user asks, and the walk bugs that recurred in two or more
  products' run logs.
- **Deferred:** deep coverage of marketing websites, to a later loop.
- **Screen:** sign in in a small visible Chrome window, then walk hidden with the same profile and
  identical measurements. Never bring the window to the front. The agent's built-in browser is an
  opt-in only.
- **Fonts:** download a font only when its licence is open (OFL, Apache, MIT), from Fontsource.
  Never copy a proprietary font.
- **Close:** the loop stops at an open PR, and the user merges.

## Target class

**agent-skill**, unchanged: `SKILL.md` plus Node scripts the agent runs.

- There are no hooks, agents, commands or tools to expose, so nothing calls for a plugin, MCP server
  or connector. This is the same reasoning as loop 1.
- Portable tier (frontmatter `name` and `description` only), unless design finds a reason
  otherwise.

## Purpose and users

Gives a coding agent working examples of a product's visual style. It is a canvas of values, rules
and rebuilt elements, measured from what the browser renders, plus token files.

- **Primary user:** the repo owner, building UIs in the style of a product they use.
- **Secondary users:** people who install it from github.com/koushikeverything/deep-taste.

Loop 2 makes a signed-in product capture faithful, complete and unobtrusive:

- the canvas carries what was measured;
- the walk covers every module the docs name;
- the user can keep working while it runs.

## Trigger moments

Existing moments, all kept:

- "extract the taste of <url>", "capture this site's style", "study this app's design system"
- "build this in the style of <product>", "make it look like <site>"
- "cover the whole app / every page / logged in"
- "use the canvas in taste/ to build …"
- "capture the dark mode too", "get both themes"
- "show me its focus states / pressed states / input styles"
- "export the tokens", "give me tokens.json", "a Tailwind theme from the taste"

New this loop:

- "get the taste of Linear": a product name, or a marketing URL that may mean the app
- "capture every module / screen of <product>", "cover the whole product from its help docs"
- "do it in the background", "don't take over my screen", "I need to keep working while it runs"
- "ship the fonts with the canvas", "use the product's real icons"

Not this skill:

- cloning a site's layout and pages (`clone-it`);
- Figma files and variables (Figma connector);
- general Tailwind setup;
- deep capture of a marketing website's pages (a later loop).

## Requirements

### R-01 Classify the link: marketing website or product (user ask 1)

- `E classify <url>` and the start of `E open` sort a link as:
  - `website`: a marketing or public page;
  - `product-entry`: a login, signup or SSO page;
  - `product`: a signed-in app screen or app host;
  - `unknown`.
- Signals come from the URL and the page:
  - app host or path, such as `app.`, `/login`, `/signup`, `/dashboard`, `/workspace`;
  - a password field;
  - "Log in", "Sign up" or "Open app" links on a marketing page;
  - a redirect from an app URL to a marketing host.
- Each answer prints its evidence, and for a website also the product's sign-in or app URL found on
  the page.
- **SKILL.md:**
  - When the link is a `website` with a product behind it, or `unknown`, ask the user in one line
    before anything else: "That's <product>'s website. Do you want the website's look, or the
    app's?"
  - A product name with no URL resolves to the product's app URL, and the same question applies.
  - The answer picks the path: website goes to step 1 (one screen); app goes to step 1W (whole
    product).
- When a signed-in visit to the root redirects to marketing, as Notion does, `E open` tries the
  product's login or app URL and says so.

### R-02 Don't take over the user's screen (user ask 2, option 1)

- **Sign-in:** `E open` launches Chrome headless with the saved profile by default.
  - If the page shows a login wall, it relaunches a small visible window: about 520×760, placed
    away from the centre, with the same profile. Only then does it ask the user to sign in.
  - When `E login` sees the wall gone, it closes the visible window and relaunches headless with
    the same profile.
- **Never steal focus:** no `Page.bringToFront`, and no new windows during the walk. Tabs are
  created in the existing context.
- **Identical measurements:** every snap, look and state call sets the viewport explicitly
  (1440×900 at 1×, or 390×844 at 2× for phone), whatever the window size, headless or not.
- **Fallback:** when headless is refused (a bot or challenge wall, or the sign-in lost under
  headless), relaunch a headed window off to the side.
  - It takes focus once at launch (manifest: degraded), and the run says so.
  - It never spoofs the UA, never hides `navigator.webdriver`, and never attempts a challenge.
- `E open … --show` keeps a visible window for anyone who wants to watch.
- `E status <run>` says whether the run is headless or visible, and signed in or not.
- **Opt-in built-in browser:** a SKILL.md section explains how to capture one screen's digest
  through an agent's built-in browser. It runs `page/digest.js` through the browser's JS tool and
  saves the JSON. It also states the limits: no forced states, the pane's viewport, scaled
  screenshots.

### R-03 Map every module from the docs, then cover it (user ask 3)

- **`E docs <product-url|help-url> <run>`** builds `R/docs.json`, a list of articles, each with
  title, URL, section or category, and source. It tries, in order:
  1. `/llms.txt` on the product, docs and help hosts;
  2. the Zendesk Help Center API (`/api/v2/help_center/<locale>/{sections,articles}.json`), paged;
  3. sitemaps, with a locale filter (default `en`), keeping every article URL and a title derived
     from its slug instead of collapsing articles into a single pattern (bench ClickUp #11).
- **It seeds `R/map.md`:** one row per module (section or category), with its article count and
  the paths the docs name. For example, "Settings → Members" is extracted from the top articles'
  text, at most 40 fetched.
- **`E docs <run> --search "<term>"`** finds articles by title and section during the walk. It is
  for an unfamiliar screen, or for finding where a feature lives.
- **`E coverage <run>`** compares `map.md` against `snaps.jsonl` and prints:
  - modules visited, unvisited and skipped (with their reasons);
  - coverage as a percentage of modules;
  - the next unvisited modules in docs order.
  - `E merge` prints the same summary.
- **SKILL.md 1W.a** runs `E docs` before signing in, and walks module by module. The walk isn't
  done until every map row is visited, marked "same as snap N", or skipped with a reason. The
  summary reports coverage.

### R-04 Write the canvas from the measurements (fix 1)

- **`M check` gains measured-versus-canvas checks**, run when the canvas folder holds an
  `app-digest.json` or the run is given with `--run R`:
  - Every ● value (border colour and width, radius, shadow, transition) must be used in a piece
    or listed in the canvas header's `Dismissed:` line with a reason. A missing one is a warning
    that names the value and its count.
  - Any Rules or Avoid line that forbids a ● value is flagged (for example "Avoid radii above 13"
    against ● 9999px, or "Avoid weights above 600" against a measured 700).
  - The digest has real borders but the canvas draws edges only as `box-shadow` rings: flagged.
  - A piece's (font-size, weight) pair that matches no type row: flagged.
- **SKILL.md step 2:**
  - Edges use the property the source uses.
  - Rules may not contradict a measured value.
  - The `:root` cap rises from 12 to 20 values per theme (bench Notion #15, ClickUp #15, Vercel
    #12), and `check` warns above 20.

### R-05 A real dark pass (fix 2)

- **`E merge` splits `app-digest.md`** into Light and Dark sections, each ranked within its own
  theme. Theme-only values are listed in full, not cut at about 18 rows. Root variables are
  resolved per theme.
- **`E snap --theme dark` detects a no-op:** the page's computed colours equal those of the last
  light snap of the same URL, or `prefers-color-scheme` changes nothing.
  - It prints a loud warning and records `themeApplied: false`.
  - Merge then doesn't report the snap as an emulated dark scheme seen.
  - SKILL.md: ask the user before switching the product's own theme setting, and set it back
    afterwards.
- **`M check`:** when the canvas has a dark block, flag pieces with literal colours or shadows and
  no dark override.
- **`M tokens`:** export layered shadows as the DTCG shadow type (an array of shadow objects),
  instead of skipping them (bench Notion #14, GitHub #10, Figma).

### R-06 Tie values to the element they were measured on, at 1:1 (fix 3)

- **`E snap` writes `elements.json`**: up to 40 visible interactive and landmark elements, each
  with role, label, box, font (size, weight, line height, family stack), padding, radius, border,
  fill, ink and shadow.
- **SKILL.md steps 3–4:**
  - A piece copies its size, type, radius and padding from the element it represents in
    `elements.json`, not from a global role or an estimate.
  - Layout pieces are drawn at the true 1440 width, with the measured fixed widths.
  - `coverage.md` names the snap and element each piece came from.

### R-07 Measure and draw icons (fix 4)

- **The digest records icons:** for each inline SVG or icon-font glyph in view:
  - box size, glyph extent, stroke width, filled versus stroked, and colour;
  - its identity: a class such as `octicon-*` or `lucide-*`, a `data-icon` attribute, a symbol id.
- `digest.md` summarises icon style per snap. `E merge` ranks icon styles across snaps.
- **Canvas:**
  - When the identity matches an allow-listed open-licensed set (Octicons MIT, Lucide ISC,
    Heroicons MIT, Phosphor MIT, Tabler MIT, Feather MIT, Material Symbols Apache-2.0), use the
    glyphs actually on screen, and put a licence note in `coverage.md`.
  - Otherwise, draw the canvas's own glyphs at the measured size, stroke and fill style.
  - The product's logo is kept as a reference-only image.

### R-08 Cover the persistent shell (fix 5)

- **`E merge` lists shell elements:** elements from `elements.json` present on most snaps, matched
  by role, label and box (sidebar rows and footers, account rows, banners, badges, view bars).
- **`M check`:** each shell element needs a piece or a `coverage.md` line with a reason. A missing
  one is a warning.

### R-09 Ship the fonts (fix 6; egress approved 2026-12-14)

- **`M fonts <taste-dir>`:** for each family the canvas uses:
  - normalise the name (`GeistSans` becomes Geist; drop VF, Variable, Text and Display);
  - look up its licence at `api.fontsource.org`;
  - when it is OFL, Apache or MIT, download the variable woff2 (latin) from the Fontsource CDN into
    `taste/<slug>/fonts/`;
  - write a local `@font-face` in the canvas, then the licence file name.
- Proprietary or unknown fonts are never downloaded. The canvas names the font plus an open
  substitute, and says so.
- System font stacks (`-apple-system`, `system-ui`, `ui-sans-serif`) need nothing.
- SKILL.md step 5 runs `M fonts` before `M check`.

### R-10 Consistent snaps and clean digests (fix 7)

**Snaps**

- Every snap applies the viewport override, including `--still` and snaps with a dialog open. A
  `--still` snap keeps the hover or open state by not scrolling, but the size still comes from the
  override.
- `snaps.jsonl` records viewport, device pixel ratio, still flag, theme requested and theme
  applied.
- Chrome launches with `--force-color-profile=srgb`, so PNGs are sRGB.
- One file-name scheme: `desktop-N.png` always, and `screen.png` stays as an alias when there is a
  single slice (bench all products #1).

**Digests**

- Leave out visually hidden text: sr-only, clipped, zero-size or off-viewport.
- Always keep the screen's largest text style, even past the 18-row cut.
- Keep the whole font-family stack.
- Convert `color(srgb …)` and other colour spaces to hex with alpha.
- Strip transparent `0 0 0 0` shadow layers, and print whole shadow stacks.
- Print pill radii as `9999px`, not `1.67772e+07px`.
- Don't truncate transition property lists mid-word.
- Label root variables that differ only under a media query (for example "reduced motion: 0s").
- Count `::before` and `::after` colours, so underline tabs register.

### R-11 Leave the product as it was found (fix 8)

- **`E snap --phone`:**
  - record the shell's main element boxes (sidebar and header) before the phone pass;
  - after restoring 1440, compare them again;
  - if the layout changed (for example the sidebar collapsed), print what changed and the control
    that restores it;
  - SKILL.md: ask the user before restoring.
- **`E look`'s ⚠ guard:**
  - Controls that only change the view (open and close sidebar, search, menu, more, expand,
    collapse, tabs, filters that don't save, share dialogs that only open) are not flagged.
  - Controls whose label or role signals a write (save, delete, send, create, invite, publish,
    submit, archive, pay) stay flagged.
  - The guard is the same for a click and its keyboard shortcut.

### R-12 Walk bugs that recurred across products

**`E states`**

- Don't crash when an element has no transition (`Cannot read properties of null`). This happened
  in Notion, Figma and ClickUp.
- Keep `look`'s numbering valid across `states` calls by re-resolving the element by its stored
  selector (Notion, Figma).
- When the element itself shows no hover or press change, try its parent and its nearest
  interactive ancestor, and report where the style sits (Vercel, Notion, Figma, ClickUp).

**`E click`**

- Report `no visible change` when neither the URL, the open layers nor the DOM size changed,
  instead of claiming success (ClickUp #4, Figma #16).

**`M check`**

- Don't flag a content-cut-off on a piece whose 1:1 shot shows the content fitting (Figma #13,
  ClickUp #14).
- Don't flag a system font as unloaded (Notion #9).
- Don't flag an inline SVG `xmlns` as a remote load (Notion #13).
- Do warn on a remote font `<link>` (GitHub #7).

**`--theme`**

- `--theme` no longer doubles the snap name (Vercel #2).

**SKILL.md: the signed-in source piece**

- The signed-in source piece uses the sign-in page, or a screen with nothing private on it, and
  says which (Notion #16, GitHub #11).

### R-13 Compatibility

- Loop 1's R-01 to R-07 stay true.
- The CLI stays backward compatible: commands, arguments, output names and shapes. New behaviour
  sits behind new commands, flags or files. The default switch to headless walking is the one
  intended behaviour change, and `--show` restores the old window.
- No runtime dependencies (Node built-ins and the CDP). The `canvas.js` contract is unchanged.
  `pane-probes.js` is regenerated if DIGEST's text changes.
- `SKILL.md` stays under 500 lines. Detail moves to a reference file inside the skill folder if
  needed, with no `../` links.
- New code has `node:test` tests on fixtures, without the network. The network-touching paths
  (docs, fonts) are tested against local fixture servers or saved responses.

## Acceptance

- **A-01 (R-01):** `E classify` on fixtures and on recorded real pages:
  - The fixtures cover a marketing page with a "Log in" link, a login page with a password field,
    an app page, and a marketing redirect.
  - It returns `website`, `product-entry`, `product`, and `website`-with-app-URL respectively,
    each with its evidence lines.
- **A-02 (R-02):**
  - On a fixture app behind a fake login wall, `E open` starts headless.
  - It relaunches a visible window only for the wall.
  - After a simulated sign-in, `E login` relaunches headless with the same profile.
  - `grep bringToFront` finds no call in the skill.
  - A snap taken headless and the same snap taken with `--show` give byte-identical `digest.json`
    (timestamps ignored) and screenshots of the same size.
- **A-03 (R-03):**
  - With saved llms.txt, Zendesk and sitemap fixtures, `E docs` writes `docs.json`, with every
    article titled and sectioned, and `map.md`, with one row per section.
  - `--search` finds an article by a title word.
  - `E coverage` on a run with 3 of 5 modules snapped reports 60% and lists the 2 unvisited
    modules in docs order.
- **A-04 (R-04):** A `canvas-bad` fixture is checked against an `app-digest.json` fixture.
  - The fixture has a ● border, a ● 9999px radius used nowhere, an Avoid line forbidding a ● value,
    edges drawn only as rings, and a piece at an unmeasured size and weight.
  - `M check` reports each one by name. The matching `canvas-ok` fixture passes.
- **A-05 (R-05):**
  - Merge of a fixture run with light and dark snaps gives separate Light and Dark sections, with
    every dark-only value listed.
  - A dark snap of a page that ignores `prefers-color-scheme` prints the no-op warning and records
    `themeApplied: false`.
  - `M tokens` writes a layered shadow as a DTCG shadow array.
- **A-06 (R-06):** On the states fixture, `elements.json` holds each control's box, font and
  padding exactly as computed.
- **A-07 (R-07):** On an icon fixture (one Lucide-class stroked SVG, one filled custom SVG, one
  icon font), the digest records each icon's size, stroke, fill style and identity.
- **A-08 (R-08):** Merge of a fixture run where a sidebar footer appears on 4 of 5 snaps lists it
  as shell, and `M check` warns when no piece or `coverage.md` line names it.
- **A-09 (R-09):** Against a local stand-in for Fontsource:
  - an OFL family is downloaded and wired with a local `@font-face`;
  - a proprietary family is not downloaded and its substitute note is written;
  - `-apple-system` is skipped.
- **A-10 (R-10):**
  - `--still` and dialog snaps of the fixture are 1440×900 at 1×.
  - `snaps.jsonl` carries viewport, DPR, still, theme requested and theme applied.
  - The PNGs carry an sRGB profile, or none (no P3).
  - The digest of a fixture with sr-only text, a `color(srgb …)` fill, transparent shadow layers,
    a 9999px radius, a long transition list, a `::after` underline and a 3-family font stack
    reports each one correctly.
- **A-11 (R-11):**
  - On a fixture whose sidebar collapses under 768px and stays collapsed (via localStorage), the
    phone snap reports the change and names the restoring control.
  - `E look` on a fixture toolbar flags only the write controls.
- **A-12 (R-12):**
  - `E states` on an element with no transition succeeds.
  - Numbering survives two `states` calls.
  - A parent-hover fixture reports the style on the parent.
  - `E click` on a no-op control reports no visible change.
  - The four `check` false-positive fixtures pass.
  - The remote font link warns.
- **A-13 (R-13):**
  - `npm test` is green.
  - `tsc --noEmit` is green.
  - `claude plugin validate`-equivalent structural checks from loop 1 are green.
  - Every pre-existing usage line is unchanged apart from new optional flags.
  - SKILL.md is under 500 lines.
  - There are no runtime dependencies.
- **A-14 (whole loop, at check):** Re-run the benchmark protocol on two products whose sign-ins
  are saved (GitHub, and ClickUp light).
  - The user's front app never changes during the walk.
  - Coverage is reported.
  - The measured composite is at least loop 1's (GitHub 90, ClickUp 77).
  - The blind judge's iconography score rises on at least one of the two.

## Failure and edge behaviour

- **F-01:** No docs found (no llms.txt, no help centre, no sitemap). `E docs` says so, and the map
  is built from the app's navigation as before. This isn't an error.
- **F-02:** A help centre in many locales. Default to `en`; `--locale` picks another.
- **F-03:** Headless is refused or loses the sign-in. Fall back to a headed window and say it takes
  focus once at launch. Never evade a bot check.
- **F-04:** The sign-in needs a second factor or SSO in another app. The visible window stays until
  `E login` sees the product. The timeout message says where the user is.
- **F-05:** `classify` is unsure (`unknown`). Always ask the user. Never guess the app.
- **F-06:** Fontsource is unreachable or the family is unknown. No download. Note the font and a
  substitute; the canvas still builds.
- **F-07:** An icon set's identity is ambiguous. Treat it as not open-licensed and draw our own
  glyphs.
- **F-08:** The phone pass changed the layout and the restoring control is flagged as a write.
  Report it and ask the user. Never click it unasked.
- **F-09:** A dark no-op on an app with an account theme setting. Never switch the user's theme
  without a yes, and set it back after.
- **F-10:** Typing, clicking and the read-only rules of loop 1 (F-06) still hold. Never Enter,
  never a password, payment or code field.

## Exclusions (this loop)

- Deep coverage of marketing websites (the user's later phase).
- Full measuring parity in the agent's built-in browser. It is an opt-in, single-screen digest.
- Spoofing user agents, hiding automation flags, or solving challenges.
- Copying proprietary fonts or icon sets.
- The loop 1 plan's still-deferred tasks: lint-build, web components, contrast, OKLab beyond its
  current use, limits as flags, eval harness changes, changelog.
- The single-product run-log issues not in R-12:
  - `E key Escape` and menu closing (Figma #7);
  - submenu hover (Figma #8);
  - tree rows in `look` (Figma #9);
  - `E links` on canvas apps (Figma #10);
  - content colours in merge (Figma #11);
  - hashed icon labels (GitHub #8);
  - inline link text in samples (GitHub #9);
  - the consent message (Figma #15);
  - header width for Swaps (Figma #17);
  - `look`/`snap` viewport text (Vercel #13);
  - waiting for SPA routes (Notion #10).
  These are logged as candidates for loop 3.

## Leverage verdict

**hybrid.** See [docs/leverage/2026-12-14-manifest.md](docs/leverage/2026-12-14-manifest.md).

**Leverage:**

- Chrome `--headless=new` with the saved profile: probed signed in on all 5 bench products (R-02).
- `/llms.txt` (4 of 6 hosts) and the Zendesk Help Center API (ClickUp 1211 articles, Figma 153
  sections) as the docs source (R-03).
- Fontsource for licence and files (R-09).
- Allow-listed open icon sets (R-07).

**Build:** the deep-taste logic for every R-ID. No registry server or installed skill captures a
signed-in product's taste.

**Degraded, designed around:**

- A headed window takes focus once at launch.
- The built-in browser lacks forced states and exact viewports, so it is opt-in only.

## Permissions, network, secrets

| Need | Why (R-ID) | Scope |
| --- | --- | --- |
| Launch Chrome headless with deep-taste's saved profile (`~/.cache/deep-taste/profiles/<host>`) | R-02 | Existing profile dirs only. `--remote-debugging-address=127.0.0.1`. No extensions |
| A small visible Chrome window for sign-in, and a headed fallback | R-02 | Same profile. Shown only for a login wall or a refused headless run |
| Fetch the product URL the user gives, and pages reached by walking it | R-01, R-03 (existing) | Read-only, as loop 1 |
| Fetch `/llms.txt`, the Zendesk Help Center API and sitemaps on the product's own docs and help hosts | R-03 | GET only, public endpoints. At most 40 article fetches per `E docs` run |
| Fetch `api.fontsource.org` and `cdn.jsdelivr.net/fontsource/…` | R-09 | GET only. Licence lookup and open-licence woff2. User approved 2026-12-14 |
| Keyboard and mouse input in the product | R-06, R-11, R-12 (existing) | As loop 1. Never Enter, passwords, payments or codes. ⚠ controls need the user's yes |
| Write files to the run dir and the taste dir | all | Only the paths the CLI is given |
| Dev-only `typescript`, `tailwindcss` | A-13 | Repo-root devDependencies only |

No secrets. Sign-ins stay in the local Chrome profile and are never read, copied or printed by
the skill.

## Publish channel

The user's GitHub repo, github.com/koushikeverything/deep-taste.

- The loop stops at an open PR from branch `loop2`.
- Merging, tagging and the install symlink refresh are the user's acts.
- Version 1.2.0.
