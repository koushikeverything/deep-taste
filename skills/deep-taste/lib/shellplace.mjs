// @ts-check
// P2-7: where a persistent-shell element sits, in words a canvas's coverage.md can cite without the
// account's own label: "sidebar row 3", "top bar item 2". Regions come from the box at the walk's
// 1440×900 viewport; rows count down (sidebar, right panel), items count across (top and bottom
// bars). A landmark (nav, header, aside…) is its region alone. Pure.

const LANDMARK = /^(nav|header|aside|footer|navigation|banner|complementary|contentinfo)$/

/** @param {number[]} b [x, y, w, h] */
const regionOf = (b) => (b[0] + b[2] <= 420 && b[2] <= 400 ? 'sidebar' : b[1] < 80 ? 'top bar' : b[0] >= 1440 - 480 && b[2] <= 480 ? 'right panel' : b[1] + b[3] >= 900 - 80 ? 'bottom bar' : 'page')

/**
 * Each shell element's place, in the order given.
 * @param {{ kind?: string, box?: number[] }[]} shell
 * @returns {string[]}
 */
export function shellPlaces(shell) {
  const rows = shell.map((s, i) => {
    const b = Array.isArray(s.box) && s.box.length === 4 ? s.box.map((v) => +v || 0) : [0, 0, 0, 0]
    return { i, b, region: regionOf(b), landmark: LANDMARK.test(String(s.kind ?? '')) }
  })
  const out = rows.map((r) => r.region)
  for (const region of new Set(rows.map((r) => r.region))) {
    const across = region === 'top bar' || region === 'bottom bar'
    const mine = rows.filter((r) => r.region === region && !r.landmark).sort((a, c) => (across ? a.b[0] - c.b[0] || a.b[1] - c.b[1] : a.b[1] - c.b[1] || a.b[0] - c.b[0]))
    mine.forEach((r, n) => (out[r.i] = `${region} ${across ? 'item' : 'row'} ${n + 1}`))
  }
  return out
}
