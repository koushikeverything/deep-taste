# deep-taste: SPEC (loop 5: motion on websites)

Earlier specs are archived in `docs/specs/`. Their requirements stay in force as shipped behaviour (R-16 keeps them true).

## Sources

- The loop 5 list in the loop 4 spec (`docs/specs/2026-12-24-loop4-SPEC.md`, R-15), agreed with the user on 2026-12-19.
- Probes made today: `docs/leverage/2026-12-24-manifest.md`.

## Settled decisions

- **Measured, not copied:** the tool records what moves, when and how. It never saves the site's scripts, keyframe names or files.
- **Websites only.** A signed-in product is not recorded.
- **The recorder is out of the page's reach:** it runs in a world of its own (lesson of 1.4.5).
- **Frames stay local,** in the run folder, like every other capture.
- **One release, 1.5.0.** The loop stops at an open PR; the user merges.

## Target class

**agent-skill**, unchanged. Nothing here needs hooks, agents or tools exposed to the model.

## Purpose and users

A canvas that also says how a site moves, so that new pages built from it move like they belong there. Users as before.

## Trigger moments

All earlier moments are kept. New, in the user's words:
- "how does this site animate", "get its motion", "what easing do they use"
- "make it move like linear.app", "the scroll reveals", "the marquee", "the hero animation"

Not this skill: copying a site's animation code or files (`clone-it`); making a video or an animation from nothing.

## Requirements

### R-01 The motion pass
- An extra visit to a page already snapped, at 1440, on a website run, with the recorder in place before the page's own scripts run.
- It watches the load, then scrolls down with real wheel steps, waits at rest, and scrolls back up a little.
- Read-only, under the same guard, robots and challenge rules as a snap. Bounded in time (about 40 s a page) and in what it keeps.

### R-02 Load
The order in which things appear: what moves, from what to what, duration, delay, easing, and the step between items that follow each other.

### R-03 Reveals on scroll
Per section: which parts appear, how, how far into the screen they start, the step between them, and whether they play once or every time.

### R-04 Tied to scroll
Properties that follow the scroll position rather than time: parallax (its rate), pinned sections (for how long), sideways scrolling, progress effects. Both CSS timelines and script-driven ones.

### R-05 Always running
Loops: marquees (direction, pixels a second, whether hover stops them), pulses, spins, slides that change by themselves (their interval).

### R-06 Interaction and components
Hover and focus on the main button, link, card and nav item: what changes and its timing. Opening and closing of what the guard already lets the run open (menus, FAQ items, tabs).

### R-07 Text and drawing
Headlines that arrive by line, word or letter; numbers that count up; SVG lines that draw themselves.

### R-08 Script-driven motion
Start, end and duration from the recorded values, and the easing fitted as a `cubic-bezier` or named a spring, marked as fitted. Library names only as a hint.

### R-09 The page as a whole
Smooth scrolling (and how long it trails), the header's behaviour on scroll (hides, shrinks, gains a ground), a cursor follower, and what the site does under reduced motion.

### R-10 Filmstrips
For the load, the reveals and the strongest moments: a strip of frames with their times, for the builder and the judge.

### R-11 Drawn heroes
How a canvas, WebGL, Lottie or Rive scene moves: how much of it changes, how fast, whether it loops, and whether it answers to scroll or pointer. In words, for a generic stand-in.

### R-12 Motion tokens
The few durations, easings, steps and distances that recur, named by role, in `:root`, `tokens.json` and the Tailwind theme.

### R-13 On the canvas
- Pieces for each kind of motion found, playing in a calm loop.
- `motion.js`: a small file written by this skill, shipped beside the canvas, that plays reveals, steps, marquees, parallax and header behaviour from those tokens, and stands still under reduced motion.
- The blueprint names each section's motion.

### R-14 Check
Holds a canvas to the measured motion: durations, easings, steps, distances and marquee speed; a kind of motion found with no piece and no line; motion the site does not have; missing reduced-motion rule.

### R-15 The benchmark
The loop 4 method, on sites not used before, with a motion dimension judged from filmstrips. Run after the merge, with 1.4.5's changes in the same score.

### R-16 Compatibility
Every earlier command, output and test behaves as shipped. A run without the motion pass gives the canvas it gave in 1.4.5.

## Acceptance

- **A-01 (R-01):** the page's own scripts see nothing of the recorder on a fixture that looks for it; a signed-in run and a barred page are refused; no form, consent or link is used; the pass ends in 60 s on a page that never rests.
- **A-02 (R-02, R-03, R-08), fixtures with known values:** durations and delays within 10% or 34 ms, steps within 20 ms, distances within 2 px, and the fitted easing within 0.05 of the true curve at every tenth, for CSS, `element.animate` and script-driven motion.
- **A-03 (R-04):** parallax rate within 0.03, pinned length within 5%; a reveal is never called scroll-tied, nor the reverse.
- **A-04 (R-05):** marquee speed within 5%.
- **A-05 (R-06, R-07, R-09, R-11):** each item has a fixture test.
- **A-06 (R-12–R-14):** the canvas built from a fixture passes check; a wrong duration, a wrong marquee speed, a missing piece and a missing reduced-motion rule each fail it.
- **A-07 (R-01–R-05), live:** on four robots-allowed sites the pass runs to its end, and what it reports agrees with the filmstrip when read by eye.
- **A-08 (R-16):** the full 1.4.5 suite passes and `tsc` is clean.
- **A-09 (R-15), after the merge:** motion at least 8.0, and overall ahead of both contenders on the new-page brief. Every loss is written up with its cause.

## Failure and edge behaviour

- **F-01:** bot challenge: the run stops, as today.
- **F-02:** nothing moves: say so in one line; the canvas adds no motion.
- **F-03:** thousands of moving parts: keep groups, not parts; say what was cut.
- **F-04:** a page that hijacks the wheel or never rests: stop at the time limit, keep what was seen, say so.
- **F-05:** motion only pixels show (canvas, video): R-11, never a measured value.
- **F-06:** a hidden browser that draws slowly: fewer than 30 frames a second marks fitted values as rough.

## Exclusions

- The site's animation code, Lottie or Rive files, videos and recordings of them in the canvas.
- Motion in signed-in products; page-to-page transitions; sound.
- Motion at phone width, beyond noting what a phone load no longer plays.
- Evading bot detection; submitting forms; accepting consent.

## Leverage verdict

**hybrid.** See [docs/leverage/2026-12-24-manifest.md](docs/leverage/2026-12-24-manifest.md): no connector or skill records motion; clone-it covers part of the ground as instructions for reading a site's code.

## Permissions, network, secrets

The loop 4 table stands (its DevTools row is repeated here: a test compares it with the code). New:

| Need | Why (R-ID) | Scope |
| --- | --- | --- |
| DevTools `CSS` and `DOM` domains, read only, through `lib/fluid.mjs:CSS_ALLOW` (`CSS.enable`, `CSS.getMatchedStylesForNode`, `CSS.getMediaQueries`, `DOM.enable`, `DOM.getDocument`, `DOM.querySelector`, `DOM.querySelectorAll`, `DOM.describeNode`); the width sweep also uses `Emulation` and `Page.reload`/`captureScreenshot` on the run's own tab, as `snap --phone` does | R-02, R-05 | The page being measured, no writes |
| `Page.addScriptToEvaluateOnNewDocument` in an isolated world, removed after the pass | R-01 | The run's own tab |
| Four loads of the page snapped: recorded, under reduced motion, for the strips, and to leave it as it was | R-01, R-09, R-10 | Same address, same guard |
| `Input.dispatchMouseEvent`: wheel, and moves without a press | R-01, R-06, R-09 | The run's own tab |
| `Emulation.setEmulatedMedia` | R-09 | The run's own tab |

No new network hosts. No secrets.

## Publish channel

The user's GitHub repo, through a curated `release-1.5.0` branch. The loop stops at an open PR.
