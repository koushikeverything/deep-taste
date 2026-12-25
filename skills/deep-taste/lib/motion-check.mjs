// @ts-check
// loop 5 U11 (R-14): holds a canvas to the motion that was measured. Pure: the canvas's text and the digest's patterns in, problems out.
import { apart, parseEase } from './ease.mjs'
import { SPRING, patternTokens } from './motion-digest.mjs'

const KEY = /^(?:load|reveal|marquee|parallax|scrub|pin|spin|pulse|slides|count|open|tab|hover-(?:button|link|card|nav-item|row))(?:-[2-9])?$/
const PARTS = ['time', 'step', 'every', 'x', 'y', 'blur', 'speed', 'hold', 'turn', 'clip', 'opacity', 'scale', 'rate', 'ease']
const fin = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v)
/** a token's number, times in ms @param {string} v */
const numberOf = (v) => { const m = String(v).trim().match(/^(-?[\d.]+)(ms|s|px|deg|%)?$/); return m && Number.isFinite(+m[1]) ? +m[1] * (m[2] === 's' ? 1000 : 1) : null }
/** how far a value may be off @param {string} k @param {number} v */
const slack = (k, v) => (k === 'time' || k === 'every' ? Math.max(34, Math.abs(v) * 0.1) : k === 'step' ? 20 : k === 'speed' ? Math.max(1, Math.abs(v) * 0.05) : k === 'x' || k === 'y' || k === 'blur' ? 2 : k === 'hold' ? Math.abs(v) * 0.05 : k === 'turn' || k === 'clip' ? 3 : 0.03)

/** The digest's patterns, read again: only known keys and numbers. @param {any} motion @returns {{ key: string, values: Record<string, number>, ease: any, axis?: string }[] | null} null: no page was recorded */
export function loadPatterns(motion) {
  if (!motion || typeof motion !== 'object' || !Array.isArray(motion.patterns)) return null
  return motion.patterns.filter((/** @type {any} */ p) => KEY.test(String(p?.key))).slice(0, 40).map((/** @type {any} */ p) => ({
    key: String(p.key), values: Object.fromEntries(Object.entries(p.values ?? {}).filter(([k, v]) => PARTS.includes(k) && fin(v))),
    ease: p.ease === 'spring' ? 'spring' : Array.isArray(p.ease) && p.ease.length === 4 && p.ease.every(fin) ? p.ease : null, ...(p.axis === 'y' ? { axis: 'y' } : {}),
  }))
}

/**
 * 1.5.1: the pages nobody watched. A kind of page that showed signs of motion, with none of its kind recorded, is a problem until it is
 * recorded or coverage.md says why not; a run with no recording at all gets one warning.
 * @param {any} site the digest's site part @param {string} [coverage] @returns {{ problems: string[], warnings: string[] }}
 */
export function unrecordedChecks(site, coverage = '') {
  const list = (Array.isArray(site?.unrecorded) ? site.unrecorded : []).filter((/** @type {any} */ u) => /^[\w-]{1,80}$/.test(String(u?.snap)) && u.signs)
  if (!list.length) return { problems: [], warnings: [] }
  if (!site.motion) return { problems: [], warnings: ['No page of this run was recorded (`node explore.mjs motion <run>`), though pages showed signs of motion: the canvas cannot say how the site moves. Leave it so only when the user wants no motion.'] }
  const problems = /** @type {string[]} */ ([]), done = new Set()
  for (const u of list) {
    const type = /^[a-z][a-z0-9-]{0,39}$/.test(String(u.type)) ? String(u.type) : 'other'
    if ((type !== 'other' && ((Array.isArray(site.motionTypes) ? site.motionTypes : []).includes(type) || done.has(type))) || new RegExp(`^\\s*(?:[-*]\\s*)?motion\\s+${u.snap}\\s*·\\s*skipped:\\s*\\S`, 'im').test(coverage)) continue
    done.add(type)
    problems.push(`Page ${u.snap} (${type}) showed signs of motion (${String(u.signs).replace(/[^\w ,]/g, '').slice(0, 120)}) but was not recorded: go to it, run \`node explore.mjs motion <run>\` and merge again, or add “motion ${u.snap} · skipped: <why>” to coverage.md.`)
  }
  return { problems, warnings: [] }
}

/**
 * @param {{ html: string, coverage?: string, patterns: ReturnType<typeof loadPatterns>, vars: Map<string, string>, helper: boolean }} o
 * vars: the canvas's --taste-* tokens; helper: motion.js is beside the canvas
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function motionChecks({ html, coverage = '', patterns, vars, helper }) {
  /** @type {string[]} */
  const problems = [], warnings = /** @type {string[]} */ ([])
  if (!patterns) return { problems, warnings }
  const code = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
  // what a piece plays: in the templates, not in :root
  const pieces = [...code.matchAll(/<template\b[\s\S]*?<\/template>/g)].map((m) => m[0]).join('\n')
  const header = /<[a-z][^>]*\sdata-motion\s*=\s*["']?header\b/i.test(pieces)
  const roles = new Set([...pieces.matchAll(/<[a-z][^>]*\sdata-motion\s*=\s*["']?([a-z-]+)["']?[^>]*>/gi)].map((m) => m[0].match(/\sdata-motion-role\s*=\s*["']?([\w-]+)/i)?.[1] ?? m[1]).filter((r) => r !== 'header'))
  const known = new Map(patterns.map((p) => [p.key, p]))
  for (const p of patterns) {
    if (new RegExp(`^\\s*(?:[-*]\\s*)?motion\\s+${p.key}\\s*·\\s*skipped:\\s*\\S`, 'im').test(coverage)) continue
    const tokens = patternTokens(p)
    const played = roles.has(p.key) || tokens.some(([k]) => new RegExp(`var\\(\\s*${k}\\s*[,)]`).test(pieces))
    if (!played) { problems.push(`Motion ${p.key} was measured, but no piece plays it: draw it with data-motion-role="${p.key}" or with its tokens in the piece's CSS, or add “motion ${p.key} · skipped: <why>” to coverage.md.`); continue }
    if (/^marquee/.test(p.key) && roles.has(p.key)) {
      const tag = [...pieces.matchAll(/<[a-z][^>]*\sdata-motion\s*=\s*["']?marquee\b[^>]*>/gi)].map((m) => m[0]).find((t) => (t.match(/\sdata-motion-role\s*=\s*["']?([\w-]+)/i)?.[1] ?? 'marquee') === p.key) ?? ''
      if (/\sdata-motion-axis\s*=\s*["']?y\b/i.test(tag) !== (p.axis === 'y')) problems.push(`Motion ${p.key} runs ${p.axis === 'y' ? 'up or down on the site: add data-motion-axis="y"' : 'sideways on the site: take data-motion-axis="y" off'}.`)
    }
    for (const [name, want] of tokens) {
      const have = vars.get(name), k = name.slice('--taste-'.length).split('-')[0]
      if (have === undefined) { problems.push(`${name} is missing from :root: it was measured as ${want}.`); continue }
      if (k === 'ease') {
        const e = parseEase(have), w = p.ease === 'spring' ? SPRING : p.ease
        if (p.ease === 'spring') continue // no curve is a spring; any that passes its end will do
        if (!e) warnings.push(`${name} is not a cubic-bezier, so it was not compared (measured: ${want}).`)
        else if (apart(e, w) > 0.05) problems.push(`${name} is another curve than the site's: it was measured as ${want}.`)
        continue
      }
      const got = numberOf(have), v = /** @type {number} */ (p.values[k])
      if (got === null) problems.push(`${name} is not a plain value: it was measured as ${want}.`)
      else if (Math.abs(got - v) > slack(k, v)) problems.push(`${name} is ${Math.round(got * 100) / 100}, but was measured as ${want}.`)
    }
  }
  // motion the site does not have
  const strange = new Set([...roles].filter((r) => !known.has(r)))
  for (const k of vars.keys()) { const m = k.match(/^--taste-(time|step|every|speed|rate|ease)-(.+)$/); if (m && KEY.test(m[2]) && !known.has(m[2])) strange.add(m[2]) }
  for (const s of strange) problems.push(`The canvas has motion the recording did not find (${s.slice(0, 40)}): take it out, or use a key the digest names.`)
  const moves = /(?:^|[;{\s])(?:animation|transition)(?:-name|-duration|-property)?\s*:(?!\s*none)/.test(code) // motion.js stands still by itself
  if (!patterns.length && roles.size === 0 && /@keyframes/.test(pieces)) problems.push('Nothing on the site moves, but a piece has @keyframes: take the motion out.')
  if (moves && !/@media[^{]*prefers-reduced-motion/.test(code)) problems.push('No @media (prefers-reduced-motion) rule: add one to each piece that animates in CSS, so that it stands still at its end.')
  for (const [t] of code.matchAll(/<template\b[\s\S]*?<\/template>/g)) {
    // a rule in one piece does not reach another
    const id = (t.match(/\sid\s*=\s*["']?([\w-]{1,60})/) ?? [])[1] ?? 'a piece'
    if (!/(?:^|[;{\s])animation(?:-name)?\s*:(?!\s*none)/.test(t)) continue
    if (/@media[^{]*prefers-reduced-motion/.test(code) && !/@media[^{]*prefers-reduced-motion/.test(t)) problems.push(`${id}: it animates in CSS without a prefers-reduced-motion rule of its own.`)
    if (![...t.matchAll(/var\(\s*--taste-[a-z]+-([\w-]+)/g)].some((m) => known.has(m[1]))) warnings.push(`${id}: it plays an animation with no measured value in it (no token of a motion key, such as --taste-time-…): is this motion the site's?`)
  }
  if ((roles.size || header) && !(helper && /<script\b[^>]*\bsrc\s*=\s*["']?(?:\.\/)?motion\.js/i.test(code))) problems.push('Pieces use data-motion, but motion.js is not beside the canvas and loaded: copy it from the skill\'s canvas/ folder and put <script src="motion.js"></script> before canvas.js.')
  return { problems, warnings }
}
