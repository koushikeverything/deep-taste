// @ts-check
// loop 5 U1 (R-08): easing curves. Evaluates a cubic-bezier, fits one to recorded progress, and tells a spring apart. Pure.

/** @typedef {[number, number, number, number]} Bezier */

/** The CSS keywords. @type {Record<string, Bezier>} */
export const NAMED = Object.freeze({ linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] })

/** progress at time x (0..1) @param {Bezier} b @param {number} x */
export function bezierAt([x1, y1, x2, y2], x) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const at = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  let lo = 0, hi = 1
  for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (at(x1, x2, m) < x) lo = m; else hi = m }
  return at(y1, y2, (lo + hi) / 2)
}

/** A CSS timing function as numbers, or null (steps, linear(), nonsense). @param {unknown} v @returns {Bezier | null} */
export function parseEase(v) {
  const s = String(v ?? '').trim().toLowerCase()
  if (Object.hasOwn(NAMED, s)) return [...NAMED[s]]
  const m = s.match(/^cubic-bezier\(([^()]{1,80})\)$/)
  const p = m ? m[1].split(',').map(Number) : []
  return p.length === 4 && p.every(Number.isFinite) && p[0] >= 0 && p[0] <= 1 && p[2] >= 0 && p[2] <= 1 ? /** @type {Bezier} */ (p) : null
}

/** the furthest two curves are apart, over the tenths @param {Bezier} a @param {Bezier} b */
export const apart = (a, b) => Math.max(...Array.from({ length: 9 }, (_, i) => Math.abs(bezierAt(a, (i + 1) / 10) - bezierAt(b, (i + 1) / 10))))

/**
 * Fits recorded values to a start, an end and a cubic-bezier.
 * samples: [ms, progress], progress 0 at rest before and 1 at rest after, in time order. The first frame that differs from rest was
 * drawn up to a frame after the start, so the start is searched for as well.
 * @param {[number, number][]} samples
 * @returns {{ start: number, ms: number, ease: Bezier, off: number, spring: boolean, known: boolean } | null} off: the worst miss, in progress
 */
export function fitEase(samples) {
  const s = samples.filter(([t, p]) => Number.isFinite(t) && Number.isFinite(p))
  if (s.length < 5) return null
  const first = s.findIndex(([, p]) => Math.abs(p) > 1e-4)
  if (first < 0) return null
  let last = s.length - 1
  while (last > first && Math.abs(s[last - 1][1] - 1) < 1e-4) last--
  if (last - first < 3) return null
  // a spring crosses its end more than once
  const past = s.slice(first, last + 1).map(([, p]) => (Math.abs(p - 1) < 0.004 ? 0 : Math.sign(p - 1))).filter(Boolean)
  const turns = past.filter((x, i) => i && x !== past[i - 1]).length
  const frame = first ? s[first][0] - s[first - 1][0] : 17
  const lo = first ? s[first - 1][0] : s[first][0] - 17, gap = Math.min(50, Math.max(4, frame))
  // a curve that lands softly is drawn as arrived well before it is: the rest after it counts, and the end may lie in it
  const long = (s[last][0] - lo) * 0.4
  const whole = s.slice(first).filter(([t]) => t <= s[last][0] + long), thin = Math.ceil(whole.length / 120)
  const body = whole.filter((_, i) => i % thin === 0 || i === whole.length - 1) // enough points; a long one costs no more than a short one
  const end = s[last][0], before = s[last - 1]?.[0] ?? end
  // where each value may go: handles, start, end. The end is never sooner than the last frame still moving
  const min = [0, -2, 0, -2, lo - 1, before], max = [1, 3, 1, 3, s[first][0], end + long]
  const hold = (/** @type {number[]} */ v) => v.map((x, k) => Math.min(max[k], Math.max(min[k], x)))
  const errs = (/** @type {number[]} */ v) => body.map(([t, p]) => bezierAt([v[0], v[1], v[2], v[3]], (t - v[4]) / Math.max(1, v[5] - v[4])) - p)
  const sum = (/** @type {number[]} */ e) => e.reduce((a, x) => a + x * x, 0) / e.length
  /** least squares (Levenberg–Marquardt) over the values named in free @param {number[]} v @param {number[]} free */
  const solve = (v, free) => {
    let e = errs(v), m = sum(e), damp = 0.01
    for (let round = 0; round < 40 && m > 1e-9 && damp < 1e7; round++) {
      const J = free.map((k) => { const d = k > 3 ? 0.5 : 0.002, up = v[k] + d <= max[k] ? d : -d, w = v.slice(); w[k] += up; const f = errs(w); return f.map((x, r) => (x - e[r]) / up) })
      const A = J.map((a) => J.map((b) => a.reduce((q, x, r) => q + x * b[r], 0))), g = J.map((a) => -a.reduce((q, x, r) => q + x * e[r], 0))
      let better = false
      for (let tries = 0; tries < 6 && !better; tries++) {
        const d = linear(A.map((row, r) => row.map((x, c) => (r === c ? x * (1 + damp) + 1e-12 : x))), g)
        const w = v.slice(); free.forEach((k, r) => { w[k] += d[r] })
        const held = hold(w), f = errs(held), n = sum(f)
        if (n < m) { better = m - n > m * 1e-5; v = held; e = f; m = n; damp /= 5; if (!better) return { v, m } } else damp *= 5
      }
      if (!better) break
    }
    return { v, m }
  }
  const times = [lo + gap / 2, Math.max(before, end - gap / 2)]
  const worst = (/** @type {number[]} */ v) => Math.max(...errs(v).map(Math.abs))
  // a curve people write, with only its start and end to find; then any curve
  const known = KNOWN.map((k) => solve([...k, ...times], [4, 5])).sort((a, b) => a.m - b.m)
  const free = known.slice(0, 3).map((k) => solve(k.v, [0, 1, 2, 3, 4, 5])).sort((a, b) => a.m - b.m)[0]
  const off = worst(free.v), pick = known.find((k) => worst(k.v) <= Math.max(0.012, off * 1.25)) ?? free
  const [a, b] = pick.v.slice(4)
  const ease = /** @type {Bezier} */ (pick.v.slice(0, 4).map((x) => Math.round(x * 1000) / 1000))
  return { start: Math.round(a), ms: Math.round(b - a), ease, off: Math.round(worst(pick.v) * 1000) / 1000, spring: turns >= 2, known: pick !== free }
}

/** Curves in common use: the keywords, the material and "ease-out" families, and the powers script libraries offer. @type {Bezier[]} */
const KNOWN = [...Object.values(NAMED), [0.4, 0, 0.2, 1], [0.16, 1, 0.3, 1], [0.7, 0, 0.84, 0], [0.87, 0, 0.13, 1], [0.23, 1, 0.32, 1], [0.76, 0, 0.24, 1], [0.65, 0, 0.35, 1], [0.33, 1, 0.68, 1], [0.32, 0, 0.67, 0], [0.25, 1, 0.5, 1], [0.5, 0, 0.75, 0], [0.11, 0, 0.5, 0], [0.5, 1, 0.89, 1], [0.45, 0, 0.55, 1], [0.34, 1.56, 0.64, 1]]

/** Solves a small linear system by elimination. @param {number[][]} A @param {number[]} b */
function linear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r
    ;[M[i], M[p]] = [M[p], M[i]]
    if (Math.abs(M[i][i]) < 1e-14) continue
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c] }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-14 ? 0 : r[n] / r[i]))
}

/** The keyword or the curve, as CSS; a fitted curve that is as good as a keyword is called by it. @param {Bezier} e @param {number} [near] */
export function easeName(e, near = 0) {
  for (const [k, v] of Object.entries(NAMED)) if (v.every((x, i) => x === e[i]) || (near && apart(e, v) <= near)) return k
  return `cubic-bezier(${e.map((x) => Math.round(x * 1000) / 1000).join(', ')})`
}
