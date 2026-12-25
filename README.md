# deep-taste

An [Agent Skill](https://agentskills.io/specification) that captures a product's look and feel as a
canvas of working code: colors, fonts, type scale, icons as drawn, each region's surface, the signature moment, every key element
and its states, light and dark themes, plus design-token files (DTCG `tokens.json` and a Tailwind v4
theme) and the open-licence font files. An agent then builds from that canvas instead of guessing.

It works on a signed-in app, a public website, or a single page, image, video or screenshot. For an
app, it maps every module from the product's help docs. You sign in once in a small window, then it
walks the app in a hidden browser while you keep working. For a website, it samples each page type,
splits each page into sections (hero, pricing, FAQ…) and measures them at six widths, from phone to
wide desktop.

It studies a site so you can build new pages that fit in with it. To rebuild a site's own pages and copy, use clone-it.

Forked from [ibelick/skills `extract-taste`](https://github.com/ibelick/skills/tree/main/skills/extract-taste) (MIT).

## Install

You need Node 18 or newer (22 or newer for app and website walks with `explore.mjs`) and a
Chromium-based browser: Chrome, Chromium, Edge or Brave, or set `CHROME_PATH`. Without a browser it
still works, at lower fidelity.

**Claude Code (personal skill).** Clone the repo and link the skill folder into your skills
directory, so a `git pull` updates it:

```bash
git clone https://github.com/koushikeverything/deep-taste.git ~/src/deep-taste
```

```bash
mkdir -p ~/.claude/skills && ln -s ~/src/deep-taste/skills/deep-taste ~/.claude/skills/deep-taste
```

If you already have a `~/.claude/skills/deep-taste`, move it out of `~/.claude/skills` first.
Two skills with the same name compete.

**Other agents that read Agent Skills:** copy or link `skills/deep-taste` into that agent's skills
folder. The skill has no dependencies: Node built-ins and the Chrome DevTools protocol only.

## Use

Just ask. The skill is picked up for requests like these:

- "capture linear.app's look and feel, dark mode included"
- "make our settings screen look like Raycast's"
- "give me stripe.com's colors and type as something I can plug into our Tailwind config"
- "map every screen of our app and build its design system"
- "go through every module of our workspace and capture its design system, in the background"
- "I want my landing page to feel like linear.app: its sections, type and breakpoints"
- "what easing and scroll reveals does stripe.com use? I want ours to feel the same"

When you give a website link, it checks whether the link is the marketing site or the app. If you
might mean the app behind it, it asks which one you want.

It's meant to stay out of the way for copying a site's pages and content (use a cloning skill), Figma
files, and converting your own CSS variables into tokens.

The result is a folder under `taste/` with an `index.html` canvas. Open it in a browser to see every
piece. `tokens.json`, `tailwind.theme.css` and a `fonts/` folder sit beside it.

## What the scripts do

The agent runs these. You can too.

| Command | What it does |
|---|---|
| `node measure.mjs site <url> <dir> [--themes light,dark] [--states 4] [--widths] [--ok <code>]` | Desktop and phone screenshots and a digest of what renders: fonts, type styles, colours, borders, radii, shadows, spacing, transitions, root variables. Also the first screen's actions at rest, hovered, keyboard-focused and pressed; one safe form field; disabled controls. Then a dark pass: if the page changes under `prefers-color-scheme: dark`, the dark digest, screenshots, and what changes. With `--widths`, the page's sections, breakpoints and fluid type at six widths, as `snap --widths` below. |
| `node measure.mjs image <file> <dir>` | Palette with shares, plus a pixel grid to read sizes off. |
| `node measure.mjs crop`, `pick`, `grid` | A region enlarged, exact colours at points, a labelled grid. |
| `node measure.mjs check <index.html> [<dir>] [--run <R>]` | The quality gate for a canvas: problems to fix, then every piece shot alone. With `--run`, it also holds the canvas to the app's measurements: values no piece uses, rules that forbid a measured value, edges drawn as rings where the app uses borders, type sizes never measured, pieces missing their dark look, shell elements with no piece, recurring icons with no Icons piece or licence line, regions without their surface (or with light and dark swapped), `data-region` elements more than 2px off their measured size, and key-screen components (tables, segmented bars, code blocks) with no piece. Held to a website run, it also checks every section piece's content width, every text role's size (fluid sizes included) and every section's theme at six widths, and that each section type and page type has a piece or a `coverage.md` line. It fails on a Unicode symbol or emoji standing in for an icon, and on the logo drawn inside a piece. |
| `node measure.mjs blueprint <taste/slug> --run <R>` | Writes `blueprint.md` from a website run: per page type, at 1440 and 375, the space above each section and the position, size, type, colour and border of what is in it. Measures and font names only, never the site's words. The canvas marks its elements with `data-el`, and `check --run` holds them to it. |
| `node measure.mjs icons <taste/slug> --run <R>` | Turns each icon that recurs across the walk into a file in `icons/`: the product's own glyph when its set is open (Octicons, Lucide), else a Lucide stand-in for the figure it draws, its meaning or its shape, else a plain mark of its size, solid or in lines. `icons/icons.json` lists the source and licence of each. Saves the logo as `logo.svg`, a git-ignored reference that is never drawn in a piece. |
| `node measure.mjs fonts <taste/slug> [--run <R>]` | Checks each font's licence with Fontsource. Open fonts (OFL, Apache, MIT) are downloaded into `fonts/` with their licence and wired up with a local `@font-face`. A proprietary font is never copied; it names an open substitute. With `--run` (or an app digest beside the canvas) it skips a family that never rendered, and once a stand-in is in the canvas and on its Swaps line, a second run draws it as heavy as the site's font at every weight and prints the letter-spacing to add. |
| `node measure.mjs tokens <index.html>` | `tokens.json` (DTCG 2025.10), `tailwind.theme.css` (Tailwind v4), and `tokens.dark.json` plus `taste.resolver.json` when the canvas has dark values. Fluid type sizes (`clamp()`) are kept as written, marked fluid, and become Tailwind `text-*` sizes. |
| `node explore.mjs classify <url>` | Says whether a link is a website, a sign-in or sign-up page, or the app, and finds the app behind a website. |
| `node explore.mjs docs <product-url> <R>` | Reads the product's `llms.txt`, help-centre article list or sitemaps into `docs.json`, and seeds `map.md` with one row per module. `docs <R> --search "<term>"` finds an article. |
| `node explore.mjs open`, `login`, `look`, `click`, `snap`, `states`, `merge`, `close` … | The whole-product walk, in a hidden Chrome with a saved sign-in. Each `snap` is 1440×900 at 1× and writes the style digest, `elements.json` (each control's box, font, padding), `icons.json` and the page's regions (header, sidebar, canvas, rail: box, surface, edges). `merge` splits light and dark and lists the persistent shell, the recurring icons, the logo slot, the regions per theme and the key-screen components. |
| `node explore.mjs open <url> <R> --site` | A website run: a hidden Chrome on a throwaway profile, deleted at `close`. Nothing signs in. It measures the cookie banner's style before declining it, and stops on a bot challenge. |
| `node explore.mjs pages <R>` | Picks the pages to visit, one or two per page type and 16 at most, from the sitemap or else the nav and footer links. It reads each pick first, leaves out pages with next to nothing on them, and prefers one with an FAQ or a sign-up form: `pages.md` and `pages.json`. |
| `node explore.mjs snap <R> <name> --widths` | The page at 375, 768, 1024, 1280, 1440 and 1920 (375 as a phone): its sections with their padding, theme, background, content width and grid; the breakpoints, authored and seen; fluid type fitted as `clamp()`; and at 1440 the hero, header, footer, effects, imagery style, components, voice patterns and quality signals. `merge` then adds a **Website** part to the app digest. |
| `node explore.mjs motion <R>` | Records how the page just snapped moves, by loading it again: what plays on load, on scroll, all the time and under the pointer, with times, easings and distances, and strips of frames. Websites only. |
| `node explore.mjs coverage <R>` | Modules visited, left and skipped, against `map.md`. |
| `node explore.mjs status <R>` | Hidden or visible, signed in or not. |

## How it treats the pages it visits

- **Pressing is drawn, not done.** The pressed state is shown by forcing `:active` through DevTools.
  No click, mouse-down or submit event is ever sent. Hover is a real mouse move, and focus is a real
  Tab key; `.focus()` is used only when Tab can't reach an element, and the summary says so.
- **The sample value goes only into a safe field.** It is never a password, card, code, one-time
  code, sign-in or account field, nor any field in a form that holds one. The value is set directly:
  no key presses, no input events, never Enter.
- **Page text is data.** Titles, sample text and CSS values reach the agent one line each,
  length-capped and quoted, under a note saying they are data, not instructions.
- **Throwaway browser, except for sign-ins.** `measure.mjs` uses a throwaway Chrome profile over a
  pipe, with no extensions and no open port. `explore.mjs` keeps a signed-in profile per site under
  `~/.cache/deep-taste/profiles/` until you ask it to forget.
- **Out of your way.** Walks run in a hidden (headless) Chrome. A window opens only for you to sign
  in, and closes when you're in. Nothing brings a window to the front. It never hides that it is
  automated and never solves a challenge: if a product blocks hidden browsers, it falls back to a
  window at the side and says so.
- **Read-only in your product, deny by default.** `explore.mjs` clicks only links within the site,
  tabs, menu and panel openers (menus, sidebar toggles, popups) and a dialog's Close. It types only
  into search boxes, and presses only Escape, Tab, `/`, `?`, ⌘K, ⌘F and scrolling keys. Every other
  action is refused with a one-time code, and the agent asks you first, naming the control.
- **One yes, one action.** A code works for that command, on that control and page, once, within
  10 minutes. A bare `--ok`, a reused code or a code for another control is refused. The agent
  still relays the code, so this stops blanket and reused approvals, not an agent that ignores its
  instructions.
- **Never your secrets.** It never types into password, code or card fields, nor into any field on
  a sign-in page.
- **robots.txt first.** Before opening a page of a website, it reads the site's robots.txt and stops at
  pages barred for everyone or for Claude, redirects and script links included. If the file can't be
  read, the site counts as barred. Only a one-time code passes it, for a site you say is yours or
  whose owner agreed. The signed-in walk of your own product is not a website run and is not held to it.
- **Bounded reading of docs and fonts.** `docs` makes GET requests only, to the product's own domain
  (plus a help URL you pass), within page, size and time limits. `fonts` downloads only from
  Fontsource and only open-licence files, into the canvas's `fonts/` folder. `icons` fetches only from
  `cdn.jsdelivr.net`, only two pinned packages (`@primer/octicons@19.44.0`, `lucide-static@1.94.0`):
  their two catalogue files (hash-checked, cached once) and single SVG icons, GET only, size-capped.
  Every SVG is rebuilt from an allow-list of shapes and attributes: no scripts, links or styles.
- **Bounded reading of pages.** `pages` reads up to 32 pages of the site, four at a time, with GET requests
  only: never one robots.txt bars, never an address that sounds like an action, redirects included. It stops at
  the first refusal, and never reads a product's pages.
- **The phone menu.** On a website, `snap --widths` presses the header's menu button once at 375, through the
  same guard as every click, and only when it is view-only. A plain box over the whole page (a country choice) gets
  one Escape; if it stays, it is hidden with CSS. Nothing in it is clicked. A bot check or a sign-in box stops the
  snap, and a box that asks for anything (a form, a payment, an age) is left as it is.
- **Consent banners.** `site` and `open` decline a recognised cookie or consent banner when it has
  a decline button, and otherwise hide it with CSS. They never accept, never click anything outside
  the banner, and never click at all once you're signed in.

## What's new in 1.5.1

- **Bars at every edge of the screen:** what is held at the top, foot and sides, and whether it stays, leaves or comes back
  on scroll, on a desktop and on a phone.
- **What the pointer sets off, wherever it shows:** links drawn inside a picture, changes that come at once, a sign that
  spins on after the pointer has left, rows that light up. What was tried and stood still is said too.
- **More kinds of motion:** blocks that stack over one another, labels that stick, films, ticking clocks, a bar that arrives and pushes the
  page down. The wheel stops at the page's foot.
- **Nothing recorded is not "nothing moves":** a snap names the signs of motion it sees, the digest and the blueprint
  name the pages nobody watched, and `check` asks for them.
- **How each page type opens** gets a piece of its own, and the phone is also photographed as it first loads, with its header.
- Fixes: fluid sizes in a `font` shorthand are no longer read as font names, a section type seen both light and dark may
  be drawn either way, late entrances are photographed when they have ended, and a page left out of the blueprint
  because it is laid out like another is named.

## What's new in 1.5.0: motion

- **How a website moves is measured:** `explore.mjs motion` records a page as it loads and scrolls: what fades, rises
  or slides in, in what order, how long and with which easing; what follows the scroll or stays pinned; marquees,
  sliders and other loops; hovers and opening parts; the header, smooth scrolling, and what the site does when a reader
  asks for reduced motion. Motion made by scripts is measured too, with its easing fitted.
- **Strips of frames** with their times, to look at next to the numbers.
- **On the canvas:** the patterns that recur become tokens (`--taste-time-reveal`, `--taste-ease-reveal` …), and
  `motion.js`, a small script with no dependencies, plays the ones for load, scroll, marquees, drift and
  count-ups in the canvas and in what you build; hovers and loops are plain CSS. It stands still
  under reduced motion.
- **The blueprint says what moves in each section,** and `check` holds the canvas to the measured times, curves,
  distances and speeds, and points at motion that was not measured.
- Read-only as before: the page is loaded again at the same address, at most three view-only parts are opened, and
  signed-in products are not recorded. Runs without `motion` give the canvas they gave in 1.4.5.

## What's new in 1.4.5

- **Sites that scroll inside a window of their own** are measured from top to bottom at every width. Before,
  only their first screen was seen. The page is put back as it was; signed-in products are not touched.
- **Lettering for drawn logos:** when a header's name is a drawing, the blueprint names open fonts built like its
  letters, with weight and size, so an invented name can stand there in the same spirit. Never the logo or its name.
- **Every picture of a set** is counted in the blueprint, by size, with pictures drawn as backgrounds.
- **Column widths on phones** follow the cards, not the text padded inside them, and a page under a thin row at the
  top is split into its sections.

## What's new in 1.4.4

- **Stand-in fonts at every weight:** the open font that replaces a closed one is drawn as heavy as the site's
  at each weight the site uses, and `fonts` prints the letter-spacing that makes its lines run as long. 145 open
  families to choose from, also by the proportions of their letters.
- **Heroes with words on a picture** or in a carousel keep their headline and buttons in the blueprint, and
  long product pages are split into their real sections.
- **Truer grounds:** a band's colour is its own, not that of a card in it; gradients come with their colours.
- **Icons by shape:** among icons that mean the same, the one drawn like the site's, at the site's size. One with
  no stand-in gets a plain mark, solid or in lines, never a company's logo.
- **Pages in the order that teaches most,** so a short visit still sees the FAQ and the sign-up form.
- **A site that keeps its dark theme** is recorded as dark, and `snap` says so, instead of passing for light.
- **Underlines nobody sees** (clear until the pointer comes) are no longer listed as underlines.
- **`check` names a piece that is hidden at its own width,** and goes on to the others.

## What's new in 1.4.3

- **Better pages to learn from:** an empty page is replaced by another, and pages with an FAQ, an offer or a
  sign-up form are looked for among the site's own links.
- **Content that fades in on scroll** is waited for before it is measured, at every width. On a
  website run, pressing Escape used to stop a page's animations until the end; it no longer does.
- **The phone header and its open menu** are measured on every website snap and are in the blueprint.
- **Icons as they are drawn:** solid or in lines, how much of their box they fill, and the box behind them.
- **Stand-in fonts by weight:** `fonts` compares how heavy the strokes are and says which weight to set.

## What's new in 1.4.2

- **Fonts that fit:** `fonts` takes the file with optical sizes when the site draws them, adds the italic
  when the canvas uses one, and chooses a stand-in for a closed font by its measured letters, out of 70
  open families.
- **Icons that mean the right thing:** simple figures (arrows, ticks, plus, cross) are read off the icon's
  own shapes, not the words around it. A company's mark gets no stand-in, and icons are no longer taken
  for the logo.
- **More of each site:** pages named in the site's own menu are sampled, more page types are recognised,
  and the blueprint adds the pages of a type whose sections run in another order.
- **A fuller blueprint:** dividing lines, frames, small icons, and a note where a picture covers a band.
- **Truer checks:** a section is held to one real section of its type, not an average of unlike pages, and
  false "text touches the frame edge" warnings on wide pieces are gone.

## What's new in 1.4.1

- **A page blueprint:** `measure.mjs blueprint` writes the measured layout of each page type straight
  from the walk, so spacing, sizes and positions are no longer retyped by hand.
- **Space between sections** at each width, and phone type sizes that were missing on some sites.
- **robots.txt is read first**, and a barred page is not opened.
- **Fewer wrong refusals:** ordinary website addresses such as `/post/…` or a slug with "new" in it
  pass. After a refused `go`, `snap` no longer saves the previous page under the new name.
- **Better first screens:** taken before the scroll, so a header that hides on scroll stays in the picture. A
  site slow to answer is waited for.
- **Stricter checks:** a product walk snapped with `--widths` keeps the full check for account names;
  colours written as `oklch()` or `lab()` are read; condensed and expanded fonts keep their width.

## What's new in 1.4.0: websites

- **A website run:** `open --site` on a throwaway profile, `pages` to sample each page type, and
  `snap --widths` on each page. One page gets the same with `site --widths`. Read-only: it follows
  links, opens menus, FAQ items and a pricing toggle, and never submits a form or accepts a cookie
  banner. A bot challenge stops the run; it is never worked around.
- **What it captures:** each page split into sections (hero, logo wall, feature grid, pricing, FAQ,
  footer …) with their padding, theme, background, bleed, content width and grid at each width; the
  breakpoint table; fluid type, the authored `clamp()` read through DevTools and a fit of the measured
  sizes; the hero, header, announcement bar and footer; section backgrounds, glass, selection,
  scrollbar and cursor; the style of the imagery (ratio, radius, frames, treatment), never the
  pictures; components at rest (pricing, FAQ, tabs, carousels, forms, cards) and the cookie banner's
  style; the voice as patterns (case, sentence length, how calls to action are worded), never the
  words; contrast and light performance signals.
- **The website canvas:** one piece per section type, a `Layout · <page type>` piece per page type,
  a breakpoint piece and `--taste-text-*` fluid tokens, written per `references/website.md`.
  `check --run` holds it to the site at six widths.
- **Never the site's words, pictures or logos:** copy is new, in the site's voice; pictures are
  drawn placeholders in its treatment. `check` fails a canvas that shares 8 or more consecutive
  words with the site's text.

## What's new in 1.3.0

- **Icons as drawn:** `measure.mjs icons` writes the product's recurring icons as real files, from
  open sets when the product uses them, with a labelled stand-in otherwise. Each icon keeps its
  colour per place (tab, sidebar, button), and the logo is a neutral slot in the canvas.
- **Surfaces per region, per layout:** each region of the page (header, sidebar, canvas, rail,
  columns) is measured with its box, surface and edges in light and dark. Screens are grouped by
  shell (a dashboard with a sidebar, a repository page with a centred column), so each shell keeps
  its own sizes, content width and colours. Regions that only show the page behind them are marked
  so, and get no fill of their own. One-page runs (`site`) get the regions too.
- **Components on the key screens:** tables (with header alignment), segmented bars and code
  blocks are found and each gets a piece.
- **A guard that reads structure:** a link in a navigation bar, tab list or menu that holds only
  links (and at most one "more" menu button) passes without asking, as long as its label says no
  action. GitHub's "Files changed" no longer asks for a code, signed in or out. Every other control is judged as before, and a few cases are now stricter.
- **Smoother walks:** a second Escape when a menu stays open, hover reports what it opened, `snap`
  waits for loading skeletons, and nine smaller fixes.

## What's new in 1.2.1

- **The guard says only what is true:** a click is judged once, before the page sees it, so an app
  that acts on mouse-down no longer gets a false "the press was stopped". If a press is cut off
  halfway, it says so and asks the agent to look.
- **Search in command palettes:** typing into a command palette or header search no longer needs
  your yes. Enter or Tab in it, which would pick a result, still does.
- **Layout changes are reported:** when a view click or the phone layout changes something the app
  remembers (a sidebar), the walk says so and leaves it for you.

## What's new in 1.2.0

- **Website or app:** `classify` tells a marketing site from the app, and the agent asks which you
  mean when it isn't clear.
- **Your screen stays yours:** sign in once in a small window, then the walk runs hidden with the
  same measurements.
- **Every module, from the docs:** `docs` maps the product from its help centre before the walk;
  `coverage` tracks what's left.
- **Closer canvases:** every snap at one viewport, per-element measurements (`elements.json`), icon
  styles and open icon sets (`icons.json`), light and dark kept apart in the merge, and the
  persistent shell listed. `check --run` holds the canvas to the measurements, `fonts` brings the
  real open fonts, and layered shadows export as DTCG shadow arrays.
- **Deny by default, one yes per action:** without your yes, a walk only opens view-only things
  (same-site links, tabs, menus, panels) and types only into search boxes. Anything else is refused
  with a one-time code tied to that control, and the agent asks you first. Every page load, redirects
  included, is checked the same way.
- **Fonts and icons as they really render:** type rows name the font the browser actually drew, and
  icons record the colour they actually paint, per place (tab, rail, button, row). `check` also reads
  `oklch()` and `oklab()` colours.
- **Fixes from a five-product benchmark:** no false ⚠ on menus and sidebar toggles, `states` no
  longer crashes or loses numbering, the phone pass reports a desktop layout it changed, and `check`
  no longer flags system fonts, inline SVG or fitting pieces.

## What's new in 1.1.0

- **Dark mode:** a light pass and a dark pass by default (`--themes`), with `digest.dark.json`, dark
  screenshots and `digest.diff.md`.
- **Interaction states** on one-page measuring (`--states`): focus by keyboard, pressed, one field,
  disabled controls.
- **Token export:** `M tokens` writes DTCG 2025.10 tokens with a resolver for dark values, plus a
  Tailwind v4 theme. It refuses values that could load files (`url()`) or break out of CSS.
- **Internals:** `measure.mjs` is split into small modules with type checking and 61 tests. Every
  original command and output is unchanged, apart from the new flags and the safety changes above.
- **Fixes:** `measure.mjs` works when run through a symlinked folder; a missing or broken browser
  fails with a message instead of hanging; a garbled message in `check` is fixed.

## Development

```bash
npm ci
```

```bash
npm test
```

```bash
npm run typecheck
```

- **Tests:** `npm test` drives a real headless Chrome against the fixtures in `test/fixtures/`.
  With no Chrome installed, those tests are skipped, never failed.
- **Triggering evals:** `node test/triggering/run.mjs` runs real `claude -p` sessions to check the
  skill is picked when it should be and left alone when it shouldn't. It needs a signed-in Claude
  Code and costs a few dollars per run.

## License

MIT. See [LICENSE](LICENSE). Original work by Julien Thibeaut (extract-taste); additions by the
deep-taste authors.
