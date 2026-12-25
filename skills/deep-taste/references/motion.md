# How a site moves, and how the canvas moves like it

Read this after `E motion` has run on a website run, before drawing any piece that moves.

## Record it

`E motion R` records the page on screen. Snap the page with `--widths` first: its sections name the places.
The page is loaded again at the same address, five times in all: to record, under reduced motion, as a phone, for the
pictures, and to leave it as it was. It takes about a minute and a half. Do it for the home page and for one page of every
kind whose snap says it shows signs of motion: an about page often moves in ways the home page does not.

It writes into the page's snap folder:

- `motion.json`: what moves, with times, easings, steps and distances.
- `motion/load.png` and `motion/section-<n>.png`: strips, frames with their times. **Look at them.** They show what the
  numbers leave out: what a drawn scene looks like, what draws the eye first, whether the whole feels calm or busy.

It works on website runs only; a signed-in product is never loaded again to be watched (use `E states`). It scrolls, rests
the pointer on one thing of each kind, and opens at most three view-only parts (a tab, a question). It follows no link and
fills in nothing. A bot check stops it, as it stops `snap`.

**What was not seen.** *Nothing changed (one was tried)*: the pointer rested on one such thing, and it stood still. *Not
tried*: there was none to try, which says nothing; *could not reach it*: one was there, under something else. A page under *Not recorded* in `blueprint.md` was never watched: do not
write that it stands still. *At once*: it changes without a transition; draw it without one.

**What the marks mean.** *fitted*: the site moves it by script, and the curve is the nearest to what was seen, not what its
authors wrote. *⚠ frames a second*: the page drew slowly, so fitted values are rough. *⚠ the page is long*: its foot was not
reached. *⚠ More moves*: the busiest page parts were kept, look at the strips for the rest. A drawn scene (canvas, video) is told in words only: draw a generic one of your own that moves at that pace.

## What `E merge` and `M blueprint` add

- `R/app-digest.md`, **Motion**: the few patterns that recur, each with a key (`load`, `reveal`, `reveal-2`, `marquee`,
  `parallax`, `hover-button`, `open` …) and its tokens, ready for `:root`. Copy that block as it is.
- `blueprint.md`: **moves** lines in each section say what happens there, with the key in brackets.

## Draw it

1. Paste the tokens into `:root`: `--taste-time-<key>`, `--taste-ease-<key>`, `--taste-step-<key>` (between one part and the
   next), `--taste-y-<key>` and so on for what it starts from (for a `hover-…` key: what it goes to), `--taste-speed-<key>` (px a second; below 0 is to the left, or up).
2. Copy `<skill>/canvas/motion.js` beside `index.html` and load it before `canvas.js`: `<script src="motion.js"></script>`.
3. Mark what moves in a piece, and start it in a loop that rests in between:

```html
<template id="motion-reveal" data-name="Motion · cards rise one by one" data-w="640">
  <style>
    .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px }
    @media (prefers-reduced-motion: reduce) { * { animation: none; transition: none } }
  </style>
  <div class="cards" data-motion="reveal" data-motion-parts="children">…</div>
</template>
<script>taste.setup('motion-reveal', (root) => tasteMotion(root, { replay: 3200 }))</script>
```

| What moves | Mark |
|---|---|
| Plays when the page opens | `data-motion="load"`, with `data-motion-delay` for a later start |
| Comes in on scroll | `data-motion="reveal"`; `data-motion-at` is where on the screen it begins, as the **moves** line says |
| One after another | `data-motion-parts="children"`, `"words"` or `"letters"`; for lines, wrap each line and use `children` |
| Runs without end | `data-motion="marquee"` around the items, with their `gap` on it; `data-motion-axis="y"` when the digest says up or down. The items end up two boxes deeper: style them by class, not with `>` |
| Drifts against the scroll | `data-motion="parallax"` |
| Counts up | `data-motion="count"` on the number |
| A header that hides or shrinks | `data-motion="header"`, then style `[data-hidden]` and `[data-scrolled]` |
| A second pattern of its kind | add `data-motion-role="reveal-2"` |

In plain CSS, with the tokens:

| What moves | How |
|---|---|
| Hover, opening, tab | `transition: transform var(--taste-time-hover-button) var(--taste-ease-hover-button, ease)`; the `, ease` is for a key without a curve |
| Spin, pulse, slides | `@keyframes` with `var(--taste-time-pulse)`, `infinite`, and `alternate` when the digest says so |
| Draws itself | `stroke-dasharray` and a `stroke-dashoffset` that goes to 0, over the key's time |
| Stacks (`stacks: 1 of 3`) | each block `position: sticky` at the same `top`, on its own ground, so that the next slides over it |
| A label that sticks | `position: sticky; top: <n>px` beside the text that scrolls |
| A bar at the foot or a side | `position: fixed`; if it leaves, move it out by its own height on the way down and back on the way up |
| Spins under the pointer, and runs out | a little script: speed up to the measured degrees a second, then slow down over the measured time |
| A clock that ticks | a script, once a second; still under reduced motion |
| Films | drawn pictures in their place that drift or change slowly |
| Pinned (`pin`) | `position: sticky; top: 0` in a box as tall as the screen plus `var(--taste-hold-pin)` |
| Follows the scroll (`scrub`) | `animation-timeline: view()` from the measured start; or skip it and say so |

A piece has no scroll of its own: `replay` stands in for it in `motion.js` (a header changes back and forth). Put a
`pin` or `scrub` piece in a box of fixed height with `overflow-y: auto`.

`replay` is the time from one start to the next: the longest delay + time + step × parts, and about 2 s of rest.
Every piece that plays has a Pause button:

```js
taste.setup('motion-reveal', (root) => {
  let stop = tasteMotion(root, { replay: 3200 })
  root.querySelector('.pause').onclick = () => { stop = stop ? void stop() : tasteMotion(root, { replay: 3200 }) }
})
```

Pieces: one per kind of motion the site is known by, not one per key; several keys may play in one piece. A key you leave
out gets a line in `coverage.md`: `motion pulse · skipped: a blinking caret, no part of the feel`.

**Restraint.** Use what the site uses, where it uses it. If only its hero moves, only the hero moves. Never add a kind of
motion the digest does not name. If the digest says nothing moves, neither does the canvas.

**Reduced motion.** `motion.js` stands still when the reader asks for it. Every piece that moves in CSS needs its own
`@media (prefers-reduced-motion: reduce)` rule, even if the site ignores the wish.

## Build with it

A builder copies `motion.js` and the tokens, marks the page as in the table, and loads the script with `defer`; on a page it
starts by itself, without `replay`. Reveal what the blueprint says is revealed, in its order, and leave the rest still.

## Check

`M check --run R` compares the tokens with what was measured (times within 10%, steps within 20 ms, distances within 2 px,
marquee speed within 5%, curves closely), and fails a key with no piece and no line,
a page that showed signs of motion and was never recorded,
a `data-motion` mark for motion the recording did not find, a piece that animates in CSS without a reduced-motion rule of its
own, and a missing `motion.js`. An animation in a piece that uses no measured time is pointed at. A run without `E motion` is not held to any of this.
