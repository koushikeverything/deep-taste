---
category: bench
tags: [benchmark, blueprint, digest, builder, robots, blind-judge]
date: 2026-12-22
---

# A measured value that an agent must retype is a value that gets lost: generate the file

## Problem

On the first website benchmark (A-09), deep-taste 1.4.0 came last (7.00, clone-it 8.62) although it had measured the right numbers.
`sweep.json` held every gap between sections; the digest never printed them, and the canvas is written by an agent who reads the
digest. basement's builder guessed 96px where the file said 128.

## Root cause

Two hand-offs, sweep → digest → canvas, each of which could drop a value in silence, and no check compared the end with the start.

## Working solution (1.4.1)

- `measure.mjs blueprint` writes `blueprint.md` straight from the sweep. Nobody retypes it.
- The canvas marks its elements with `data-el`, and `check --run` compares them with the same items.
- `check` also fails when `blueprint.md` is not exactly what the run measured.

## Evidence

Same three sites, second run: 7.00 → 8.75, spacing 6.88 → 8.83. The rivals' unchanged pages moved by about half a point between judges,
so that is the noise. Report: `~/Documents/deep-taste-bench/A09b-web.md`. On the one new site, clone-it stayed ahead.

## What catches it now

`test/blueprint.test.mjs` (the blueprint matches the fixture's boxes; an edited blueprint fails `check`) and `test/check-site.test.mjs`.

## Where to apply it

Any new probe: decide which generated file carries its value to the builder, and which check compares the two. If the answer is "the agent
will copy it", it is not done. Next in line: hairlines, optical-size fonts and band grounds, which agents still fix by hand.

## Bench rules learned in the same loop

They are in `web-a09b/PROTOCOL.md`; copy that file for the next bench.

- Read a site's robots.txt before choosing it. The Verge was read before anyone looked. Enforced in the tool since 1.4.1 (`lib/robots.mjs`).
- Never name the test page in a file that contenders read. The first protocol did, and two artifacts were shaped by it.
- Include a site the fixes were not made against. Without Quanta the second run would have looked like a clear win.
- Judges differ by about half a point on identical pictures. Don't call a smaller gap a win.
- Give each agent its own scratch folder. Three contenders shared one and saw each other's shots.
