// @ts-check
// loop 5 U9, U10 (R-12, R-13): what recurs in the motion of a website run's pages, as a few named patterns with their tokens. Pure but for
// reading each snap's motion.json. Whatever a file holds, only numbers and this file's own words come out.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NAMED, apart } from './ease.mjs'
import { answerLine, filmLine, loopLine, moveLine, pageLines, pinLine, sceneLine, stillLines, tiedLine } from './motion-text.mjs'

/** @typedef {{ key: string, family: string, line: string, seen: number, pages: number, values: Record<string, number>, ease: number[] | 'spring' | null }} Pattern */
const fin = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v)
const near = (/** @type {number} */ v, k = 100) => Math.round(v * k) / k
const objs = (/** @type {any} */ v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, 200) : [])
/** how many of a family are named; the rest are counted */
const MOST = /** @type {Record<string, number>} */ ({ load: 3, reveal: 3, marquee: 2, parallax: 2 })

/** @param {any} e @returns {number[] | 'spring' | null} */
const easeOf = (e) => (e === 'spring' ? 'spring' : Array.isArray(e) && e.length === 4 && e.every(fin) && e[0] >= 0 && e[0] <= 1 && e[2] >= 0 && e[2] <= 1 ? e.map((x) => near(x, 1000)) : null)
/** what a movement starts from (or, for a hover, ends at) @param {any} c @param {0 | 1} side */
function valuesOf(c, side) {
  /** @type {Record<string, number>} */
  const out = {}
  for (const k of ['opacity', 'x', 'y', 'scale', 'turn', 'blur', 'clip']) {
    const v = c && Object.hasOwn(c, k) ? c[k] : null
    if (Array.isArray(v) && fin(v[side]) && fin(v[1 - side]) && Math.abs(v[0] - v[1]) > 0.004) out[k] = near(v[side])
  }
  return out
}

/** the motion.json of a snap, or null @param {string} dir */
export function readMotionFile(dir) {
  const f = join(dir, 'motion.json')
  try { const m = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; return m && typeof m === 'object' && m.v === 1 ? m : null } catch { return null }
}

/** every movement of one page, by family @param {any} m */
function movesOf(m) {
  /** @type {{ family: string, line: string, seen: number, values: Record<string, number>, ease: any, of: any }[]} */
  const out = []
  const add = (/** @type {string} */ family, /** @type {any} */ g, /** @type {string} */ line, /** @type {Record<string, any>} */ values, seen = 1) => {
    const v = Object.fromEntries(Object.entries(values).filter(([, x]) => fin(x)))
    out.push({ family, line, seen: fin(g.n) ? Math.max(1, g.n) : seen, values: v, ease: easeOf(g.ease), of: g })
  }
  for (const [family, list] of /** @type {[string, any][]} */ ([['load', m.load], ['reveal', m.reveals]]))
    for (const g of objs(list)) if (fin(g.ms) && g.ms > 0) add(family, g, moveLine(g), { time: Math.round(g.ms), step: g.step ? Math.round(g.step) : undefined, ...valuesOf(g.change, 0) })
  for (const l of objs(m.loops)) {
    if (l.what === 'marquee') add('marquee', l, loopLine(l), { speed: near(l.speed, 10) })
    else if (/^(spin|pulse|slides)$/.test(l.what) && fin(l.ms) && Object.keys(valuesOf(l.change, 0)).length) add(l.what, l, loopLine(l), { time: Math.round(l.ms), every: fin(l.every) ? Math.round(l.every) : undefined, ...valuesOf(l.change, 0) })
  }
  for (const t of objs(m.tied)) add(fin(t.rate) && t.channel !== 'x' ? 'parallax' : 'scrub', t, tiedLine(t), fin(t.rate) && t.channel !== 'x' ? { rate: near(t.rate) } : valuesOf(t.change, 0))
  for (const p of objs(m.pins)) if (fin(p.hold)) if (p.stack && p.stack.at > 1) continue; else add('pin', p, pinLine(p), { hold: Math.round(p.hold) })
  for (const h of objs(m.hover)) {
    const on = /^(button|link|card|nav item|row)$/.test(h.on) ? h.on : 'button'
    const timed = objs(h.does).filter((x) => fin(x.ms) && x.ms > 0 && !x.spin && x.now !== true), d = timed.find((x) => x.part === 'itself') ?? timed[0]
    if (d && fin(d.ms) && d.ms > 0) add(`hover-${on.replace(' ', '-')}`, d, answerLine({ does: objs(h.does).filter((x) => !x.spin && x.now !== true) }, on), { time: Math.round(d.ms), ...valuesOf(d.change, 1) })
  }
  for (const o of objs(m.opens).filter((x) => x.way === 'open')) { const d = objs(o.does)[0]; if (d && fin(d.ms) && d.ms > 0) add(o.on === 'tab' ? 'tab' : 'open', d, answerLine(o, o.on === 'tab' ? 'a tab opens' : 'a part opens'), { time: Math.round(d.ms) }) }
  for (const c of objs(m.counts)) if (fin(c.ms)) add('count', c, `a number counts up over ${Math.round(c.ms)} ms`, { time: Math.round(c.ms) })
  return out
}
/** one pattern? @param {any} a @param {any} b */
function alike(a, b) {
  if (a.family !== b.family || (a.family === 'marquee' && (a.of.axis === 'y') !== (b.of.axis === 'y'))) return false
  const ks = new Set([...Object.keys(a.values), ...Object.keys(b.values)].filter((k) => k !== 'step'))
  for (const k of ks) {
    const x = a.values[k], y = b.values[k]
    if (!fin(x) || !fin(y)) return false
    const slack = k === 'time' || k === 'every' ? Math.max(40, Math.abs(x) * 0.12) : k === 'x' || k === 'y' || k === 'speed' || k === 'hold' ? Math.max(4, Math.abs(x) * 0.15) : 0.08 + Math.abs(x) * 0.1
    if (Math.abs(x - y) > slack) return false
  }
  return Array.isArray(a.ease) && Array.isArray(b.ease) ? apart(a.ease, b.ease) < 0.08 : a.ease === b.ease || !a.ease || !b.ease
}

/**
 * The site's motion: patterns, the commonest first in each family, each with a key its tokens and pieces are named by.
 * @param {{ dir: string, motion: any }[]} pages snaps with a motion.json; dir: the snap's folder name
 */
export function motionPatterns(pages) {
  /** @type {any[]} */
  const all = []
  for (const p of pages)
    for (const m of movesOf(p.motion)) {
      const same = all.find((x) => alike(x, m))
      if (same) { same.seen += m.seen; same.dirs.add(p.dir); same.of.add(m.of); continue }
      all.push({ ...m, dirs: new Set([p.dir]), of: Object.assign(new Set([m.of]), { axis: m.of.axis }) })
    }
  all.sort((a, b) => b.dirs.size - a.dirs.size || b.seen - a.seen)
  const count = /** @type {Record<string, number>} */ ({}), left = /** @type {Record<string, number>} */ ({})
  /** @type {Map<any, string>} */
  const keyOf = new Map()
  /** @type {Pattern[]} */
  const patterns = []
  for (const a of all) {
    const n = (count[a.family] = (count[a.family] ?? 0) + 1)
    if (n > (MOST[a.family] ?? 1)) { left[a.family] = (left[a.family] ?? 0) + 1; continue }
    const key = n > 1 ? `${a.family}-${n}` : a.family
    for (const g of a.of) keyOf.set(g, key)
    patterns.push({ key, family: a.family, line: a.line, seen: a.seen, pages: a.dirs.size, values: a.values, ease: a.ease, ...(a.family === 'marquee' && a.of.axis === 'y' ? { axis: 'y' } : {}) })
  }
  const order = ['load', 'reveal', 'parallax', 'scrub', 'pin', 'marquee', 'slides', 'spin', 'pulse', 'count', 'hover', 'open', 'tab']
  const at = (/** @type {Pattern} */ p) => order.indexOf(p.family.split('-')[0])
  patterns.sort((a, b) => at(a) - at(b))
  return { patterns, left, keyOf }
}

/** what moves in sections a to b of one page (0: outside every section), in lines @param {any} m @param {number} a @param {number} b @param {Map<any, string>} keyOf */
export function sectionMoves(m, a, b, keyOf) {
  const here = (/** @type {any} */ g) => { const s = fin(g.section) ? g.section : 0; return s >= a && s <= b }
  const name = (/** @type {any} */ g) => (keyOf.get(g) ? ` (${keyOf.get(g)})` : '')
  return [
    ...objs(m.load).filter(here).map((g) => `on load, ${fin(g.start) ? Math.round(g.start) : 0} ms in${name(g)}: ${moveLine(g)}`),
    ...objs(m.reveals).filter(here).map((g) => `on scroll${name(g)}: ${moveLine(g)}${fin(g.at) && g.at > 0.1 && g.at <= 1 ? ` · begins at ${near(g.at)} of the screen's height (data-motion-at)` : ''}`),
    ...objs(m.tied).filter(here).map((g) => `with the scroll${name(g)}: ${tiedLine(g)}`),
    ...objs(m.pins).filter(here).filter((g) => fin(g.hold)).map((g) => (g.stack || g.small ? `${pinLine(g)}${name(g)}` : `pinned${name(g)}: stays put while the page scrolls ${Math.round(g.hold)} px`)),
    ...objs(m.loops).filter(here).map((g) => `always${name(g)}: ${loopLine(g)}`),
    ...objs(m.films).filter(here).map((g) => `always: ${filmLine(g)}`),
  ].slice(0, 12)
}
/** 1.5.1: the page-wide lines a builder draws from: the header, the bars at the screen's edges, the phone's, a push from the top, a clock */
const WIDE = /^(?:header|bar at|one small thing|on a phone|\d+ ms after|a clock|\d+ numbers of a clock)/
/** 1.5.1: what the pointer changes without a time to it: at once, or a spin; and what was tried in vain @param {any} m */
const pointerLines = (m) => [...objs(m.hover).flatMap((h) => { const l = objs(h.does).filter((x) => x.spin || x.now === true); return l.length ? [`under the pointer, ${answerLine({ does: l }, /^(button|link|card|nav item|row)$/.test(h.on) ? h.on : 'button')}`] : [] }), ...stillLines(m).map((l) => `under the pointer, ${l}`)]
/** the header, the edges of the screen, the pointer and the drawn scenes of one page, in lines @param {any} m */
export const headerMoves = (m) => [...pageLines(m).filter((l) => WIDE.test(l)), ...pointerLines(m), ...objs(m.scenes).map(sceneLine)]

/** units of a token's value */
const UNIT = /** @type {Record<string, string>} */ ({ time: 'ms', step: 'ms', every: 'ms', x: 'px', y: 'px', blur: 'px', speed: 'px', hold: 'px', turn: 'deg', clip: '%' })
/** a spring has no cubic-bezier: this one passes its end once and comes back */
export const SPRING = [0.34, 1.56, 0.64, 1]
/** A pattern's tokens: [name, value], such as ["--taste-time-reveal", "600ms"]. @param {{ key: string, values: Record<string, any>, ease: any }} p @returns {[string, string][]} */
export function patternTokens(p) {
  const out = /** @type {[string, string][]} */ (Object.entries(p.values).filter(([, v]) => fin(v)).map(([k, v]) => [`--taste-${k}-${p.key}`, `${v}${UNIT[k] ?? ''}`]))
  const e = p.ease === 'spring' ? SPRING : p.ease
  if (Array.isArray(e)) { const name = Object.entries(NAMED).find(([, b]) => b.every((x, i) => x === e[i]))?.[0]; out.push([`--taste-ease-${p.key}`, name ?? `cubic-bezier(${e.join(', ')})`]) }
  return out
}

/** The `motion` part of the site digest, or null when no page was recorded. @param {{ dir: string, motion: any }[]} pages */
export function siteMotion(pages) {
  if (!pages.length) return null
  const { patterns, left } = motionPatterns(pages)
  const some = (/** @type {(m: any) => boolean} */ f) => pages.filter((p) => f(p.motion)).length
  const headers = pages.map((p) => p.motion.header).filter((h) => h && typeof h === 'object')
  const glides = pages.map((p) => p.motion.smooth).filter((v) => fin(v) && v > 0)
  return {
    recorded: pages.map((p) => p.dir), patterns, left,
    // 1.5.1: what no token can hold, once each, with the pages it was seen on
    also: [...pages.reduce((m, p) => { for (const l of new Set([...pageLines(p.motion).filter((x) => WIDE.test(x) && !x.startsWith('header:')), ...pointerLines(p.motion).filter((x) => !/not tried|could not reach/.test(x)), ...objs(p.motion.films).map(filmLine)])) m.set(l, (m.get(l) ?? 0) + 1); return m }, new Map())].map(([line, n]) => ({ line, pages: n })).slice(0, 30),
    header: headers.length ? { held: headers.some((h) => h.held === true), hides: headers.some((h) => h.hides === true), shrinks: headers.some((h) => Array.isArray(h.height) && fin(h.height[0]) && fin(h.height[1]) && Math.abs(h.height[0] - h.height[1]) > 3) } : null,
    glide: glides.length ? Math.round(glides.reduce((a, x) => a + x, 0) / glides.length) : 0,
    follower: some((m) => m.follower === true) > 0,
    calms: some((m) => /^(stands still|moves less)$/.test(m.reduced?.says)),
    ignores: some((m) => m.reduced?.says === 'moves as before'),
    rough: some((m) => m.rough === true),
  }
}

/** Its part of app-digest.md. @param {NonNullable<ReturnType<typeof siteMotion>>} m */
export function motionMarkdown(m) {
  const out = ['\n## Motion', `Recorded on ${m.recorded.length} page${m.recorded.length === 1 ? '' : 's'}; each page's own list is in blueprint.md, its strips in snaps/<n>/motion/.`]
  if (!m.patterns.length) out.push(m.also.length ? 'No movement with a time or a distance to measure was seen on these pages; what else was seen is below. The canvas adds no other motion.' : 'Nothing was seen to move on these pages: the canvas adds no motion.')
  else {
    out.push('Each pattern needs a piece that plays it (`data-motion-role="<key>"`, or its tokens in the piece\'s CSS), or a coverage.md line `motion <key> · skipped: <why>`.', '| key | what it does | seen | pages |', '| --- | --- | --- | --- |')
    for (const p of m.patterns) out.push(`| ${p.key} | ${p.line.replace(/\|/g, '\\|')} | ${p.seen} | ${p.pages} |`)
    const left = Object.entries(m.left)
    if (left.length) out.push(`Rarer ones, not named: ${left.map(([k, n]) => `${n} more ${k}`).join(', ')}.`)
    out.push('\nTokens, for the canvas\'s `:root`:', '```css', ...m.patterns.flatMap((p) => patternTokens(p).map(([k, v]) => `${k}: ${v};`)), '```')
  }
  const h = m.header
  if (h) out.push(`- Header: ${[h.held ? 'stays on screen' : 'scrolls away', h.hides && 'hides on the way down', h.shrinks && 'changes height'].filter(Boolean).join(', ')}`)
  out.push(`- Scrolling: ${m.glide ? `glides, about ${m.glide} ms after a turn of the wheel (offer it only with reduced motion off)` : 'the browser\'s own'}${m.follower ? '; something follows the cursor' : ''}`)
  out.push(`- Asked for reduced motion: ${m.calms ? `calms down on ${m.calms} page${m.calms === 1 ? '' : 's'}` : m.ignores ? 'the site ignores it; the canvas must not' : 'nothing to calm'}`)
  for (const a of m.also) out.push(`- ${a.line[0].toUpperCase()}${a.line.slice(1)}${m.recorded.length > 1 ? ` (${a.pages} of ${m.recorded.length} pages)` : ''}`)
  if (m.rough) out.push(`- ⚠ ${m.rough} page${m.rough === 1 ? '' : 's'} drew slowly: fitted values there are rough.`)
  return out
}
