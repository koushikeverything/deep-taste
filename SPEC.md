# deep-taste: SPEC (loop 4: websites, structure and still frames)

The loop 3 spec is archived at `docs/specs/2026-12-18-loop3-SPEC.md`. Loops 1–2 are archived there too. Their requirements stay in
force as shipped behaviour (R-14 keeps them true).

## Sources

- **The website extraction list** agreed in chat on 2026-12-19: every ✚ new and ◐ partial item, with loop 4 taking structure and still
  frames, and loop 5 taking motion.
- **Probes made today:** `docs/leverage/2026-12-19-manifest.md`.
- **The loop 3 benchmark method:** blind rebuilds, a blind three-way judge, the key kept outside the bench (bench `A10-v130b.md`).

## Settled decisions (2026-12-19)

- **Scope:** all kinds of website (SaaS marketing, shops, editorial and blogs, agencies and portfolios), through one shared vocabulary
  of section types and page types, with no genre-specific code.
- **"Same feel" means:** a new page built from the canvas feels like it belongs on the site. Five systems decide that: composition, display
  type, surface and imagery treatment, motion, and responsive behaviour. Motion is loop 5.
- **Drawn heroes** (WebGL, canvas, Lottie, Rive): detected and described in loop 4; their feel comes back in loop 5 through generic stand-ins.
- **Output:** the canvas stays the single source of truth. Section pieces are canvas pieces.
- **Benchmark sites:** Linear (SaaS), Allbirds (shop), The Verge (editorial), basement.studio (agency). The user chose them on
  2026-12-19; probes found no bot wall on any of them.
- **Close:** the loop stops at an open PR, and the user merges.

## Target class

**agent-skill**, unchanged: `SKILL.md` plus Node scripts the agent runs, portable tier. Nothing here needs hooks, agents or tools
exposed to the model.

## Purpose and users

A canvas of a site's measured style, for a coding agent to build *new* pages that feel like the site.
- **Primary user:** the repo owner.
- **Secondary users:** people who install it from github.com/koushikeverything/deep-taste.

## Trigger moments

All earlier moments are kept. New this loop, in the user's words:
- "get the taste of this website", "extract this site's style", "make my landing page feel like linear.app"
- "what are this site's sections", "how does it change on mobile", "get the breakpoints"
- "the hero type is wrong at other widths", "capture its fluid type"

Not this skill:
- copying a site's pages into a project (`clone-it`);
- Figma files and variables (Figma connector);
- motion capture (loop 5, planned).

## Requirements

### R-01 A website run
- **What it is:** a run for a public site that finds its page types and walks a bounded sample.
- **Finding page types:** `E sitemap` patterns, or the nav and footer links when there is no sitemap. One to two pages per page type
  (home, feature or product, pricing, about, blog index and article, docs, changelog, careers, legal, 404, product listing and product detail).
  The total is capped.
- **The browser:** a throwaway profile; no saved sign-in is created for a public site.
- **The rules:** read-only, as in every run. Consent banners are measured and then declined. Forms are never submitted.
- **Bot challenges:** the run stops on one (F-01).

### R-02 Width sweep and the breakpoint table
- **Widths:** each sampled page at 375, 768, 1024, 1280, 1440 and 1920.
- **At each width:** content widths and side padding, column counts per section, where the nav collapses, elements hidden or shown,
  picture swaps (`<picture>` and `srcset`), section reordering, and type sizes.
- **Breakpoints:** from the authored `@media` and `@container` rules (R-05's DevTools route) and from what visibly changes. The output is a table
  of what changes at each breakpoint.

### R-03 Sections
- **Splitting:** each page is split into sections.
- **Section types:** each section is classified into one shared vocabulary: hero, logo-wall, feature-grid, bento, showcase, testimonials,
  stats, pricing, faq, cta-band, product-grid, product-detail, article-body, blog-list, newsletter, footer, other.
- **Per section:**
  - box and vertical padding;
  - theme (light or dark band) and background;
  - full-bleed or contained, and the content width;
  - grid columns, gap and spans (bento);
  - dividers (lines, SVG edges).
- **Page templates:** the section order per page type is that page type's template.

### R-04 Hero composition
- Headline size and measure.
- The subheading.
- The call-to-action pair (primary and secondary).
- Media placement.
- The share of the first screen it fills.

### R-05 Display and long-form type
- **Fluid type:**
  - the authored expression (`clamp()`, `vw`, `max(min())`), read through DevTools `CSS.getMatchedStylesForNode`, which works whatever the
    stylesheet's origin;
  - plus a fit of the measured size across R-02's widths, written as a `clamp()` token.
- **Display details:**
  - letter spacing at each size;
  - `text-wrap`;
  - maximum measure in characters;
  - eyebrow labels;
  - mixed families inside one headline.
- **Fonts:** variable axes and `font-feature-settings` in use, and the face that actually rendered.
- **Text effects:** clipped or gradient text, outlined text, highlighted words.
- **Long-form text** on article and docs pages: headings, lists, code, quotes, figures and captions.

### R-06 Surfaces and effects
- Section themes inside one page, separate from `prefers-color-scheme`.
- Background art: radial and mesh gradients, grain, grid and dot patterns, blend modes.
- Glass (`backdrop-filter`), gradient borders, glow.
- Selection colour, scrollbar style, cursor style.

### R-07 Imagery and media (style, never the assets)
- **Kind:** photo, illustration, product screenshot in a frame, 3D render, or abstract, classified from the element and a crop the agent looks at.
- **Treatment:** ratio, `object-fit`, radius, border and shadow, mask and `clip-path`, filters, device or browser frames.
- **Video style:** poster, controls, whether it plays inline or in an overlay.
- **Drawn heroes** (canvas, WebGL, Lottie, Rive): detected, sized, and described in words, plus palette. Never captured as an asset.
- **Logo walls at rest:** count, size and monochrome treatment. Each logo is a placeholder.
- **Spot illustration style.**

### R-08 Header and footer at rest
- The announcement bar.
- The header at rest and with its mega menu open. Opening a menu changes only the view, so it goes through the guard.
- The mobile menu open at 375.
- The footer: column structure and legal row.

### R-09 Website components at rest
- Pricing: plan cards, the highlighted plan, and the toggle in both positions.
- FAQ with one item open, tabs, carousels (the first frame), testimonial sliders.
- Forms: measured, never submitted.
- The cookie banner's style, measured before it is declined.
- Language switcher, code snippets with tabs, changelog entries, blog and product cards.

### R-10 Voice, described
Copy style as measured patterns:
- sentence length;
- sentence or title case;
- how calls to action are worded;
- eyebrow use;
- use of numbers and proof.

The canvas describes the voice and never carries the site's words.

### R-11 Quality signals
- Focus styles and contrast of the main text pairs.
- Light performance signals: number of font files, image formats, and the share of the page that is drawn.

### R-12 The website canvas
- **Section pieces:** one per section type found, drawn with invented content.
- **Page-type templates:** the section order with sizes, one `Layout · <page type>` piece each, as the layouts were in 1.3.0.
- **The breakpoint table piece.**
- **Fluid type tokens** in `tokens.json` and `tailwind.theme.css`.
- **`coverage.md`:** each page type and section type gets a piece or a line.
- **`M check`:** holds website canvases to the site digest:
  - section widths;
  - fluid sizes at each width (±1px);
  - section themes;
  - every section type found has a piece or a line.

### R-13 The benchmark
- **Sites:** Linear, Allbirds, The Verge, basement.studio.
- **Briefs per site:**
  - a rebuild of an existing page;
  - a new page in the site's style that the site does not have.
- **Each side:** rebuilt blind from its own output plus the brief, and captured by `M site` at 1440 and 375, in both themes where the site has them.
- **Sides:**
  - deep-taste;
  - ibelick extract + refine (one auto pass);
  - clone-it in Mode B.
- **Judging:** a blind three-way judge per site and brief. The key is held outside the bench.

### R-14 Compatibility
The product walk, the guard, regions and layouts, and every test from 1.3.0 behave as shipped. A website run is a new mode, not a change
to the product path.

### R-15 Loop 5, planned (recorded, not built now)
Motion:
- on load;
- reveal on scroll;
- tied to scroll position (pinned sections, parallax, horizontal scroll);
- always running (marquees);
- interaction;
- text and SVG;
- JS-driven animation, with library detection;
- motion tokens;
- smooth scroll;
- the header on scroll;
- cursor followers;
- marquee logo walls;
- component transitions;
- drawn-hero feel through generic stand-ins;
- what the source does under reduced motion;
- recordings and filmstrips;
- `motion.js`.

Its benchmark adds a motion dimension judged from filmstrips.

## Acceptance

- **A-01 (R-01):**
  - On each of the four sites, a run finds at least four page types and walks a bounded sample.
  - It leaves no saved profile behind.
  - A fixture with a challenge page stops with F-01's message, and nothing is snapped.
- **A-02 (R-02):**
  - The breakpoint table for Linear names every width where the column count or the nav changes, checked against hand-read captures at the six widths.
  - The six widths are captured for every sampled page.
- **A-03 (R-03):**
  - On the four home pages, the section split matches a hand-labelled list for at least 80% of sections.
  - The section type matches for at least 70%.
- **A-04 (R-05):**
  - The fluid fit reproduces the measured headline size within ±1px at all six widths on each site.
  - A cross-origin fixture (a stylesheet served from another origin) yields the authored `clamp()`.
- **A-05 (R-06–R-09):** each item has a fixture test, or a measured value in at least one benchmark site's digest that a reader can check against the page.
- **A-06 (R-01, R-09):**
  - No form is submitted and no consent is accepted. Guard tests drive a newsletter form, a cookie banner and a pricing toggle.
  - The pricing toggle is the only control that should pass, because it only changes the view.
- **A-07 (R-12):** check reports a missing section piece, a fluid size off by more than 1px at some width, and a swapped section theme.
- **A-08 (R-14):** the full 1.3.0 suite passes, and `tsc` is clean.
- **A-09 (R-13), after ship:**
  - deep-taste's judged overall beats both contenders on the new-page brief, and every dimension is at least 8.0 against the source.
  - On the rebuild brief, it is within 0.5 of clone-it.
  - Every loss is written up with its cause.

## Failure and edge behaviour

- **F-01:** a bot challenge or "access denied" page. The run stops and names the site and the page. It never retries with changed flags, user
  agents or delays meant to evade.
- **F-02:** no sitemap and no `robots.txt` sitemap. Page types come from the nav and footer links, labelled as found that way.
- **F-03:** stylesheets the page can't read. Use the DevTools route. If that fails too, use the measured fit alone, marked as fitted.
- **F-04:** very long or endless pages (editorial). Height is capped, as `settle` already caps it, and the section cap is noted in `coverage.md`.
- **F-05:** a drawn hero, video or carousel. Capture the first steady frame; the hero is described, never saved as an asset.
- **F-06:** a sign-in wall on a page. It is skipped and listed; product sign-in is the product path.
- **F-07:** a section that fits no type. It becomes `other`, with a one-line description.

## Exclusions (this loop)

- Motion of any kind beyond today's transitions and keyframes (loop 5).
- Copying the site's words, pictures, logos, code or non-open fonts.
- Evading bot detection.
- Submitting forms, accepting consent, signing in to a website.
- Pages behind sign-in (the product path covers apps).

## Leverage verdict

**hybrid.** See [docs/leverage/2026-12-19-manifest.md](docs/leverage/2026-12-19-manifest.md).
- **Leverage:** the existing walk and guard, `E sitemap`, `M site` and `M shot`, `viewport()`, the DevTools CSS domain, regions and layouts,
  and the tokens and check pipeline.
- **Build:** the website logic, R-01–R-12.
- **Contenders:**
  - clone-it covers the analysis ground as instructions, but outputs a page copy, not a canvas;
  - ibelick captures one page at one width.
  
  Both are benchmarked in R-13.
- **What would flip it:** clone-it matches deep-taste on the new-page brief. Then the website mode would shrink to the canvas, and rebuilds
  would point to clone-it.

## Permissions, network, secrets

The loop 3 table stands. New this loop:

| Need | Why (R-ID) | Scope |
| --- | --- | --- |
| DevTools `CSS` and `DOM` domains, read only, through `lib/fluid.mjs:CSS_ALLOW` (`CSS.enable`, `CSS.getMatchedStylesForNode`, `CSS.getMediaQueries`, `DOM.enable`, `DOM.getDocument`, `DOM.querySelector`, `DOM.querySelectorAll`, `DOM.describeNode`); the width sweep also uses `Emulation` and `Page.reload`/`captureScreenshot` on the run's own tab, as `snap --phone` does | R-02, R-05 | The page being measured, no writes |
| Throwaway browser profile for website runs | R-01 | A temp folder, removed at close |
| Viewport changes to six widths | R-02 | `Emulation` on the run's own tab |
| `M fonts` opens a blank page in the headless Chrome the skill already uses (1.4.4) | R-09 | Only the font file just fetched, as a `data:` URL; it returns numbers |

No new network hosts: the site itself, and its own `robots.txt` and sitemap through the existing `E sitemap`. No secrets.

## Publish channel

The user's GitHub repo, through a curated `release-1.4.0` branch from `origin/main` with only the release paths. The loop stops at an open
PR; merging is the user's act.
