// @ts-check
// Ships the canvas's fonts with it (R-09): `node measure.mjs fonts <taste/slug>`.
//
// For each family the canvas uses, the licence is looked up on Fontsource. An open licence
// (OFL-1.1, Apache-2.0, MIT) gets its woff2 downloaded into <taste>/fonts/ with a licence note,
// and a local @font-face in the canvas <head>; a Google Fonts <link> for it goes. A proprietary or
// unknown family is never downloaded: an open substitute is named for the header's Swaps: line.
// System faces (-apple-system, Segoe UI, SFMono-Regular…) need nothing.
//
// Fontsource, verified live 2026-12-14 (api.fontsource.org, cdn.jsdelivr.net):
// - GET https://api.fontsource.org/v1/fonts/<id> → { id, family, license: "OFL-1.1", variable: true,
//   weights: [100…900], npmVersion, source, variants: { "400": { normal: { latin: { url: { woff2 } } } } } };
//   an unknown id → 404 { status: 404, error: "Not Found. Font does not exist." }.
// - The variable file: https://cdn.jsdelivr.net/fontsource/fonts/<id>:vf@<npmVersion>/latin-wght-normal.woff2.
//
// S12, in code (allowedUrl, get, fontsDir, writeInside): only https://api.fontsource.org/ and
// https://cdn.jsdelivr.net/fontsource/ are fetched; a redirect is never followed to another host;
// files are written only inside <taste>/fonts/, never through a symlink; 10 MB a file at most.
// DEEP_TASTE_FONTSOURCE_BASE (tests only) points both at http://127.0.0.1:<port> and nothing else.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { canvasRules, decls, resolver } from './audit.mjs'
import { evaluate, withPage } from './chrome.mjs'
import { clean, quote } from './digest-format.mjs'
import { cutsOf } from './page.mjs'
import { readTasteVars } from './tokens.mjs'

// CSS generic families and keywords, then platform UI and core faces. Lowercase, quotes removed.
const SYSTEM = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'math', 'emoji', 'fangsong', 'system-ui',
  'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'inherit', 'initial', 'unset', 'revert',
  '-apple-system', 'blinkmacsystemfont', 'sf pro', 'sf pro text', 'sf pro display', 'sf pro rounded', 'sf mono',
  'sfmono-regular', 'sf compact', 'sf compact text', 'sf compact display', 'new york', '.applesystemuifont',
  'segoe ui', 'segoe ui variable', 'segoe ui variable text', 'segoe ui variable display', 'segoe ui variable small',
  'segoe ui semibold', 'segoe ui light', 'segoe ui emoji', 'segoe ui symbol', 'segoe ui historic',
  'helvetica', 'helvetica neue', 'arial', 'menlo', 'monaco', 'consolas', 'courier', 'courier new',
  'lucida grande', 'lucida console', 'lucida sans unicode', 'liberation sans', 'liberation serif', 'liberation mono',
  'dejavu sans', 'dejavu serif', 'dejavu sans mono', 'ubuntu', 'ubuntu mono', 'cantarell', 'oxygen', 'oxygen sans',
  'noto color emoji', 'apple color emoji', 'twemoji mozilla', 'android emoji', 'times', 'times new roman', 'georgia',
  'verdana', 'tahoma', 'trebuchet ms', 'geneva', 'droid sans', 'droid sans mono', 'pingfang sc', 'pingfang tc', 'impact', 'haettenschweiler', 'arial narrow', 'arial black', 'franklin gothic medium',
  'hiragino sans', 'hiragino kaku gothic pro', 'yu gothic', 'meiryo', 'microsoft yahei', 'malgun gothic',
])

/** A family name without quotes. @param {string} f */
export const bare = (f) => f.trim().replace(/^["']|["']$/g, '').trim()

/** True for a generic family or a face the operating system ships. @param {string} family */
export const isSystemFont = (family) => SYSTEM.has(bare(family).toLowerCase())

/** The families of a font-family value, in order, quotes removed. @param {string} v */
export const stack = (v) => v.split(',').map(bare).filter(Boolean)

// Names products ship that Fontsource lists under another (bench Vercel #11, GitHub #2)
const ALIAS = new Map([['geistsans', 'Geist'], ['geistmono', 'Geist Mono'], ['mona sans vf', 'Mona Sans'], ['jetbrainsmono', 'JetBrains Mono'], ['inter variable', 'Inter'], ['intervariable', 'Inter']])

// what a site adds to a family's name for the job it does ("interHeading")
const ROLE = /\s(VF|Variable|Var|Text|Display|Heading|Headings|Headline|Title|Body)$/i

/**
 * Names to try on Fontsource, best first: the alias, the name itself, then without a trailing
 * VF / Variable / Text / Display, then a CamelCase "Sans" suffix that only repeats the family
 * ("GeistSans" → "Geist"). The first that Fontsource knows wins, so "Playfair Display" stays itself.
 * @param {string} family
 */
export function candidates(family) {
  // next/font's own names: "__Inter_d65c78" (and its "__Inter_Fallback_d65c78")
  const name = bare(family).replace(/^__(.+?)(?:_Fallback)?_[0-9a-f]{6}$/, (_, n) => n.replace(/_/g, ' '))
  const out = []
  const add = (n) => { n = n.replace(/\s+/g, ' ').trim(); if (n && !out.includes(n)) out.push(n) }
  if (ALIAS.has(name.toLowerCase())) add(ALIAS.get(name.toLowerCase()))
  add(name)
  const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2')
  let n = spaced
  while (ROLE.test(n)) { n = n.replace(ROLE, ''); add(n) }
  if (spaced !== name && /\sSans$/.test(n)) add(n.replace(/\sSans$/, ''))
  return out.length ? out : [bare(family)] // never none: a page can name a font "____abcdef"
}

/** A Fontsource id: kebab-case ASCII ("Söhne" → "sohne"), or null. @param {string} name */
export const fontId = (name) => {
  const id = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return /^[a-z0-9-]{1,80}$/.test(id) ? id : null
}

// Open substitutes for faces that are not open (named in Swaps:, never downloaded)
const SUBSTITUTE = {
  sohne: 'Inter Tight', 'sohne mono': 'JetBrains Mono', circular: 'DM Sans', 'circular std': 'DM Sans', 'gt walsheim': 'DM Sans',
  graphik: 'Inter', 'helvetica now': 'Inter', 'neue haas grotesk': 'Inter', 'neue haas unica': 'Inter', 'figma sans': 'Inter',
  'figma mono': 'Source Code Pro', 'gt america': 'Inter', aeonik: 'Manrope', 'founders grotesk': 'Inter Tight', calibre: 'Inter',
  akkurat: 'Inter', apercu: 'DM Sans', 'untitled sans': 'Inter', 'suisse intl': 'Inter', 'abc diatype': 'Inter', 'abc favorit': 'Space Grotesk',
  tiempos: 'Source Serif 4', 'tiempos text': 'Source Serif 4', 'tiempos headline': 'Source Serif 4', 'gt sectra': 'Source Serif 4',
  canela: 'Playfair Display', freight: 'Source Serif 4', 'berkeley mono': 'JetBrains Mono', 'operator mono': 'JetBrains Mono',
  'cerebri sans': 'Inter', 'proxima nova': 'Montserrat', avenir: 'Nunito Sans', 'avenir next': 'Nunito Sans', futura: 'Jost',
  gotham: 'Montserrat', 'sf pro': 'Inter', 'segoe ui': 'Inter', 'ubuntu sans': 'Ubuntu Sans',
}

/** An open substitute for a family that can't be shipped, and whether it came from the generic family. @param {string} family @param {string[]} rest */
export function substitute(family, rest) {
  const k = bare(family).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (Object.hasOwn(SUBSTITUTE, k)) return { name: SUBSTITUTE[k], guessed: false }
  const generic = rest.map((f) => f.toLowerCase()).find((f) => SYSTEM.has(f) && /mono|serif|sans/.test(f)) ?? ''
  return { name: /mono/.test(generic) ? 'JetBrains Mono' : /^(ui-)?serif$/.test(generic) ? 'Source Serif 4' : 'Inter', guessed: true }
}

/** a table family's shape at a CSS weight, between its 400 and 700 (or its one weight) @param {any} at @param {number} weight */
export const shapeAt = (at, weight) => {
  const r = at[400], b = at[700], part = b ? Math.min(1.4, Math.max(-0.6, (weight - 400) / 300)) : 0
  const f = /** @type {any} */ ({ mono: r.mono })
  for (const k of ['lower', 'upper', 'digits', 'x', 'cap', 'stem', 'thin', 'serif']) f[k] = r[k] + (b ? (b[k] - r[k]) * part : 0)
  return f
}
/** strokes this much apart (%) read as another weight */
const HEAVY = 12
const apart = (/** @type {number} */ a, /** @type {number} */ b) => Math.round((a / b - 1) * 100)

/**
 * 1.4.2 (A-09): the open family whose letters are built most like a measured face (page/faces.js), out of
 * facetable.json: mono with mono, serif with serif, then letter widths, x-height, stroke weight and contrast.
 * 1.4.3: a face can draw far heavier or lighter than its CSS weight says: each family is tried at the weight whose strokes
 * match, given back as weight. A face without small letters (they are its capitals) is compared by its capitals alone.
 * wider: how much its lowercase (its capitals, for such a face) runs wider (or, negative, narrower), in %; stroke: how much heavier its strokes are, in %.
 * @param {any} m the measured shape @param {number} weight @param {Record<string, any>} [table]
 * @returns {{ name: string, wider: number, weight: number, stroke: number, capitals: boolean, next: string[] } | null}
 */
export function closestFace(m, weight, table = faceTable()) {
  if (!m || !['lower', 'upper', 'digits', 'x', 'stem'].every((k) => Number.isFinite(m[k]) && m[k] > 0)) return null
  const capitals = !m.mono && m.cap > 0 && Math.abs(m.lower / m.upper - 1) < 0.02 && m.x / m.cap > 0.96
  // 1.4.4: with letter proportions measured, they say more of a face than its strokes, which `fonts` sets to match
  const formed = !capitals && !m.mono && Array.isArray(m.form)
  const KEYS = /** @type {Record<string, number>} */ (capitals ? { upper: 4, digits: 1, cap: 2, stem: 2 } : { lower: 3, upper: 2, digits: 1, x: 2, stem: formed ? 1 : 2 })
  const contrast = (/** @type {any} */ f) => (f.stem ? Math.min(1.2, f.thin / f.stem) : 1)
  const rows = []
  for (const [name, at] of Object.entries(table)) {
    // its own weight, unless the strokes are then clearly off: the weight, in hundreds, that brings them nearest
    // of those its file has: Besley starts at 400, whatever its shape would be at 300
    const has = /** @type {number[]} */ (at.wght ?? [300, 400, 500, 600, 700, 800]).filter((w) => w >= 300 && w <= 800)
    let set = has.length ? Math.min(Math.max(weight, Math.min(...has)), Math.max(...has)) : weight, f = shapeAt(at, set)
    if (at[700] && Math.abs(apart(f.stem, m.stem)) > HEAVY) {
      for (const w of has) { const g = shapeAt(at, w); if (Math.abs(g.stem - m.stem) < Math.abs(f.stem - m.stem)) { f = g; set = w } }
    }
    if (f.mono !== !!m.mono || (!f.mono && f.serif > 130 !== m.serif > 130)) continue
    let far = Math.abs(contrast(f) - contrast(m)) * 0.6
    for (const [k, w] of Object.entries(KEYS)) far += (Math.abs(f[k] - m[k]) / m[k]) * w
    if (formed) far += Array.isArray(at[400].form) ? Math.sqrt(m.form.reduce((/** @type {number} */ s, /** @type {number} */ v, /** @type {number} */ i) => s + ((v - at[400].form[i]) / 100) ** 2, 0) / m.form.length) * 4 : 0.4
    rows.push({ far, name, wider: capitals ? apart(f.upper, m.upper) : apart(f.lower, m.lower), weight: set, stroke: apart(f.stem, m.stem) })
  }
  rows.sort((a, b) => a.far - b.far)
  if (!rows.length) return null
  const { far: _, ...best } = rows[0]
  return { ...best, capitals, next: rows.slice(1, 3).map((r) => r.name) }
}

/** @typedef {{ weight: number, stem: number, run: number, caps: number }} Cut one weight of a face as drawn (page/faces.js) */
/** @typedef {{ weight: number, set: number, stroke: number, track: number, caps: number }} Fit a site's weight, the stand-in's own weight that matches it, how much heavier (%) its strokes still are, and what to add to the letter-spacing (em) */
/**
 * 1.4.4 (A-09): which weight of a stand-in draws as heavy as the site's face does at each weight it uses. A site's "400" can
 * be a light cut: at the same number the stand-in's text came out bolder and tighter on every page. Pure.
 * @param {Cut[]} site the closed face, by weight @param {Cut[]} own the stand-in at the weights it has @param {boolean} variable any weight between them can be set
 * @returns {Fit[]} by weight, lightest first
 */
export function fitWeights(site, own, variable) {
  const at = [...own].filter((c) => c.stem > 0).sort((a, b) => a.weight - b.weight)
  if (!at.length) return []
  return [...site].sort((a, b) => a.weight - b.weight).map((s) => {
    let best = at.reduce((a, b) => (Math.abs(b.stem - s.stem) < Math.abs(a.stem - s.stem) ? b : a))
    if (variable) for (let i = 1; i < at.length; i++) {
      const [a, b] = [at[i - 1], at[i]]
      if (a.stem === b.stem || s.stem < Math.min(a.stem, b.stem) || s.stem > Math.max(a.stem, b.stem)) continue
      const part = (s.stem - a.stem) / (b.stem - a.stem), mix = (/** @type {'weight' | 'stem' | 'run' | 'caps'} */ k) => a[k] + (b[k] - a[k]) * part
      best = { weight: Math.round(mix('weight')), stem: s.stem, run: mix('run'), caps: mix('caps') }
      break
    }
    const em = (/** @type {number} */ v) => Math.round(v) / 1000
    return { weight: s.weight, set: best.weight, stroke: apart(best.stem, s.stem), track: em(s.run - best.run), caps: em(s.caps - best.caps) }
  })
}

/**
 * 1.4.4: the hundreds the site did not show, between those it did, so that a piece which sets one gets a drawn weight, not a browser's
 * fake bold. Pure. @param {Fit[]} fits @param {number[]} own the stand-in's weights @param {boolean} variable @returns {{ weight: number, set: number }[]}
 */
export function between(fits, own, variable) {
  const at = [...fits].sort((a, b) => a.weight - b.weight), lo = Math.min(...own), hi = Math.max(...own)
  const out = []
  for (let w = 100; at.length && w <= 900; w += 100) {
    if (at.some((f) => f.weight === w)) continue
    const after = at.findIndex((f) => f.weight > w), a = after < 0 ? at[at.length - 1] : at[after - 1], b = after < 0 ? undefined : at[after]
    // past the last one measured, a hundred stays a hundred
    const set = a && b ? a.set + ((b.set - a.set) * (w - a.weight)) / (b.weight - a.weight) : a ? a.set + w - a.weight : /** @type {Fit} */ (b).set + w - /** @type {Fit} */ (b).weight
    const held = Math.round(Math.min(hi, Math.max(lo, set)))
    out.push({ weight: w, set: variable ? held : own.reduce((x, y) => (Math.abs(y - held) < Math.abs(x - held) ? y : x)) })
  }
  return out
}

/** A digest's faces, held to what page/faces.js measures: a run's file can be edited, and its numbers go into the canvas. @param {any} list @returns {any[]} */
export function facesOf(list) {
  const num = (/** @type {any} */ v, max = 5000) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : null)
  const weight = (/** @type {any} */ v) => { const w = num(v, 1000); return w && w >= 1 ? Math.round(w) : null }
  return (Array.isArray(list) ? list : []).slice(0, 12).flatMap((x) => {
    if (typeof x?.family !== 'string') return []
    const family = clean(x.family, 80)
    if (!squash(family)) return []
    const keys = ['lower', 'upper', 'digits', 'x', 'cap', 'stem', 'thin', 'serif']
    const m = keys.every((k) => num(x.m?.[k])) ? { ...Object.fromEntries(keys.map((k) => [k, x.m[k]])), mono: x.m.mono === true, ...(Array.isArray(x.m.form) && x.m.form.length === 32 && x.m.form.every((/** @type {any} */ v) => num(v)) ? { form: x.m.form } : {}) } : null
    /** @type {Map<number, any>} */
    const cuts = new Map()
    for (const c of (Array.isArray(x.weights) ? x.weights : []).slice(0, 9)) { const w = weight(c?.weight); if (w && num(c.stem) && num(c.run) && num(c.caps) && !cuts.has(w)) cuts.set(w, { weight: w, chars: num(c.chars, 1e9) ?? 0, stem: c.stem, run: c.run, caps: c.caps }) }
    return [{ family, weight: weight(x.weight) ?? 400, italic: x.italic === true, opsz: x.opsz === true, m, weights: [...cuts.values()] }]
  })
}

/** The weights a font file (or one file per weight) draws at, measured on a blank page of our own. @param {{ body: Buffer, weight: string }[]} files @returns {Promise<Cut[]>} */
async function cutsIn(files) {
  const ranged = files.length === 1 && /^\d+ \d+$/.test(files[0].weight)
  const [lo, hi] = ranged ? files[0].weight.split(' ').map(Number) : [0, 0]
  /** @type {[string, number][]} */
  const at = ranged ? Array.from({ length: Math.floor((hi - lo) / 50) + 1 }, (_, i) => ['F0', lo + i * 50]) : files.map((f, i) => [`F${i}`, +f.weight])
  return withPage(async (/** @type {any} */ send) => {
    for (const [i, f] of files.entries()) await evaluate(send, `new FontFace('F${i}', 'url(data:font/woff2;base64,${f.body.toString('base64')})', { weight: '${f.weight}' }).load().then((f) => { document.fonts.add(f); return 1 })`)
    return evaluate(send, cutsOf(at))
  })
}

/** a name's letters and digits alone @param {string} s */
const squash = (s) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/** What the canvas's Swaps line puts in a family's place, or ''. @param {string} html @param {string} family as the site calls it */
export function swapTo(html, family) {
  const text = ([...html.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]).find((t) => /Rules:/.test(t)) ?? '').split(/^[ \t]*Swaps:/m)[1]?.split(/\n[ \t]*[A-Z][A-Za-z]+:/)[0] ?? ''
  // a site's "GTUltra" or "__GTUltra_a1b2c3" is the canvas's "GT Ultra"; an entry can name several
  const names = candidates(family).map(squash).filter(Boolean)
  for (const [, from, to] of text.matchAll(/([^;→]{1,80})→\s*["']?([^:;,("'\n→]{2,60})/g)) {
    const said = from.split(/,|&|\+|\sand\s|\//).map(squash)
    if (names.some((n) => said.some((x) => x === n || (n.length >= 4 && x.endsWith(n))))) return to.split(/\s(?:set|at|for|as|because|since|is|with|—|–|-)\s/)[0].trim()
  }
  return ''
}

/**
 * 1.4.3: the stand-in a canvas already names for a family, when its strokes are clearly off the measured face's: what to say, else ''.
 * @param {string} html @param {string} family @param {{ m: any, weight: number }} face @param {{ name: string, weight: number }} near @param {Record<string, any>} [table]
 */
export function swapTooHeavy(html, family, face, near, table = faceTable()) {
  const fold = (/** @type {string} */ s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const text = fold(([...html.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]).find((t) => /Rules:/.test(t)) ?? '').split(/^[ \t]*Swaps:/m)[1] ?? '')
  const from = text.indexOf(fold(family))
  if (from < 0) return ''
  const to = /^[^→;\n]{0,40}→\s*["']?([^:;,("'\n]{2,40})/.exec(text.slice(from + family.length))?.[1].trim() ?? ''
  const name = Object.keys(table).filter((n) => to.startsWith(n.toLowerCase())).sort((a, b) => b.length - a.length)[0]
  if (!name || name === near.name) return ''
  // the weight the entry itself sets, when it says one
  const at = +(/^[^;\n]*?\bweight (\d{3})\b/.exec(text.slice(from))?.[1] ?? face.weight)
  const off = apart(shapeAt(table[name], at).stem, face.m.stem)
  if (Math.abs(off) <= HEAVY) return ''
  return `⚠ Swaps sets ${name} for ${family}: at weight ${at} its strokes are ${Math.abs(off)}% ${off > 0 ? 'heavier' : 'lighter'} than the site's, so all its text looks ${off > 0 ? 'bolder' : 'thinner'}. Use ${near.name}${near.weight !== face.weight ? ` at weight ${near.weight}` : ''}, or set ${name} at a ${off > 0 ? 'lighter' : 'heavier'} weight and say so in Swaps ("set at weight 300").`
}
export const faceTable = () => JSON.parse(readFileSync(new URL('./facetable.json', import.meta.url), 'utf8'))

const OPEN = [/^OFL-1\.1(-(RFN|no-RFN))?$/i, /^Apache-2\.0$/i, /^MIT$/i]
/** The licence as one of OFL-1.1, Apache-2.0 or MIT, or null. @param {unknown} l */
export const openLicence = (l) => {
  const s = String(l ?? '').trim()
  if (OPEN[0].test(s) || /^SIL Open Font License,? (Version )?1\.1$/i.test(s)) return 'OFL-1.1'
  if (OPEN[1].test(s) || /^Apache License,? Version 2\.0$/i.test(s)) return 'Apache-2.0'
  if (OPEN[2].test(s)) return 'MIT'
  return null
}

const MAX = 10 * 1024 * 1024

/** The two bases, or the test fixture's. Throws when the override is anything but http://127.0.0.1:<port>. */
export function bases() {
  const o = process.env.DEEP_TASTE_FONTSOURCE_BASE
  if (o === undefined || o === '') return { api: 'https://api.fontsource.org/', cdn: 'https://cdn.jsdelivr.net/fontsource/' }
  let u = null
  try { u = new URL(o) } catch {}
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(o) || !u || u.hostname !== '127.0.0.1' || u.username || u.password) throw new Error(`DEEP_TASTE_FONTSOURCE_BASE=${o} refused: it is for tests only and must be http://127.0.0.1:<port>. Unset it to use Fontsource.`)
  const b = o.replace(/\/$/, '')
  return { api: b + '/api/', cdn: b + '/fontsource/' }
}

/** S12: a URL under one of the two bases (same origin, path inside the base, no credentials). @param {string | URL} url @param {{ api: string, cdn: string }} b */
export function allowedUrl(url, b) {
  let u
  try { u = new URL(String(url)) } catch { return false }
  if (u.username || u.password) return false
  return [b.api, b.cdn].some((base) => { const x = new URL(base); return u.origin === x.origin && u.pathname.startsWith(x.pathname) })
}

/**
 * GET within the bounds: allowed URL, redirects followed only to allowed URLs (at most 3), 10 MB.
 * @param {string} url @param {{ api: string, cdn: string }} b
 * @returns {Promise<{ status: number, body: Buffer, type: string }>}
 */
export async function get(url, b) {
  let at = url
  for (let hop = 0; hop < 4; hop++) {
    if (!allowedUrl(at, b)) throw new Error(`Refused ${at}: fonts come only from ${b.api} and ${b.cdn}.`)
    const res = await fetch(at, { redirect: 'manual', signal: AbortSignal.timeout(30_000), headers: { accept: '*/*' } })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      const next = loc ? new URL(loc, at).href : ''
      if (!next || !allowedUrl(next, b)) throw new Error(`Refused a redirect from ${at} to ${next || '(nowhere)'}: fonts come only from ${b.api} and ${b.cdn}.`)
      at = next
      continue
    }
    if (+(res.headers.get('content-length') ?? 0) > MAX) throw new Error(`${at} is larger than 10 MB; not downloaded.`)
    const chunks = []
    let size = 0
    if (res.body) {
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX) { await reader.cancel(); throw new Error(`${at} is larger than 10 MB; not downloaded.`) }
        chunks.push(Buffer.from(value))
      }
    }
    return { status: res.status, body: Buffer.concat(chunks), type: res.headers.get('content-type') ?? '' }
  }
  throw new Error(`Too many redirects from ${url}.`)
}

/** S12: <taste>/fonts, created if missing, refused if it is a symlink or leads outside the folder. @param {string} taste */
export function fontsDir(taste) {
  const dir = join(taste, 'fonts')
  const st = lstatSync(dir, { throwIfNoEntry: false })
  if (st?.isSymbolicLink()) throw new Error(`${dir} is a symbolic link; refusing to write fonts through it. Make it a plain folder.`)
  if (st && !st.isDirectory()) throw new Error(`${dir} exists and is not a folder; refusing to write fonts there.`)
  if (!st) mkdirSync(dir)
  if (realpathSync(dir) !== join(realpathSync(taste), 'fonts')) throw new Error(`${dir} leads outside ${taste}; refusing to write fonts there.`)
  return dir
}

/** S12: writes name inside dir only, never through a symlink. @param {string} dir @param {string} name @param {Buffer | string} data */
export function writeInside(dir, name, data) {
  const p = resolve(dir, name)
  if (dirname(p) !== resolve(dir) || basename(p) !== name || name.startsWith('.')) throw new Error(`Refused to write ${name}: fonts go straight into ${dir}.`)
  if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${p} is a symbolic link; refusing to write through it.`)
  if (Buffer.byteLength(data) > MAX) throw new Error(`${name} is larger than 10 MB; not written.`)
  writeFileSync(p, data)
  return p
}

/** 1.5.1: the family list of a `font` shorthand: what follows the size (a length, or a function such as clamp()) and its line height @param {string} v */
export function familyOf(v) {
  // parts of the value, split at spaces outside brackets and quotes; a slash stands alone
  const parts = v.match(/\/|(?:[^\s/("']+|\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)|"[^"]*"|'[^']*')+/g) ?? []
  const at = parts.findIndex((p) => /^(?:clamp|calc|min|max)\(|^[\d.]+(?:px|r?em|%|pt|v[wh]|cq[iw])$/i.test(p))
  if (at < 0) return null
  return parts.slice(parts[at + 1] === '/' ? at + 3 : at + 1).join(' ').trim() || null
}

/** Font stacks the canvas uses: --taste-* font values, font-family and font declarations. @param {string} html */
export function usedStacks(html) {
  const rules = canvasRules(html)
  const res = resolver(rules)
  const stacks = []
  const { light, dark } = readTasteVars(html)
  // a --taste-* value named like a font, or a list with a generic family in it (not a colour, size or function)
  for (const [k, v] of [...light, ...dark]) if ((/font|sans|serif|mono|display|heading|body|family/.test(k) || stack(v).some(isSystemFont)) && !/^[-\d.#]|\(/.test(v.trim()) || /^-apple-system/.test(v.trim())) stacks.push(res(v))
  for (const r of rules) for (const [p, v] of decls(r.body)) {
    if (p === 'font-family') stacks.push(res(v))
    else if (p === 'font') { const f = familyOf(res(v)); if (f) stacks.push(f) }
  }
  return [...new Set(stacks.map((s) => s.trim()).filter((s) => s && !/var\(/.test(s)))]
}

/** The families to ship: each stack's leading families, up to the first system face. @param {string[]} stacks */
export function families(stacks) {
  /** @type {Map<string, { names: Set<string>, rest: string[], first: boolean }>} first: some stack starts with it */
  const out = new Map()
  const system = new Set()
  for (const s of stacks) {
    const fams = stack(s)
    if (!fams.length) continue
    if (isSystemFont(fams[0])) { system.add(fams[0]); continue }
    const cut = fams.findIndex(isSystemFont)
    const lead = cut < 0 ? fams : fams.slice(0, cut)
    for (const [i, f] of lead.entries()) {
      const key = candidates(f)[0].toLowerCase()
      const e = out.get(key) ?? { names: new Set(), rest: fams.slice(cut < 0 ? fams.length : cut), first: false }
      e.names.add(f)
      e.first ||= !i
      out.set(key, e)
    }
  }
  return { ship: out, system: [...system] }
}

/** Google Fonts family names in a css2 / css href. @param {string} href */
const googleFamilies = (href) => [...href.matchAll(/[?&]family=([^&:]+)/g)].map((m) => decodeURIComponent(m[1].replace(/\+/g, ' ')).trim())

/**
 * The canvas with its local @font-face block (replacing an earlier one), before the <style> that
 * holds its :root values, and Google Fonts <link>s for the shipped families removed.
 * @param {string} html @param {string[]} faces @param {string[]} shipped lowercase names
 */
export function wire(html, faces, shipped) {
  const [head, ...restParts] = html.split(/(?=<\/head>)/i)
  let h = head.replace(/\n?<style data-taste-fonts>[\s\S]*?<\/style>/, '')
  const removed = []
  h = h.replace(/<link\b[^>]*>\n?/gi, (tag) => {
    const href = (tag.match(/\shref\s*=\s*["']([^"']+)["']/i) ?? [])[1] ?? ''
    if (!/^https:\/\/fonts\.googleapis\.com\/css2?\?/i.test(href)) return tag
    const fams = googleFamilies(href)
    const keep = fams.filter((f) => !shipped.includes(f.toLowerCase()))
    if (keep.length === fams.length) return tag
    removed.push(...fams.filter((f) => !keep.includes(f)))
    if (!keep.length) return ''
    const u = new URL(href.replace(/&amp;/g, '&'))
    const params = [...u.searchParams].filter(([k, v]) => k !== 'family' || keep.includes(v.split(':')[0].trim()))
    return tag.replace(href, u.origin + u.pathname + '?' + params.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%20/g, '+').replace(/%3A/gi, ':').replace(/%40/g, '@').replace(/%3B/gi, ';').replace(/%2C/gi, ',')}`).join('&'))
  })
  if (!/fonts\.googleapis\.com\/css/i.test(h)) h = h.replace(/<link\b[^>]*rel\s*=\s*["']preconnect["'][^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\n?/gi, '').replace(/<link\b[^>]*fonts\.(googleapis|gstatic)\.com[^>]*rel\s*=\s*["']preconnect["'][^>]*>\n?/gi, '')
  if (faces.length) {
    const block = `<style data-taste-fonts>\n  /* Open-licence fonts shipped beside the canvas by \`M fonts\`; licences in fonts/. */\n${faces.map((f) => '  ' + f).join('\n')}\n</style>\n`
    const styles = [...h.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)]
    const at = styles.find((m) => /--taste-|:root/.test(m[0]))?.index ?? h.length
    h = h.slice(0, at) + block + h.slice(at)
  }
  return { html: h + restParts.join(''), removed }
}

/**
 * Adds "<family> → <substitute>: …" to the header's Swaps: line unless the family is named there.
 * Only when there is exactly one header with one Swaps: line; otherwise null (the agent edits it).
 * @param {string} html @param {string} family @param {string} entry
 * @returns {{ html: string, changed: boolean } | null}
 */
export function addSwap(html, family, entry) {
  const at = html.search(/<body\b/i)
  if (at < 0) return null
  const body = html.slice(at)
  const c = [...body.matchAll(/<!--([\s\S]*?)-->/g)].filter((m) => /Rules:/.test(m[1]))
  if (c.length !== 1) return null
  const text = c[0][1]
  const lines = [...text.matchAll(/^([ \t]*Swaps:[ \t]*)(.*)$/gm)]
  if (lines.length !== 1) return null
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const field = text.slice(lines[0].index).split(/\n[ \t]*[A-Z][A-Za-z]+:/)[0]
  if (fold(field).includes(fold(family)) || (squash(family).length >= 4 && squash(field).includes(squash(family)))) return { html, changed: false }
  const [whole, label, value] = lines[0]
  const next = label + (/^none\.?$/i.test(value.trim()) || !value.trim() ? entry : value.replace(/\s+$/, '') + '; ' + entry)
  const newText = text.slice(0, lines[0].index) + next + text.slice(lines[0].index + whole.length)
  const start = at + c[0].index + 4
  return { html: html.slice(0, start) + newText + html.slice(start + text.length), changed: true }
}

/** a family's name with nothing in it that could end a comment or a tag @param {string} s */
const plainName = (s) => clean(s, 60).replace(/[^\p{L}\p{M}\p{N} ._+&'-]/gu, '').replace(/--+/g, '-').trim()
/** a letter-spacing to add, as CSS reads it @param {number} v */
const em = (v) => `${v > 0 ? '+' : ''}${v}em`
const css = (s) => '"' + s.replace(/["\\]/g, '') + '"'
const kb = (n) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB')

/**
 * The CLI: `node measure.mjs fonts <taste/slug>` (or its index.html).
 * @param {string} target
 */
/**
 * F1: the families an app digest shows were never drawn: every type row naming the family has a
 * `rendered` face, and none of those is the family itself (or a web font of that name). Digests from
 * before `rendered` existed say nothing, so nothing is skipped for them.
 * @param {string | null} file app-digest.json @returns {(family: string) => string | null} the faces that drew it instead, or null
 */
export function neverRendered(file) {
  if (!file || !existsSync(file)) return () => null
  let d
  try {
    d = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return () => null
  }
  const rows = [d?.type, d?.themes?.light?.type, d?.themes?.dark?.type].flatMap((x) => (Array.isArray(x) ? x : [])).filter((r) => r && typeof r.value === 'string')
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const key = (f) => norm(candidates(f)[0])
  return (family) => {
    const k = key(family)
    const mine = rows.filter((r) => key(r.value.split(' · ')[0]) === k)
    if (!mine.length || mine.some((r) => typeof r.rendered !== 'string' || !r.rendered)) return null
    const drew = (r) => key(r.rendered) === k || (r.webFont && (norm(r.rendered).includes(k) || k.includes(norm(r.rendered))))
    if (mine.some(drew)) return null
    return [...new Set(mine.map((r) => String(r.rendered).slice(0, 40)))].slice(0, 3).join(', ')
  }
}

/** @param {string} target the canvas folder or its index.html @param {{ run?: string }} [opts] */
export async function fonts(target, opts = {}) {
  const taste = existsSync(target) && lstatSync(target).isFile() ? dirname(target) : target
  const file = join(taste, 'index.html')
  if (!existsSync(file)) throw new Error(`No index.html in ${taste}: pass the canvas folder, taste/<slug>.`)
  // F1: with --run, or an app digest beside the canvas, a family that never rendered is not shipped
  const digestFile = opts.run ? (existsSync(opts.run) && lstatSync(opts.run).isFile() ? opts.run : join(opts.run, 'app-digest.json')) : join(taste, 'app-digest.json')
  if (opts.run && !existsSync(digestFile)) throw new Error(`No app-digest.json in ${opts.run}. Run \`merge ${opts.run}\` first, or leave out --run.`)
  const unrendered = neverRendered(existsSync(digestFile) ? digestFile : null)
  const b = bases()
  let html = readFileSync(file, 'utf8')
  // 1.4.2: the faces as the site draws them (a website run): which file of an open one, which stand-in for a closed one
  const sameName = (/** @type {string} */ f) => candidates(f)[0].normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  /** @type {any[]} */
  let measured = []
  if (existsSync(digestFile)) try { measured = facesOf(JSON.parse(readFileSync(digestFile, 'utf8'))?.site?.faces) } catch {}
  /** the measured faces whose weights a stand-in was held to */
  const matched = new Set()
  const faceFor = (/** @type {string[]} */ names) => names.map(sameName).map((x) => x && measured.find((f) => x === sameName(f.family))).find(Boolean) ?? null // the name as used first, then the family's own
  const slanted = canvasRules(html).some((r) => decls(r.body).some(([p, v]) => (p === 'font-style' || p === 'font') && /\b(italic|oblique)\b/.test(v))) || /<(?:em|i|cite|dfn)[\s>]|style\s*=\s*["'][^"']*italic/i.test([...html.matchAll(/<template\b[\s\S]*?<\/template>/gi)].map((x) => x[0]).join(''))
  const { ship, system } = families(usedStacks(html))
  const lines = [], faces = [], shippedNames = [], swaps = []
  let dir = null, failed = false
  /** families the run says drew the text of a skipped one: seen, though no stack starts with them */
  const drewIn = new Set()
  if (system.length) lines.push(`System faces (${system.join(', ')}): installed with the OS, nothing to ship.`)
  for (const [, { names, rest, first }] of ship) {
    const used = [...names]
    const label = used.join(' / ')
    const instead = faceFor([used[0]]) ? null : unrendered(used[0]) // a face the run measured was drawn, whatever its file calls itself
    if (instead) {
      drewIn.add(sameName(instead))
      lines.push(`${label}: the app digest shows it never rendered (the text drew in ${instead}); skipped, nothing downloaded. Use the system stack for it.`)
      continue
    }
    let found = null
    try {
      for (const name of candidates(used[0])) {
        const id = fontId(name)
        if (!id) continue
        const r = await get(`${b.api}v1/fonts/${id}`, b)
        if (r.status === 404) continue
        if (r.status !== 200) throw new Error(`Fontsource answered ${r.status} for ${id}`)
        found = { id, meta: JSON.parse(r.body.toString('utf8')) }
        break
      }
    } catch (e) {
      if (/^Refused|DEEP_TASTE/.test(e.message)) throw e
      lines.push(`${label}: Fontsource lookup failed (${e.message}); nothing downloaded. Run again later.`)
      failed = true
      continue
    }
    const licence = found ? openLicence(found.meta.license) : null
    if (!found || !licence) {
      // a closed family that only ever stands behind another is a fallback nobody sees: nothing to swap
      if (!first && !used.some((x) => drewIn.has(sameName(x)))) { lines.push(`${label}: not open, and only named as a fallback; nothing to ship or swap.`); continue }
      const face = faceFor(used)
      const near = face?.m ? closestFace(face.m, face.weight) : null
      const sub = near ? { name: near.name, guessed: false } : substitute(used[0], rest)
      const why = found ? `licence ${String(found.meta.license ?? 'unknown').slice(0, 40)} is not OFL, Apache or MIT` : 'not on Fontsource: proprietary or unknown'
      // 1.4.4: a run that measured each weight has them matched when the stand-in is fetched, so the pieces keep the site's numbers
      const byWeight = !!face?.weights?.length
      const reset = near && !byWeight && near.weight !== face.weight ? ` set at weight ${near.weight} where the site says ${face.weight}` : ''
      const name = plainName(used[0]) || 'a font' // it goes into the header's comment
      const entry = `${name} → ${sub.name}: ${name} is not open-licensed, so it is not shipped${reset ? `,${reset}` : ''}`
      swaps.push({ family: used[0], entry })
      const heavy = near && !byWeight ? swapTooHeavy(html, used[0], face, near) : ''
      if (heavy) lines.push(heavy)
      lines.push(`${label}: ${why}; not downloaded. Open substitute: ${sub.name}${near ? ` (closest by its measured letters${Math.abs(near.wider) >= 2 ? `; they run ${Math.abs(near.wider)}% ${near.wider > 0 ? 'wider' : 'narrower'}` : ''}${Math.abs(near.stroke) >= 3 ? `; strokes ${Math.abs(near.stroke)}% ${near.stroke > 0 ? 'heavier' : 'lighter'}` : ''}${near.next.length ? `; next: ${near.next.join(', ')}` : ''})${reset ? `; the face draws ${near.weight > face.weight ? 'heavier' : 'lighter'} than its weight says:${reset}` : ''}${near.capitals ? '; it has capitals only: set text-transform: uppercase' : ''}` : sub.guessed ? ' (by its generic family)' : ''}.${byWeight ? ` Put it (or one you like better) in the canvas's font stacks and on the Swaps line, and run fonts again: it is then fetched and drawn as heavy as the site's at each of ${face.weights.map((/** @type {any} */ w) => w.weight).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b).join(', ')}.` : ''}`)
      continue
    }
    dir ??= fontsDir(taste)
    const { id, meta } = found
    const ver = /^[\w.-]{1,40}$/.test(String(meta.npmVersion ?? '')) ? String(meta.npmVersion) : 'latest'
    const weights = (Array.isArray(meta.weights) ? meta.weights : []).map(Number).filter((w) => Number.isFinite(w) && w >= 1 && w <= 1000)
    /** @typedef {{ name: string, url: string, weight: string, style: string, stretch?: string }} Want */
    // A-09: a canvas that sets a width (font-stretch, "wdth") needs the file with that axis. 1.4.2: so does a face the
    // site draws with optical sizes, whose headings would else run wide. A family without the file answers 404: the next is tried
    const wide = !!meta.variable && /font-stretch\s*:|["']wdth["']/.test(html)
    const face = faceFor([...used, String(meta.family ?? '')])
    // 1.4.4: the closed faces this family stands in for, measured at each weight the site sets
    const stood = measured.filter((f) => { const to = f !== face && f.weights.length ? swapTo(html, f.family) : ''; return !!to && [...used, String(meta.family ?? '')].some((x) => sameName(x) === sameName(to)) })
    const optical = !!meta.variable && (face?.opsz === true || /["']opsz["']/.test(html))
    const axes = !meta.variable ? [] : [...(wide && optical ? ['standard'] : []), ...(wide ? ['wdth'] : []), ...(optical ? ['opsz'] : []), 'wght']
    const range = weights.length ? `${Math.min(...weights)} ${Math.max(...weights)}` : '100 900'
    // 1.4.2: the italic too, when the canvas sets one (and, where the run says, the site sets this face in it)
    const styles = ['normal', ...(slanted && face?.italic !== false && Array.isArray(meta.styles) && meta.styles.includes('italic') ? ['italic'] : [])]
    const usedW = stood.length && !face ? weights : [...new Set([...html.matchAll(/font-weight\s*:\s*(\d{3})|font\s*:\s*(?:italic\s+)?(\d{3})\s/g)].map((m) => +(m[1] ?? m[2])))].filter((w) => weights.includes(w))
    /** @returns {Want[][]} the file sets to try in turn, best first; the last is one file per weight */
    const choices = (/** @type {string} */ style) => [
      ...axes.map((a) => [{ name: `${id}-latin-${a}-${style}.woff2`, url: `${b.cdn}fonts/${id}:vf@${ver}/latin-${a}-${style}.woff2`, weight: range, style, ...(a === 'wdth' || a === 'standard' ? { stretch: '25% 200%' } : {}) }]),
      (usedW.length ? usedW : [weights.includes(400) ? 400 : weights[0] ?? 400]).map((w) => ({ name: `${id}-latin-${w}-${style}.woff2`, url: meta.variants?.[w]?.[style]?.latin?.url?.woff2 ?? `${b.cdn}fonts/${id}@${ver}/latin-${w}-${style}.woff2`, weight: String(w), style })),
    ]
    /** @type {(Want & { size: number, kept: boolean })[]} */
    const got = []
    /** @type {Fit[]} */
    let fits = []
    /** @type {{ weight: number, set: number }[]} */
    let others = []
    try {
      for (const style of styles) try { for (const [i, set] of choices(style).entries()) {
        // written once the whole set is here, so a failed download leaves no file without its licence
        let files = []
        const bodies = []
        for (const w of set) {
          const p = join(dir, w.name)
          if (existsSync(p) && readFileSync(p).subarray(0, 4).toString('latin1') === 'wOF2') { files.push({ ...w, size: readFileSync(p).length, kept: true }); continue }
          const r = await get(w.url, b)
          if (r.status === 404 && i < axes.length) break
          if (r.status === 404 && style === 'italic') continue // a family can have an italic at some weights only
          if (r.status !== 200) throw new Error(`${w.url} answered ${r.status}`)
          if (r.body.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error(`${w.url} is not a woff2 file`)
          bodies.push({ name: w.name, body: r.body })
          files.push({ ...w, size: r.body.length, kept: false })
        }
        // 1.4.4: a stand-in's own weights, matched to the site's by their strokes; of one file per weight, those that match are kept
        if (stood.length && files.length && style === 'normal') {
          const read = files.map((f) => ({ weight: f.weight, body: bodies.find((x) => x.name === f.name)?.body ?? readFileSync(join(dir, f.name)) }))
          const who = stood.map((f) => quote(f.family, 60)).join(' and '), any = read.length === 1 && read[0].weight.includes(' ')
          try {
            const own = await cutsIn(read)
            if (face) {
              // the site draws this family too, at its own weights: it cannot be drawn otherwise under the same name
              for (const f of stood) { lines.push(`${label} also stands for ${quote(f.family, 60)}, and the site draws it itself, so its weights stay as they are. In the pieces that stand for ${quote(f.family, 60)}: ${fitWeights(f.weights, own, any).map((x) => `${x.weight === x.set ? `weight ${x.set}` : `set at weight ${x.set} where the site says ${x.weight}`}${Math.abs(x.track) >= 0.004 ? `, letter-spacing ${em(x.track)}` : ''}`).join('; ')}. Say so on the Swaps line.`); matched.add(f) }
            } else {
              // of two faces that set the same weight, the one that sets more text in it
              /** @type {Map<number, any>} */
              const cuts = new Map()
              for (const f of stood) { matched.add(f); for (const c of f.weights) { const was = cuts.get(c.weight); if (!was || c.chars > was.chars) cuts.set(c.weight, c) } }
              fits = fitWeights([...cuts.values()], own, any)
              others = between(fits, own.map((c) => c.weight), any)
              const clash = stood.length > 1 ? fits.filter((x) => stood.some((f) => f.weights.some((/** @type {Cut} */ c) => c.weight === x.weight && Math.abs(apart(c.stem, /** @type {any} */ (cuts.get(x.weight)).stem)) > HEAVY))) : []
              if (clash.length) lines.push(`⚠ ${label} stands for ${who}, which draw ${clash.map((x) => x.weight).join(', ')} unlike each other: it follows the one with more text there. Give one of them another stand-in.`)
            }
          } catch (e) { lines.push(`${label}: its weights could not be matched to ${who} (${String(e.message).slice(0, 120)}): compare them by eye.`) }
        }
        if (fits.length && files.length > 1) files = files.filter((f) => [...fits, ...others].some((x) => x.set === +f.weight))
        for (const x of bodies) if (files.some((f) => f.name === x.name)) writeInside(dir, x.name, x.body)
        if (files.length) { got.push(...files); break }
      } } catch (e) {
        if (style === 'normal' || /^Refused|symbolic link|leads outside/.test(e.message)) throw e
        lines.push(`${label}: its italic could not be fetched (${e.message}); the upright is wired, and the browser slants it.`)
      }
    } catch (e) {
      if (/^Refused|symbolic link|leads outside/.test(e.message)) throw e
      lines.push(`${label}: download failed (${e.message}); not wired.`)
      failed = true
      continue
    }
    if (!got.length) continue
    const source = /^https:\/\/[^\s]+$/.test(String(meta.source ?? '')) ? String(meta.source) : 'unknown'
    const family = String(meta.family ?? used[0]).replace(/[^\w .-]/g, '')
    writeInside(dir, `LICENSE-${id}.txt`, [
      `${family}: ${licence}`,
      '',
      `Licence: ${licence} (https://spdx.org/licenses/${licence}.html). The font's own licence text is at its source.`,
      `Source: ${source}`,
      `Fontsource: ${b.api}v1/fonts/${id}`,
      ...got.map((g) => `File: fonts/${g.name} from ${g.url}`),
      `Fetched by deep-taste \`M fonts\` on ${new Date().toISOString().slice(0, 10)}.`,
      '',
    ].join('\n'))
    const one = (/** @type {string} */ n, /** @type {typeof got[0]} */ g, /** @type {string} */ weight, extra = '') => `@font-face { font-family: ${css(n)}; src: url("fonts/${g.name}") format("woff2"); font-weight: ${weight};${extra}${g.stretch ? ` font-stretch: ${g.stretch};` : ''} font-style: ${g.style}; font-display: swap; }`
    if (fits.length) {
      // capitals need their own only when they differ from the small letters
      const tracks = fits.map((f) => { const low = Math.abs(f.track) >= 0.004 ? em(f.track) : '', up = Math.abs(f.caps) >= 0.004 && Math.abs(f.caps - f.track) >= 0.004 ? `${em(f.caps)} in capitals` : ''; return low || up ? `${f.weight}: ${[low, up].filter(Boolean).join(', ')}` : '' }).filter(Boolean)
      const off = fits.filter((f) => Math.abs(f.stroke) > HEAVY)
      const say = `${String(meta.family ?? used[0]).replace(/[^\w .-]/g, '')} is drawn as heavy as the site's face at each weight below: write the site's own weights.${off.length ? ` Not at ${off.map((f) => f.weight).join(', ')}: no weight of it is as ${off[0].stroke > 0 ? 'light' : 'heavy'}.` : ''}${tracks.length ? ` To run as long as the site's, add to its letter-spacing at ${tracks.join('; ')}.` : ''}`
      faces.push(`/* ${say} */`)
      for (const n of names) for (const f of [...fits, ...others].sort((a, b) => a.weight - b.weight)) for (const g of got) {
        const ranged = g.weight.includes(' ')
        if (!ranged && +g.weight !== f.set) continue
        faces.push(one(n, g, String(f.weight), ranged ? ` font-variation-settings: "wght" ${f.set};` : ''))
      }
      lines.push(`${label} for ${stood.map((f) => quote(f.family, 60)).join(' and ')}: ${fits.map((f) => `the site's ${f.weight} is drawn at ${f.set}`).join(', ')}. ${tracks.length ? `Add to its letter-spacing: ${tracks.join('; ')}.` : 'Its lines run as long as the site\'s.'}${off.length ? ` ⚠ No weight of it matches ${off.map((f) => `${f.weight} (strokes ${Math.abs(f.stroke)}% ${f.stroke > 0 ? 'heavier' : 'lighter'})`).join(', ')}: another family may be nearer.` : ''}`)
    } else for (const n of names) for (const g of got) faces.push(one(n, g, g.weight))
    shippedNames.push(...[...names, family].map((n) => n.toLowerCase()))
    lines.push(`${label}: ${licence}; ${got.map((g) => `fonts/${g.name} (${kb(g.size)}${g.kept ? ', already there' : ''})`).join(', ')}; licence note fonts/LICENSE-${id}.txt.`)
  }
  // a stand-in was named, and nothing came of it: say why, or the text is taken for matched
  for (const f of measured) {
    const to = f.weights.length && !matched.has(f) ? swapTo(html, f.family) : ''
    if (to && !shippedNames.some((n) => sameName(n) === sameName(f.family)) && !lines.some((l) => l.includes(`to ${quote(f.family, 60)}`))) lines.push(`Swaps names ${quote(to, 40)} for ${quote(f.family, 60)}, but no open font of that name was fetched for the canvas: its weights are not matched. Put it in the font stacks and run fonts again.`)
  }
  const wired = wire(html, faces, shippedNames)
  html = wired.html
  const notes = []
  for (const s of swaps) {
    const r = addSwap(html, s.family, s.entry)
    if (!r) notes.push(`Swaps: not edited (the header has no single Swaps: line to add to). Add it yourself: "${s.entry}".`)
    else if (r.changed) { html = r.html; notes.push(`Swaps: added "${s.entry}".`) }
    else notes.push(`Swaps: already names ${s.family}.`)
  }
  const before = readFileSync(file, 'utf8')
  if (html !== before) writeInside(taste, 'index.html', html)
  console.log(lines.length ? lines.join('\n') : 'No font families found in the canvas.')
  if (faces.length) console.log(`\n@font-face written in <head> for ${[...new Set(faces.flatMap((f) => f.match(/font-family: "([^"]+)"/)?.[1] ?? []))].join(', ')}.`)
  if (wired.removed.length) console.log(`Google Fonts <link> removed for ${[...new Set(wired.removed)].join(', ')}: the canvas loads them from fonts/.`)
  if (notes.length) console.log(notes.join('\n'))
  if (failed) process.exitCode = 1
}
