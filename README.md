# deep-taste

An [Agent Skill](https://agentskills.io/specification) that captures a product's look and feel as a
canvas of working code: colors, fonts, type scale, the signature moment, every key element and its
states, light and dark themes, plus design-token files (DTCG `tokens.json` and a Tailwind v4 theme).
An agent then builds from that canvas instead of guessing.

It works on a public site, on a logged-in app (it opens a real Chrome and lets you sign in), or on a
single page, image, video or screenshot.

Forked from [ibelick/skills `extract-taste`](https://github.com/ibelick/skills/tree/main/skills/extract-taste) (MIT).

## Install

You need Node 18 or newer (22 or newer for whole-product walks with `explore.mjs`) and a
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

It's meant to stay out of the way for copying a site's pages and content (use a cloning skill), Figma
files, and converting your own CSS variables into tokens.

The result is a folder under `taste/` with an `index.html` canvas. Open it in a browser to see every
piece; `tokens.json` and `tailwind.theme.css` sit beside it.

## What the scripts do

The agent runs these. You can too.

| Command | What it does |
|---|---|
| `node measure.mjs site <url> <dir> [--themes light,dark] [--states 4]` | Desktop and phone screenshots and a digest of what renders: fonts, type styles, colours, borders, radii, shadows, spacing, transitions, root variables. Also the first screen's actions at rest, hovered, keyboard-focused and pressed; one safe form field; disabled controls. Then a dark pass: if the page changes under `prefers-color-scheme: dark`, the dark digest, screenshots, and what changes. |
| `node measure.mjs image <file> <dir>` | Palette with shares, plus a pixel grid to read sizes off. |
| `node measure.mjs crop`, `pick`, `grid` | A region enlarged, exact colours at points, a labelled grid. |
| `node measure.mjs check <index.html>` | The quality gate for a canvas: problems to fix, then every piece shot alone. |
| `node measure.mjs tokens <index.html>` | `tokens.json` (DTCG 2025.10), `tailwind.theme.css` (Tailwind v4), and `tokens.dark.json` plus `taste.resolver.json` when the canvas has dark values. |
| `node explore.mjs …` | Whole-product walks in a visible Chrome: sign in, map the app from its docs and sitemap, use it screen by screen. |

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
- **Consent banners.** `site` tries to decline a consent banner, and accepts only when there is no
  decline. Known limit: it matches buttons by their text (OK, Allow, Agree…), so a page with such a
  button outside any banner can have it clicked. A fix is planned for the next release.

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
