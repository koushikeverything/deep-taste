// @ts-check
// Runs in the page, not in Node: scroll through once so lazy images and in-view reveals have run, then back to the top.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms))
  const H = () => document.documentElement.scrollHeight
  for (let y = 0; y < Math.min(H(), 20000); y += innerHeight * 0.8) { scrollTo(0, y); await s(160) }
  scrollTo(0, 0); await s(600)
  return Math.min(H(), 20000)
})()
