// @ts-check
// loop 5 U3, U4, U7 (R-02–R-09): from a recording (page/motion.js) to what a designer would say: this appears so, that follows the
// scroll, this runs on. Pure. Everything that leaves here is a number, or a word of this file's own lists.
import { apart, fitEase, parseEase } from './ease.mjs'

/** the channels of a sampled look, in the recorder's order */
export const CHANNELS = Object.freeze(['opacity', 'x', 'y', 'scale', 'turn', 'blur', 'clip', 'draw'])
const REST = [1, 0, 0, 1, 0, 0, 0, 0]
/** what a change must be to be seen, per channel */
const SEEN = [0.08, 2, 2, 0.01, 0.8, 0.8, 3, 4]
export const KINDS = Object.freeze(['heading', 'part of a heading', 'text', 'button', 'card', 'media', 'drawing', 'line', 'scene', 'header', 'nav item', 'section', 'block', 'shape'])
/** 1.5.1: what may change at once under the pointer; what a bar at the screen's edge may do */
export const DOES = Object.freeze(['comes in', 'goes', 'gets an underline', 'loses its underline', 'gets a shadow', 'loses its shadow', 'grows clearer', 'fades', 'shifts', 'grows'])
const ORDER = ['top', 'foot', 'left', 'right', 'float']
export const BARS = Object.freeze(['stays', 'leaves', 'leaves, comes back', 'partly leaves', 'comes in', 'sticks'])

const median = (/** @type {number[]} */ v) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0 }
const r1 = (/** @type {number} */ v, k = 10) => Math.round(v * k) / k

const UNIT = /** @type {Record<string, number>} */ ({ px: 1, rem: 16, em: 16, vw: 14.4, vh: 9, svh: 9, dvh: 9 })
/** a CSS length in px, calc() too; a percentage is of whole @param {string | undefined} v @param {number} whole */
export function px(v, whole) {
  const words = String(v ?? '').trim().match(/calc|-?\d*\.?\d+(?:e-?\d+)?(?:%|[a-z]+)?|[()+*/-]/gi) ?? []
  let i = 0
  const value = () => {
    const w = words[i++] ?? ''
    if (/^calc$/i.test(w)) return value()
    if (w === '(') { const n = sum(); i++; return n }
    if (w === '-' || w === '+') return (w === '-' ? -1 : 1) * value()
    const m = /^(-?[\d.]+(?:e-?\d+)?)(%|[a-z]+)?$/i.exec(w)
    return !m ? 0 : Number(m[1]) * (m[2] === '%' ? whole / 100 : m[2] ? UNIT[m[2].toLowerCase()] ?? 0 : 1)
  }
  const times = () => { let n = value(); while (words[i] === '*' || words[i] === '/') { const o = words[i++], b = value(); n = o === '*' ? n * b : b ? n / b : 0 } return n }
  /** @returns {number} */
  function sum() { let n = times(); while (i < words.length && words[i] !== ')') { const w = words[i]; if (w === '+' || w === '-') { i++; const b = times(); n += w === '-' ? -b : b } else if (/^-/.test(w)) n += times(); else break } return n }
  const n = sum()
  return Number.isFinite(n) ? n : 0
}
/** "a(b(c), d) e(f)" as [name, parts] @param {string} v @returns {[string, string[]][]} */
export function calls(v) {
  const out = /** @type {[string, string[]][]} */ ([])
  let name = '', part = '', parts = /** @type {string[]} */ ([]), deep = 0
  for (const ch of v) {
    if (ch === '(' && deep++ === 0) { parts = []; part = ''; continue }
    if (ch === ')' && --deep === 0) { out.push([name.trim().toLowerCase(), [...parts, part.trim()]]); name = ''; continue }
    if (deep === 0) name += ch
    else if (ch === ',' && deep === 1) { parts.push(part.trim()); part = '' }
    else part += ch
  }
  return out
}
/** "a calc(b + c)" as its parts @param {string} v */
const spaced = (v) => { const out = ['']; let deep = 0; for (const ch of v.trim()) { if (ch === '(') deep++; if (ch === ')') deep--; if (/\s/.test(ch) && !deep) { if (out[out.length - 1]) out.push('') } else out[out.length - 1] += ch } return out }

/** Keyframe values as a look. @param {Record<string, string>} v @param {number} w @param {number} h */
export function lookOf(v, w, h) {
  const l = REST.slice()
  if (v.opacity !== undefined && Number.isFinite(Number(v.opacity))) l[0] = Number(v.opacity)
  if (v.translate && v.translate !== 'none') { const p = spaced(v.translate); l[1] += px(p[0], w); l[2] += px(p[1], h) }
  if (v.scale && v.scale !== 'none') l[3] *= parseFloat(v.scale) || 0
  if (v.rotate && v.rotate !== 'none') l[4] += parseFloat(v.rotate) || 0
  for (const [f, a] of calls(String(v.transform ?? ''))) {
    const n = a.map(Number)
    if (f === 'translate' || f === 'translate3d') { l[1] += px(a[0], w); l[2] += px(a[1], h) }
    else if (f === 'translatex') l[1] += px(a[0], w)
    else if (f === 'translatey') l[2] += px(a[0], h)
    else if (f === 'scale' || f === 'scale3d' || f === 'scalex' || f === 'scaley') l[3] *= Number.isFinite(n[0]) ? n[0] : 1
    else if (f === 'rotate' || f === 'rotatez') l[4] += /turn/.test(a[0]) ? parseFloat(a[0]) * 360 : /rad/.test(a[0]) ? (parseFloat(a[0]) * 180) / Math.PI : parseFloat(a[0]) || 0
    else if (f === 'matrix' && n.length === 6 && n.every(Number.isFinite)) { l[1] += n[4]; l[2] += n[5]; l[3] *= Math.hypot(n[0], n[1]); l[4] += (Math.atan2(n[1], n[0]) * 180) / Math.PI }
    else if (f === 'matrix3d' && n.length === 16 && n.every(Number.isFinite)) { l[1] += n[12]; l[2] += n[13]; l[3] *= Math.hypot(n[0], n[1], n[2]) }
  }
  const b = /blur\(([\d.]+)px\)/.exec(String(v.filter ?? '')); if (b) l[5] = Number(b[1])
  const c = /^inset\(([^)]*)\)/.exec(String(v.clipPath ?? '')); if (c) l[6] = Math.max(0, ...c[1].split(/\s+/).map((x) => (x.endsWith('%') ? parseFloat(x) : 0)))
  if (v.strokeDashoffset !== undefined) l[7] = parseFloat(v.strokeDashoffset) || 0
  return l
}

/** the channels that change, from → to @param {number[]} a @param {number[]} b */
const change = (a, b) => {
  /** @type {Record<string, [number, number]>} */
  const o = {}
  CHANNELS.forEach((c, i) => { if (Math.abs(a[i] - b[i]) >= SEEN[i]) o[c] = [r1(a[i], c === 'opacity' || c === 'scale' ? 100 : 1), r1(b[i], c === 'opacity' || c === 'scale' ? 100 : 1)] })
  return o
}

/**
 * The stretches of a sampled element in which it moves, each with its values. A rest of 110 ms ends one.
 * @param {[number, number, number[]][]} s
 */
export function stretches(s) {
  const out = []
  let from = -1
  for (let i = 1; i < s.length; i++) {
    const moves = s[i][2].some((v, k) => v !== s[i - 1][2][k])
    if (moves && from < 0) from = i - 1
    if (from >= 0 && (i === s.length - 1 || (!moves && s[i][0] - s[i - 1][0] > 110))) { out.push(s.slice(Math.max(0, from - 1), i + 1)); from = -1 }
  }
  return out
}

/** straight line through points: slope and how well it holds @param {[number, number][]} p */
export function straight(p) {
  const n = p.length, mx = p.reduce((a, x) => a + x[0], 0) / n, my = p.reduce((a, x) => a + x[1], 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2 }
  return { slope: sxx ? sxy / sxx : 0, hold: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 }
}

/** the channel that says the most @param {number[]} a @param {number[]} b */
const lead = (a, b) => CHANNELS.reduce((best, _, i) => (Math.abs(a[i] - b[i]) / SEEN[i] > Math.abs(a[best] - b[best]) / SEEN[best] ? i : best), 0)

/**
 * @param {{ raw: any, header: any, smooth: any, pins: any[], stopped: boolean, windowed: boolean, bars?: any, now?: any[], pointed?: string[], covered?: string[], inside?: Record<string, number[]> }} rec
 * @param {{ sections?: [number, number][], calm?: any, phone?: any }} [o] calm: the visit under reduced motion; phone: the one as a phone
 */
export function readMotion(rec, { sections = [], calm = null, phone = null } = {}) {
  const raw = rec.raw, H = raw.h || 900
  let fits = 0 // a page with thousands of movements: the first ones are measured whole (F-03)
  const phaseAt = (/** @type {number} */ t) => { let p = 'load'; for (const [at, name] of raw.marks) if (at <= t) p = name; return p }
  const sectionOf = (/** @type {any} */ k) => { if (k.fixed || k.kind === 'header' || k.kind === 'nav item') return 0; const y = k.box[1] + Math.min(k.box[3], 200) / 2; const i = sections.findIndex(([t, h]) => y >= t - 4 && y < t + h); return i + 1 }
  const kindOf = (/** @type {any} */ k) => (KINDS.includes(k.kind) ? k.kind : 'shape')
  // 1.5.1: a turn is told from -180 to 180: over that edge it goes on
  for (const k of raw.els) for (let i = 1, add = 0; i < k.s.length; i++) { const d = k.s[i][2][4] + add - k.s[i - 1][2][4]; if (Math.abs(d) > 180) add -= Math.round(d / 360) * 360; if (add) k.s[i][2] = k.s[i][2].map((/** @type {number} */ v, /** @type {number} */ c) => (c === 4 ? v + add : v)) }
  // 1.5.1: rows the wheel brought under the pointer. A hover begins as the pointer comes on, ends as it goes off, and hardly ever happens
  // to a thing of its kind the pointer is not on; a reveal does
  // of its kind: the same sort of thing, taken as far, in the same time; on the way out, cut short perhaps, as on its own way in
  const kindly = (/** @type {any} */ a) => { const A = lookOf(a.from, a.w, a.h), B = lookOf(a.to, a.w, a.h); return [raw.els[a.el]?.kind, a.props.join(), a.ms, ...A.map((v, i) => Math.round(Math.abs(v - B[i]) * (i === 0 || i === 3 ? 100 : 1)))].join('|') }
  const whole = new Map(), same = (/** @type {any} */ a) => [a.el, a.pseudo, a.props.join()].join('|')
  const wheeled = raw.anims.filter((/** @type {any} */ a) => a.by === 'transition' && /^(scroll|back)$/.test(a.phase))
  for (const a of wheeled) if (a.under === 'in' && !whole.has(same(a))) whole.set(same(a), kindly(a))
  const rows = new Set([...group(wheeled, (/** @type {any} */ a) => (a.under === 'out' && whole.get(same(a))) || kindly(a)).values()]
    .filter((l) => l.some((a) => a.under === 'in') && l.some((a) => a.under === 'out') && l.filter((a) => a.under).length >= l.length * 0.7)
    .flatMap((l) => l.filter((a) => a.under === 'in' && dist(lookOf(a.from, a.w, a.h), REST) < 0.5).map((a) => a.el)))
  /** @type {any[]} one entry a movement */
  const moves = []
  /** @type {any[]} */
  const tied = [], loops = [], pointer = []
  /** 1.5.1: what a script turns without end @type {Set<number>} */
  const turning = new Set()
  /** @type {Map<number, { k: any, x: number[], y: number[] }>} where browser transitions took a thing while only the pointer moved */
  const near = new Map()

  // ---- what the browser runs itself ----
  for (const a of raw.anims) {
    const k = raw.els[a.el]
    if (!k) continue
    const from = { ...a.from }, to = { ...a.to }
    const A = lookOf(from, a.w, a.h), B = lookOf(to, a.w, a.h)
    if (a.pseudo) k.pseudo = true
    let ch = change(A, B), there = false
    const looks = (a.all ?? []).map((/** @type {any} */ x) => ({ at: x.at, l: lookOf(x.look, a.w, a.h) }))
    if (!Object.keys(ch).length && looks.length) { // out and back in one run: what it goes out to
      const far = looks.reduce((/** @type {number[]} */ m, /** @type {any} */ x) => (dist(x.l, A) > dist(m, A) ? x.l : m), A)
      ch = change(A, far)
      there = Object.keys(ch).length > 0
    }
    const other = a.props.filter((/** @type {string} */ p) => /color|shadow|width|height|grid|background|mask|clip/i.test(p) && !(p === 'clipPath' && ch.clip))
    if (a.line !== 'time') { tied.push({ kind: kindOf(k), section: sectionOf(k), change: ch, props: other, by: a.line === 'view' ? 'its way through the screen' : 'the page', axis: a.axis, rate: null, css: true }); continue }
    if (a.loops === -1 || a.loops > 20) {
      if (!a.ms || (!Object.keys(ch).length && !other.length)) continue
      const dx = B[1] - A[1], dy = B[2] - A[2], far = Math.abs(dx) >= Math.abs(dy) ? dx : dy
      const run = !a.alternate && Math.abs(far) >= 100 && parseEase(a.ease)?.every((x, i) => x === [0, 0, 1, 1][i])
      loops.push(run ? { what: 'marquee', kind: kindOf(k), section: sectionOf(k), axis: far === dx ? 'x' : 'y', speed: r1((far / a.ms) * 1000), ms: a.ms, width: a.w, up: k.up }
        : { what: Math.abs(B[4] - A[4]) >= 300 ? 'spin' : 'pulse', kind: kindOf(k), section: sectionOf(k), change: ch, props: other, ms: there ? a.ms / 2 : a.ms, alternate: a.alternate || there, ease: parseEase(a.ease), up: k.up })
      continue
    }
    if (!a.ms || (!Object.keys(ch).length && !other.length)) continue
    if (a.phase === 'pointer') { const at = near.get(a.el) ?? { k, x: [], y: [] }; at.x.push(B[1]); at.y.push(B[2]); near.set(a.el, at) }
    if (a.phase === 'ready' || a.phase === 'between' || a.phase.startsWith('leave ') || a.under === 'left' || (a.under === 'out' && rows.has(a.el))) continue
    // many keyframes with a straight line between them are a curve, or a spring, worked out ahead: read off its points
    let ease = a.ease === 'spring' ? 'spring' : parseEase(a.ease), worked = false
    if (looks.length >= 6 && a.even && Object.keys(ch).length && !there) {
      const c = lead(A, B), f = fits++ > 500 ? null : fitEase([[-17, 0], ...looks.map((/** @type {any} */ x) => /** @type {[number, number]} */ ([x.at * a.ms, (x.l[c] - A[c]) / (B[c] - A[c] || 1)])), [a.ms + 17, 1]])
      if (f) { ease = f.spring ? 'spring' : f.off <= 0.12 ? f.ease : null; worked = true }
    }
    const paint = Object.fromEntries(['color', 'backgroundColor', 'borderColor'].filter((c) => a.from[c] && a.to[c] && a.from[c] !== a.to[c]).map((c) => [c, [a.from[c], a.to[c]]]))
    moves.push({ k, phase: a.under && rows.has(a.el) ? 'hover row' : a.phase, start: (a.began ?? a.at) + a.delay, delay: a.delay, ms: a.ms, ease, fitted: worked, off: 0, known: true, change: ch, end: B, props: other, top: a.top - (A[2] || 0), y: a.y, by: a.by, pseudo: a.pseudo, own: a.own, paint })
  }

  // a fade and a rise that go together are one movement, though the browser runs each property by itself
  const one = new Map()
  for (const m of moves.splice(0)) {
    const key = [m.k.i, m.pseudo, Math.round(m.ms / 10), m.ease, m.phase].join('|'), was = one.get(key)
    if (was && Math.abs(was.start - m.start) <= 24 && !Object.keys(m.change).some((c) => c in was.change)) { Object.assign(was.change, m.change); Object.assign(was.paint, m.paint); was.props = [...new Set([...was.props, ...m.props])]; continue }
    one.set(key, m); moves.push(m)
  }
  for (const m of moves) m.change = Object.fromEntries(CHANNELS.filter((c) => m.change[c]).map((c) => [c, m.change[c]]))

  const tiedEls = new Set()
  for (const p of near.values()) { const wide = Math.max(...p.x) - Math.min(...p.x), tall = Math.max(...p.y) - Math.min(...p.y); if (p.x.length >= 4) pointer.push({ k: p.k, change: {}, far: Math.hypot(wide, tall) }) }
  // a script that follows the scroll through a short transition: many starts, each to where the page stands
  for (const l of group(moves.filter((m) => m.by === 'transition' && m.phase === 'scroll' && !m.pseudo), (m) => m.k.i).values()) {
    if (l.length < 5) continue
    const c = [1, 2, 0, 3, 4].map((i) => ({ i, line: straight(l.map((m) => [m.y, m.end[i]])) })).sort((a, b) => b.line.hold - a.line.hold)[0], ends = l.map((m) => m.end[c.i])
    if (c.line.hold < 0.95 || Math.abs(ends[ends.length - 1] - ends[0]) < SEEN[c.i] * 2) continue
    const { k } = l[0], name = CHANNELS[c.i]
    tiedEls.add(k.i)
    const first = REST.slice(), last = REST.slice(); first[c.i] = ends[0]; last[c.i] = ends[ends.length - 1]
    tied.push({ kind: kindOf(k), section: sectionOf(k), change: change(first, last), props: [], by: 'the page', axis: 'y', rate: name === 'x' || name === 'y' ? r1(c.line.slope, 100) : null, channel: name, over: Math.round(l[l.length - 1].y - l[0].y), lag: true, css: false, up: k.up })
  }
  if (tiedEls.size) for (const m of moves.splice(0)) if (!(tiedEls.has(m.k.i) && m.by === 'transition' && /^(load|scroll|rest|back)$/.test(m.phase))) moves.push(m)

  // ---- what a script draws ----
  const glides = rec.smooth && rec.smooth.frames > 5 && rec.smooth.ms > 160
  const scrolls = /** @type {[number, number][]} */ (raw.scroll)
  /** did the page itself move between two times? */
  const pageMoved = (/** @type {number} */ a, /** @type {number} */ b) => scrolls.some(([t]) => t > a && t <= b + 1)
  const byAnim = group(raw.anims.filter((/** @type {any} */ a) => !a.pseudo && a.ms > 0 && a.line === 'time' && Object.keys({ ...a.from, ...a.to }).some((p) => /^(opacity|transform|translate|scale|rotate|filter|clipPath|strokeDashoffset)$/.test(p))), (a) => a.el)
  for (const k of raw.els) {
    if (k.s.length < 3 || tiedEls.has(k.i)) continue
    // while the browser runs an animation on it, that is already told: the samples then show the same thing again
    const spans = (byAnim.get(k.i) ?? []).map((/** @type {any} */ a) => [a.at - 40, a.loops === -1 ? Infinity : (a.began ?? a.at) + a.delay + a.ms * Math.max(1, a.loops) + 60])
    /** @type {any[][]} */
    const parts = [[]]
    for (const x of k.s) if (spans.some(([f, t]) => x[0] >= f && x[0] <= t)) { if (parts[parts.length - 1].length) parts.push([]) } else parts[parts.length - 1].push(x)
    const own = parts.flat()
    if (own.length < 3) continue
    const down = own.filter((/** @type {any} */ x) => phaseAt(x[0]) === 'scroll'), back = own.filter((/** @type {any} */ x) => phaseAt(x[0]) === 'back')
    if (down.length >= 5) {
      const a = down[0][2], b = down.reduce((/** @type {any} */ m, /** @type {any} */ x) => (dist(x[2], a) > dist(m, a) ? x[2] : m), a), c = lead(a, b)
      if (Math.abs(b[c] - a[c]) >= SEEN[c]) {
        let withPage = 0, changes = 0
        for (let i = 1; i < down.length; i++) if (down[i][2][c] !== down[i - 1][2][c]) { changes++; if (pageMoved(down[i - 1][0], down[i][0])) withPage++ }
        const pts = down.filter((/** @type {any} */ x, /** @type {number} */ i) => (i && x[2][c] !== down[i - 1][2][c]) || (down[i + 1] && down[i + 1][2][c] !== x[2][c])).map((/** @type {any} */ x) => /** @type {[number, number]} */ ([x[1], x[2][c]]))
        const line = straight(pts), span = pts.length ? Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) : 0
        const still = down.filter((/** @type {any} */ x, /** @type {number} */ i) => i && x[2][c] !== down[i - 1][2][c] && !pageMoved(down[i - 1][0] - 40, down[i][0])).length
        const rev = back.length >= 2 && Math.sign(back[back.length - 1][2][c] - back[0][2][c]) === -Math.sign(line.slope || 1)
        // on a page that glides it moves in nearly every frame, so a thing that runs by time moves with it too: is its course a better curve
        // of the time, or of the place?
        let timed = false
        if (glides && changes >= 5) {
          const run = stretches(down).filter((s) => s.length > 6).sort((p, q) => dist(q[q.length - 1][2], q[0][2]) - dist(p[p.length - 1][2], p[0][2]))[0]
          if (run) {
            const f = run[0][2][c], t = run[run.length - 1][2][c] - f
            const fit = (/** @type {0 | 1} */ i) => (Math.abs(t) < SEEN[c] || fits++ > 500 ? null : fitEase(run.map((x) => [x[i], (x[2][c] - f) / t])))
            const time = fit(0), place = fit(1)
            // a straight line of the place is a drift; a curve of the time is a reveal, more surely so when the way back does not undo it
            const drift = !!place && place.off <= 0.02 && !!place.ease && apart(place.ease, [0, 0, 1, 1]) <= 0.05
            timed = !!time && !drift && time.ms < 3000 && Math.abs(t) > Math.abs(b[c] - a[c]) * 0.8 && (rev ? time.known && time.off <= 0.02 : time.off <= 0.06)
          }
        }
        if (!timed && changes >= 5 && ((withPage / changes >= 0.85 && still <= changes * 0.1) || (line.hold > 0.97 && span >= 300 && rev))) {
          const name = CHANNELS[c]
          tiedEls.add(k.i)
          tied.push({ kind: kindOf(k), section: sectionOf(k), change: change(a, b), props: [], by: 'the page', axis: 'y', rate: (name === 'x' || name === 'y') && line.hold > 0.9 ? r1(line.slope, 100) : null, channel: name, over: Math.round(span), lag: still > 0, css: false, up: k.up })
          continue
        }
      }
    }
    const runs = parts.flatMap((p) => stretches(/** @type {any} */ (p)))
    for (const s of runs) {
      const a = s[0][2], b = s[s.length - 1][2]
      const go = Math.max(1, s.findIndex((/** @type {any} */ x) => dist(x[2], a) > 0)), phase = phaseAt(s[go][0])
      const far = s.reduce((/** @type {number[]} */ m, /** @type {any} */ x) => (dist(x[2], a) > dist(m, a) ? x[2] : m), a), c = lead(a, far)
      if (Math.abs(far[c] - a[c]) < SEEN[c]) continue
      const ms = s[s.length - 1][0] - s[go - 1][0]
      if (phase === 'pointer') { if (!tiedEls.has(k.i)) pointer.push({ k, change: change(a, far), far: Math.hypot(far[1] - a[1], far[2] - a[2]) }); continue }
      if (phase === 'ready' || phase === 'between' || phase.startsWith('leave ')) continue
      // 1.5.1: turned round by the pointer: how fast at most, and how long it goes on once the pointer has left
      if (phase.startsWith('hover ') && Math.max(...s.map((/** @type {any} */ x) => x[2][4])) - Math.min(...s.map((/** @type {any} */ x) => x[2][4])) >= 300) {
        const gone = raw.marks.find((/** @type {any} */ m) => m[0] > s[go][0] && m[1].startsWith('leave ')), end = s.length > 2 && dist(s[s.length - 1][2], s[s.length - 2][2]) === 0 ? s[s.length - 2][0] : s[s.length - 1][0]
        let peak = 0
        for (let i = go + 4; i < s.length; i++) { const d = s[i][0] - s[i - 4][0]; if (d > 20) peak = Math.max(peak, Math.abs(s[i][2][4] - s[i - 4][2][4]) / d * 1000) }
        moves.push({ k, phase, start: s[go - 1][0], delay: null, ms, ease: null, fitted: true, off: 0, known: true, change: {}, props: [], top: 0, y: s[go][1], by: 'script', pseudo: false, own: false, paint: {}, spin: { peak: Math.round(peak / 10) * 10, coast: gone ? Math.max(0, Math.round((end - gone[0]) / 100) * 100) : 0 } })
        continue
      }
      // goes on at one speed: a marquee; the jump back to its start is left out
      if ((c === 1 || c === 2) && ms >= 900) {
        const v = s.slice(1).map((/** @type {any} */ x, /** @type {number} */ i) => [x[0] - s[i][0], x[2][c] - s[i][2][c]]).filter((/** @type {number[]} */ d) => d[0] > 4 && d[1] !== 0).map((/** @type {number[]} */ d) => (d[1] / d[0]) * 1000)
        const mid = median(v), even = v.filter((/** @type {number} */ x) => Math.abs(x - mid) <= Math.max(6, Math.abs(mid) * 0.35)).length / (v.length || 1)
        if (v.length >= 20 && even >= 0.7 && Math.abs(mid) >= 5) {
          const steady = s.filter((/** @type {any} */ x, /** @type {number} */ i) => i > 1 && i < s.length - 1)
          let best = /** @type {any[]} */ ([]), cur = /** @type {any[]} */ ([])
          for (const x of steady) { if (cur.length && Math.sign(x[2][c] - cur[cur.length - 1][2][c]) === -Math.sign(mid)) cur = []; cur.push(x); if (cur.length > best.length) best = cur }
          loops.push({ what: 'marquee', kind: kindOf(k), section: sectionOf(k), axis: CHANNELS[c], speed: r1(straight(best.map((x) => [x[0], x[2][c]])).slope * 1000), ms: 0, width: Math.round(k.box[2]), up: k.up })
          continue
        }
      }
      // 1.5.1: and a turn that goes on at one speed: a spin
      if (c === 4 && ms >= 900 && Math.abs(s[s.length - 1][2][4] - a[4]) >= 300) {
        const v = s.slice(4).map((/** @type {any} */ x, /** @type {number} */ i) => (x[2][4] - s[i][2][4]) / Math.max(1, x[0] - s[i][0])), mid = median(v)
        // one that turns round once and then stands did not run on: it still turned when the part of the visit ended, or went round twice
        const over = raw.marks.find((/** @type {any} */ m) => m[0] > s[0][0])?.[0] ?? raw.took, on = Math.abs(s[s.length - 1][2][4] - a[4]) >= 700 || over - s[s.length - 1][0] < 200
        if (mid && on && v.filter((/** @type {number} */ x) => Math.abs(x - mid) <= Math.abs(mid) * 0.35).length >= v.length * 0.7) {
          if (!turning.has(k.i)) loops.push({ what: 'spin', kind: kindOf(k), section: sectionOf(k), change: { [CHANNELS[4]]: [0, Math.sign(mid) * 360] }, props: [], ms: Math.round(360 / Math.abs(mid)), alternate: false, ease: [0, 0, 1, 1], up: k.up })
          turning.add(k.i)
          continue
        }
      }
      const goal = Math.abs(b[c] - a[c]) >= SEEN[c] ? b : null
      if (!goal) continue // out and back again: nothing arrived
      if (Math.abs(goal[1] - a[1]) > raw.w * 1.5 || Math.abs(goal[2] - a[2]) > H * 1.5) continue // a carousel put back to its start: nobody sees that come in
      const fit = fits++ > 500 ? null : fitEase(s.map((/** @type {any} */ x) => [x[0], (x[2][c] - a[c]) / (goal[c] - a[c])]))
      if (!fit || fit.ms < 60) continue
      const y0 = s[go][1]
      moves.push({ k, phase, start: fit.start, delay: null, ms: fit.ms, ease: fit.spring ? 'spring' : fit.off <= 0.12 ? fit.ease : null, fitted: true, off: fit.off, known: fit.known, change: change(a, goal), props: [], top: k.box[1] - y0, y: y0, by: 'script', pseudo: false, own: false, paint: {} })
    }
  }

  // ---- slides: the same thing again and again, at one interval, while nobody touches the page ----
  const byEl = group(moves, (m) => m.k.i)
  const slides = []
  for (const l of byEl.values()) {
    const t = l.filter((m) => /^(load|scroll|rest)$/.test(m.phase)).map((m) => m.start).sort((a, b) => a - b).filter((x, i, v) => !i || x - v[i - 1] > 300)
    if (t.length < 4) continue
    // only while the wheel turned, and at its own rhythm: that is the recorder, not the page
    if (l.every((m) => m.phase === 'scroll') && median(t.slice(1).map((x, i) => x - t[i])) < 1400) continue
    const gaps = t.slice(1).map((x, i) => x - t[i]), mid = median(gaps)
    if (mid >= 900 && gaps.filter((g) => Math.abs(g - mid) < mid * 0.2).length >= gaps.length * 0.7) { slides.push({ what: 'slides', kind: kindOf(l[0].k), section: sectionOf(l[0].k), every: Math.round(mid / 100) * 100, ms: Math.round(median(l.map((m) => m.ms))), change: l[0].change, up: l[0].k.up }); for (const m of l) m.gone = true }
  }
  loops.push(...slides)

  /** groups of movements that are one thing said several times @param {any[]} list */
  const grouped = (list) => {
    const by = group(list, (m) => [sectionOf(m.k), kindOf(m.k), Object.keys(m.change).map((c) => c + Math.sign(m.change[c][1] - m.change[c][0])).join(), m.props.join(), m.fitted ? 'f' : Math.round(m.ms / 20), m.ease === 'spring' || !m.ease ? m.ease : m.fitted ? 'f' : m.ease.join()].join('|'))
    // measured lengths differ a little each time: the ones within a fifth of the shortest belong together
    const near = [...by.values()].flatMap((l) => { if (!l[0].fitted) return [l]; const out = /** @type {any[][]} */ ([]); for (const m of l.sort((a, b) => a.ms - b.ms)) { const last = out[out.length - 1]; if (last && m.ms <= last[0].ms * 1.2) last.push(m); else out.push([m]) } return out })
    return near.map((l) => {
      l.sort((a, b) => a.start - b.start)
      const uniq = [...new Map(l.map((m) => [m.k.i, m])).values()]
      /** @type {number[]} */
      const steps = [] // not between things that each begin at one line of the screen: there the scroll makes the gap
      for (const sib of group(uniq, (m) => m.k.up).values()) for (let i = 1; i < sib.length; i++) { const d = sib[i].start - sib[i - 1].start; const lone = Math.abs(sib[i].y - sib[i - 1].y) > 40 && Math.abs(sib[i].k.box[1] - sib[i - 1].k.box[1]) > 40 && Math.abs(sib[i].top - sib[i - 1].top) < 60; if (d >= 12 && d <= 400 && !lone) steps.push(d) }
      const m = l[Math.floor((l.length - 1) / 2)], pick = l.filter((x) => x.fitted && Array.isArray(x.ease)).sort((a, b) => Number(b.known) - Number(a.known) || a.off - b.off)[0] ?? m
      const ch = Object.fromEntries(Object.keys(m.change).map((c) => [c, [0, 1].map((i) => r1(median(l.map((x) => x.change[c]?.[i])), 100))]))
      const at = median(uniq.map((x) => x.top / H))
      return {
        kind: kindOf(m.k), section: sectionOf(m.k), n: uniq.length, change: ch, props: m.props, ms: Math.round(median(l.map((x) => x.ms))), delay: m.delay === null ? null : Math.round(Math.min(...l.map((x) => x.delay ?? 0))),
        step: steps.length >= Math.max(1, uniq.length * 0.4) ? Math.round(median(steps)) : 0, ease: pick.ease, fitted: m.fitted, start: Math.round(l[0].start), at: at >= -0.5 && at <= 1.5 ? r1(at, 100) : null,
        y: Math.round(median(uniq.map((x) => x.y))), by: m.by, parts: kindOf(m.k) === 'part of a heading' && uniq.length >= 2 ? partsOf(uniq) : null,
      }
    }).sort((a, b) => a.start - b.start)
  }
  const alive = moves.filter((m) => !m.gone)
  // what plays below the first screen while the page loads is seen by nobody
  const loadMoves = alive.filter((m) => m.phase === 'load' && m.top < H), downMoves = alive.filter((m) => m.phase === 'scroll' && !m.k.fixed && m.k.kind !== 'header' && m.k.kind !== 'nav item')
  const again = new Set(alive.filter((m) => m.phase === 'back').map((m) => m.k.i))
  const load = grouped(loadMoves).slice(0, 24)
  /** @type {any[]} */
  // something moved far above the screen is not seen coming in: a script keeps it there
  const reveals = grouped(downMoves).filter((/** @type {any} */ g) => !(typeof g.at === 'number' && g.at < -0.1)).slice(0, 40)
  for (const g of reveals) g.again = downMoves.some((m) => again.has(m.k.i) && kindOf(m.k) === g.kind && sectionOf(m.k) === g.section)

  /** what a rest of the pointer, or a press, sets off @param {string} start */
  // 1.5.1: what also moves while nothing is touched is not the pointer's doing; and is it in the thing, or elsewhere on the page?
  const idle = new Set([...turning, ...alive.filter((m) => m.phase === 'rest').map((m) => m.k.i)])
  const partOf = (/** @type {any} */ m) => (m.own ? 'itself' : kindOf(m.k)), apartOf = (/** @type {any} */ m, /** @type {string} */ on) => !m.own && Array.isArray(rec.inside?.[on]) && !rec.inside[on].includes(m.k.i)
  const answers = (/** @type {string} */ start) => [...group(alive.filter((m) => m.phase.startsWith(start) && !(start === 'hover ' && m.by === 'script' && idle.has(m.k.i))), (m) => m.phase).entries()].map(([phase, l]) => ({
    on: phase.slice(start.length), does: [...group(l, (m) => [partOf(m), m.spin ? 0 : m.ms, Object.keys(m.change).join(), m.props.join(), !!m.spin].join('|')).values()].map(([m]) => ({
      part: partOf(m), ...(apartOf(m, phase.slice(start.length)) ? { beside: true } : {}), ...(m.spin ? { spin: m.spin } : {}), change: m.change, paint: m.paint, props: m.props.filter((/** @type {string} */ p) => !/color/i.test(p)), ms: Math.round(m.ms), delay: Math.round(m.delay ?? 0), ease: m.ease, fitted: m.fitted,
    })).slice(0, 5),
  }))
  const hover = /** @type {any[]} */ (answers('hover '))
  // a card the wheel brought under the pointer answers as the card pointed at does: told once
  const row = hover.find((h) => h.on === 'row'), told = (/** @type {any} */ d) => JSON.stringify([d.change, d.paint, d.ms])
  if (row) { row.does = row.does.filter((/** @type {any} */ d) => !hover.some((h) => h.on === d.part && h.does.some((/** @type {any} */ x) => x.part === 'itself' && told(x) === told(d)))); if (!row.does.length) hover.splice(hover.indexOf(row), 1) }
  // 1.5.1: a change without a transition: at once
  for (const [on, l] of group(rec.now ?? [], (x) => x.on)) {
    let at = hover.find((h) => h.on === on)
    if (!at) hover.push(at = { on, does: [] })
    for (const [x] of group(l, (/** @type {any} */ x) => JSON.stringify([x.own, x.kind, x.pseudo, x.paint, x.does])).values()) if (at.does.length < 6) at.does.push({ part: x.own ? 'itself' : kindOf(x), change: {}, paint: x.paint, props: [], ms: 0, delay: 0, ease: null, fitted: false, now: true, does: x.does })
  }
  const pins = /** @type {any[]} */ (rec.pins.map((p) => ({ section: sectionOf({ box: p.box, kind: '' }), hold: p.hold, top: p.top, height: p.box[3], ...(p.small ? { small: true, kind: kindOf(p) } : {}) })))
  // 1.5.1: blocks held at one line, each arriving over the one before while that is still held
  const large = rec.pins.map((p, i) => ({ p, i, from: p.box[1] - p.top })).filter((x) => !x.p.small).sort((a, b) => a.from - b.from)
  for (let i = 0; i < large.length;) {
    let j = i + 1
    while (j < large.length && Math.abs(large[j].p.top - large[i].p.top) <= 60 && Math.abs(large[j].p.box[0] - large[i].p.box[0]) < 60 && large[j].from > large[j - 1].from + 40 && large[j].from - large[j - 1].p.box[3] < large[j - 1].from + large[j - 1].p.hold - 40) j++
    if (j - i >= 2) for (let k = i; k < j; k++) pins[large[k].i].stack = { n: j - i, at: k - i + 1 }
    i = j
  }
  const early = (/** @type {any} */ r) => { const end = r.marks.find((/** @type {any} */ x) => !/^(ready|scroll)$/.test(x[1])); return end ? end[0] : Infinity }
  // what moved on the load and the way down, which both visits have
  const count = (/** @type {any} */ r) => new Set([...r.anims.filter((/** @type {any} */ a) => a.ms > 0 && a.line === 'time' && a.at <= early(r)).map((/** @type {any} */ a) => a.el), ...r.els.filter((/** @type {any} */ k) => k.s.filter((/** @type {any} */ x) => x[0] <= early(r)).length >= 4).map((/** @type {any} */ k) => k.i)]).size
  const fps = Math.round((raw.frames / raw.took) * 1000)
  const share = (/** @type {any} */ b) => (b && b.n ? b.seen / b.n : null)
  /** 1.5.1: what is held at the edges of the screen, and what it does on the way down and back @param {any} b */
  const barsOf = (b) => (!b?.top || !b.down ? [] : [...new Set([...Object.keys(b.top), ...Object.keys(b.down)])].filter((x) => /^(?:top|foot|left|right)(?: late)?$|^float \d+$/.test(x)).sort((x, y) => ORDER.indexOf(x.split(' ')[0]) - ORDER.indexOf(y.split(' ')[0])).slice(0, 10).flatMap((name) => {
    const edge = name.split(' ')[0]
    const t = b.top[name], d = b.down[name], u = b.up?.[name]
    if (name.endsWith(' late')) return [{ edge, says: 'sticks', height: Math.round(d?.h ?? 0), n: d?.n ?? 0 }]
    if (!d && !t) return []
    // counted at the last look, when everything that ever stood there was known
    const all = Math.max(t?.n ?? 0, d?.n ?? 0, u?.n ?? 0), at = [t, d, u].map((x) => (x ? x.seen / all : 0))
    const says = at[0] < 0.15 ? (at[1] >= 0.5 ? 'comes in' : null) : at[1] < 0.15 ? (at[2] >= at[0] * 0.6 ? 'leaves, comes back' : 'leaves') : at[1] <= at[0] * 0.7 ? 'partly leaves' : 'stays'
    return says ? [{ edge, says, height: Math.round(Math.max(t?.h ?? 0, d?.h ?? 0)), n: all }] : []
  }))
  const headerOf = (/** @type {any} */ h, /** @type {any} */ b) => {
    const was = h?.top, down = h?.down, up = h?.up
    if (!was) return null
    // 1.5.1: a header can stand where it is while all that is in it goes
    const [t, d, u] = [b?.top?.top, b?.down?.top, b?.up?.top].map(share), empty = (t ?? 0) > 0.5 && d !== null && d < 0.15
    const hides = !!down && was.seen && (!down.seen || empty) && !!(was.held || down.held || up?.held || (up?.seen && (up.y ?? 0) > was.h + 40))
    return { held: !!(down ?? was).held, hides, returns: !!down && hides && (empty && down.seen ? (u ?? 0) > 0.5 : !!up?.seen), height: [was.h, down?.h ?? was.h], ground: [was.ground, down?.ground ?? was.ground], line: !!down && down.shadow && !was.shadow, glass: !!down && down.blur && !was.blur }
  }
  // 1.5.1: something came in at the top and the page made room for it
  const pushed = (raw.pushes ?? []).filter((/** @type {any} */ p) => p.px > 0), first = pushed.find((/** @type {any} */ p) => p.t > 300), run = first ? pushed.filter((/** @type {any} */ p) => p.t >= first.t && p.t - first.t < 1500) : []
  const fills = run.length ? run[run.length - 1].h : 0
  const px0 = Math.round(run.reduce((/** @type {number} */ a, /** @type {any} */ p) => a + p.px, 0))
  return {
    v: 1, height: raw.height, fps, rough: fps < 30, stopped: rec.stopped, windowed: rec.windowed, cut: raw.cut.elements + raw.cut.animations > 0,
    load, reveals, hover, pointed: rec.pointed ?? [], covered: rec.covered ?? [], push: px0 >= 16 && px0 <= 260 && fills > 0 && fills <= px0 + 12 ? { at: Math.round(first.t), px: px0, ms: Math.round(run[run.length - 1].t - first.t) } : null, clocks: raw.clocks ?? 0,
    films: alike((raw.films ?? []).map((/** @type {any} */ f) => ({ what: 'film', section: sectionOf({ box: f.box, kind: '' }), loop: f.loop }))),
    bars: barsOf(rec.bars), phone: phone ? { header: headerOf(phone.header, phone.bars), bars: barsOf(phone.bars) } : null, opens: [...answers('open ').map((x) => ({ ...x, way: 'open' })), ...answers('close ').map((x) => ({ ...x, way: 'close' }))], tied: alike(tied).slice(0, 24), pins, loops: alike(loops).slice(0, 16),
    counts: raw.counts.map((/** @type {any} */ c) => ({ ms: c.ms, on: c.y > 0 ? 'scroll' : 'load' })).slice(0, 6),
    header: headerOf(rec.header, rec.bars),
    smooth: rec.smooth && rec.smooth.frames > 5 && rec.smooth.ms > 160 ? rec.smooth.ms : 0,
    follower: pointer.some((p) => p.k.fixed && p.far > 200), leans: pointer.filter((p) => !p.k.fixed && p.far <= 200).length,
    reduced: calm ? { moving: count(raw), calm: count(calm.raw), loops: alike(loops).length, says: !count(raw) ? null : count(calm.raw) <= Math.floor(count(raw) * 0.25) ? 'stands still' : count(calm.raw) <= count(raw) * 0.6 ? 'moves less' : 'moves as before' } : null,
  }
}

/** the size of the step between two looks, in what is seen @param {number[]} a @param {number[]} b */
const dist = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]) / SEEN[i], 0)
/** @template T @param {T[]} list @param {(x: T) => any} key @returns {Map<any, T[]>} */
function group(list, key) { const m = new Map(); for (const x of list) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]) } return m }
/** a headline's pieces: letters, words or lines @param {any[]} l */
const partsOf = (l) => { const n = median(l.map((m) => m.k.chars)); return n <= 1 ? 'letters' : n <= 14 ? 'words' : 'lines' }
/** the same thing on several elements, once with a count @param {any[]} list */
const alike = (list) => [...group(list, (x) => JSON.stringify([x.what, x.kind, x.section, x.by, x.axis, x.rate === null || x.rate === undefined ? x.rate : Math.round(x.rate * 20), x.speed && Math.round(x.speed / 5), x.ms, x.every, Object.keys(x.change ?? {}), x.props, x.alternate])).values()].map((l) => { const { up, ...x } = l[0]; void up; return { ...x, n: l.length } })
