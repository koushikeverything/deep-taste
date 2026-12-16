// @ts-check
// The canvas held to the measurements. Node only, no browser: the canvas's HTML and CSS text
// against a walk's app-digest.json (R-04), plus the dark-override (R-05) and shell (R-08) checks,
// and the canvas-only checks that need no digest (remote font files, the :root cap).
//
// ● = a value on at least half the screens. With a theme-split digest (themes.light) the light
// rows and their own screen count are used; an older digest's top-level rows otherwise.
// Findings are warnings, except a Rules or Avoid line that forbids a ● value: that contradicts
// the measurement and is a problem.
import { shellPlaces } from './shellplace.mjs'
import { readFileSync } from 'node:fs'
import { blankLayer, color, parseShadow, readTasteVars, splitTop } from './tokens.mjs'

/** @typedef {{ value: string, weight?: number, screens: number, only?: string, sample?: string }} Row */
/** @typedef {{ N: number, rows: (cat: string) => Row[] }} Theme */
/** @typedef {{ kind?: string, label?: string, box?: number[], screens?: number, N?: number }} Shell */
/** @typedef {Theme & { theme: string | null, dark: Theme | null, shell: Shell[] }} Digest */
/** @typedef {[number, number, number, number]} RGBA */

const count = (s) => (Array.isArray(s) ? s.length : Number.isFinite(+s) ? +s : 0)

/**
 * app-digest.json, in the shape this loop's merge writes (themes.light / themes.dark, shell) or
 * the older one (top-level category arrays only).
 * @param {string} file @returns {Digest}
 */
export function loadDigest(file) {
  const d = JSON.parse(readFileSync(file, 'utf8'))
  if (!d || typeof d !== 'object') throw new Error(`${file} is not an app digest (expected a JSON object from E merge).`)
  const all = count(d.screens)
  const theme = (src, n) => ({ N: n, rows: (c) => (Array.isArray(src?.[c]) ? src[c].filter((r) => r && typeof r.value === 'string' && Number.isFinite(+r.screens)) : []) })
  const light = d.themes?.light && typeof d.themes.light === 'object' ? d.themes.light : null
  const dark = d.themes?.dark && typeof d.themes.dark === 'object' ? d.themes.dark : null
  return {
    ...theme(light ?? d, light ? count(light.screens) || all : all),
    theme: light ? 'light' : null,
    dark: dark ? theme(dark, count(dark.screens)) : null,
    shell: Array.isArray(d.shell) ? d.shell.filter((s) => s && typeof s === 'object') : [],
  }
}

/** ● rows of a category. @param {Theme} t @param {string} c */
const system = (t, c) => (t.N > 0 ? t.rows(c).filter((r) => r.screens / t.N >= 0.5) : [])
/** @param {Row} r @param {Theme} t */
const share = (r, t) => `${r.screens}/${t.N} screens`
const cut = (s, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

// ——— colours ———

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] }

/** OKLab to sRGB, 0–255 per channel, clamped to the gamut. @param {number} L @param {number} a @param {number} b */
function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return lin.map((v) => Math.min(255, Math.max(0, (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255)))
}

/** A colour as [r, g, b, a] (0–255, alpha 0–1), or null. Reads the digest's "#ffffff @40%" too. @param {string | null | undefined} v @returns {RGBA | null} */
export function rgba(v) {
  if (!v) return null
  const s = v.trim().toLowerCase()
  let m = s.match(/^(#[0-9a-f]{3,8})\s*@\s*([\d.]+)%$/)
  if (m) {
    const c = rgba(m[1])
    return c && [c[0], c[1], c[2], +m[2] / 100]
  }
  m = s.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/)
  if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : m[5] ? +m[4] / 100 : +m[4]]
  if (NAMED[s]) return /** @type {RGBA} */ (NAMED[s])
  m = s.match(/^(oklab|oklch)\(\s*(-?[\d.]+)(%?)\s+(-?[\d.]+(?:e-?\d+)?)(%?)\s+(-?[\d.]+(?:e-?\d+)?)(?:deg)?\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/)
  if (m) {
    const L = m[3] ? +m[2] / 100 : +m[2], x = m[5] ? (+m[4] / 100) * 0.4 : +m[4], y = +m[6]
    const [A, B] = m[1] === 'oklab' ? [x, y] : [x * Math.cos((y * Math.PI) / 180), x * Math.sin((y * Math.PI) / 180)]
    return /** @type {RGBA} */ ([...oklabToRgb(L, A, B), m[7] === undefined ? 1 : m[8] ? +m[7] / 100 : +m[7]])
  }
  const c = color(s)
  if (!c || c.colorSpace !== 'srgb') return null
  return /** @type {RGBA} */ ([...c.components.map((x) => x * 255), c.alpha ?? 1])
}

/** @param {RGBA | null} a @param {RGBA | null} b */
const sameColor = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || ([0, 1, 2].every((i) => Math.abs(a[i] - b[i]) <= 2.5) && Math.abs(a[3] - b[3]) <= 0.02))

// A colour token inside a longer value: hex, a colour function, or a word that names one
const COLOR_TOKEN = /#[0-9a-f]{3,8}\b(?:\s*@\s*[\d.]+%)?|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\((?:[^()]|\([^()]*\))*\)|\b(?:white|black|transparent)\b/gi

// ——— CSS text ———

/** Text inside the braces that open at `open`. @param {string} s @param {number} open */
function block(s, open) {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return { body: s.slice(open + 1, i), end: i }
  }
  return { body: s.slice(open + 1), end: s.length }
}

/** @typedef {{ sel: string, body: string, media: string[] }} Rule */

/** Style rules, flattened out of @media / @supports / @layer, with the media conditions they sit under. @param {string} css @param {string[]} [media] @returns {Rule[]} */
export function cssRules(css, media = []) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '')
  /** @type {Rule[]} */
  const out = []
  let i = 0
  while (i < css.length) {
    const open = css.indexOf('{', i)
    if (open < 0) break
    const head = css.slice(i, open)
    const sel = head.slice(head.lastIndexOf(';') + 1).trim()
    const { body, end } = block(css, open)
    if (/^@media\b/i.test(sel)) out.push(...cssRules(body, [...media, sel.slice(6).trim()]))
    else if (/^@(supports|layer|container|scope)\b/i.test(sel)) out.push(...cssRules(body, media))
    else if (!sel.startsWith('@')) out.push({ sel, body, media })
    i = end + 1
  }
  return out
}

/** Declarations of a rule body, in order. @param {string} body @returns {[string, string][]} */
export const decls = (body) =>
  splitTop(body, ';').map((d) => {
    const at = d.indexOf(':')
    return /** @type {[string, string]} */ (at < 0 ? ['', ''] : [d.slice(0, at).trim().toLowerCase(), d.slice(at + 1).replace(/!important\s*$/i, '').trim()])
  }).filter(([p]) => p)

const isDark = (m) => /prefers-color-scheme\s*:\s*dark/i.test(m)
const stripComments = (html) => html.replace(/<!--[\s\S]*?-->/g, '')
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((x) => x !== undefined) ?? null

/** Every style rule in the canvas: <style> blocks (head and pieces) and style="" attributes. @param {string} html */
export function canvasRules(html) {
  const h = stripComments(html)
  const rules = [...h.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].flatMap((m) => cssRules(m[1]))
  for (const m of h.matchAll(/<[a-z][\w-]*\b[^>]*?\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) rules.push({ sel: '[style]', body: m[1] ?? m[2], media: [] })
  return rules
}

/** Resolves var(--x) and var(--x, fallback) from the light custom properties (later wins, as in CSS). @param {Rule[]} rules */
export function resolver(rules) {
  const vars = new Map()
  for (const r of rules) if (!r.media.some(isDark)) for (const [p, v] of decls(r.body)) if (p.startsWith('--')) vars.set(p, v)
  /** @param {string} v @param {number} [depth] @returns {string} */
  const res = (v, depth = 0) => (depth > 8 ? v : v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g, (all, n, fb) => (vars.has(n) ? res(vars.get(n), depth + 1) : fb !== undefined ? res(fb.trim(), depth + 1) : all)))
  return res
}

// ——— value forms, compared after normalising ———

const px = (t) => {
  const m = String(t).match(/^(-?[\d.]+(?:e[+-]?\d+)?)(px|rem)?$/i)
  return m ? +m[1] * (m[2]?.toLowerCase() === 'rem' ? 16 : 1) : null
}

/** Radius corners as keys: "6px", "pill" (≥ 500px), "circle" (≥ 50%). Zero corners are left out. @param {string} v */
function radiusKeys(v) {
  const keys = new Set()
  for (const t of v.split(/[\s/]+/).filter(Boolean)) {
    const pc = t.match(/^([\d.]+)%$/)
    if (pc) { if (+pc[1] >= 50) keys.add('circle'); else if (+pc[1] > 0) keys.add(+pc[1] + '%'); continue }
    const n = px(t)
    if (n === null || n === 0) continue
    keys.add(n >= 500 ? 'pill' : Math.round(n * 100) / 100 + 'px')
  }
  return keys
}

/** "1px #e8e8e8" / "1px solid rgb(0 0 0 / 8%)" as a width and a colour. @param {string} v */
function borderOf(v) {
  let w = null, style = null
  const rest = v.replace(COLOR_TOKEN, ' ')
  for (const t of rest.split(/\s+/).filter(Boolean)) {
    if (/^(thin|medium|thick)$/i.test(t)) w = { thin: 1, medium: 3, thick: 5 }[t.toLowerCase()]
    else if (px(t) !== null) w = px(t)
    else if (/^(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/i.test(t)) style = t.toLowerCase()
  }
  const c = (v.match(COLOR_TOKEN) || [])[0]
  if (style === 'none' || style === 'hidden') return null
  if (w === null) w = style ? 3 : null
  return w ? { w, c: c ? rgba(c) : null } : null
}

/** @typedef {{ inset: boolean, x: number, y: number, blur: number, spread: number, c: RGBA | null }} Layer */

/** The painting layers of a shadow, in px. null when unreadable. @param {string} v @returns {Layer[] | null} */
function layersOf(v) {
  const ls = parseShadow(v)
  if (!ls) return null
  return ls.filter((l) => !blankLayer(l)).map((l) => {
    const n = (d) => d.value * (d.unit === 'rem' ? 16 : 1)
    return { inset: l.inset, x: n(l.x), y: n(l.y), blur: n(l.blur), spread: n(l.spread), c: rgba(l.color) }
  })
}
/** @param {Layer} a @param {Layer} b */
const sameLayer = (a, b) => a.inset === b.inset && ['x', 'y', 'blur', 'spread'].every((k) => Math.abs(a[k] - b[k]) <= 0.26) && sameColor(a.c, b.c)
/** A ring: 0 0 0 Npx. @param {Layer} l */
const ring = (l) => l.x === 0 && l.y === 0 && l.blur === 0 && l.spread > 0
/** A layer that lifts or drops (not a ring, not inset). @param {Layer} l */
const drop = (l) => !l.inset && !ring(l)

const EASES = { ease: [0.25, 0.1, 0.25, 1], linear: [0, 0, 1, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] }
/** @param {string} t */
function timing(t) {
  const k = t.trim().toLowerCase()
  if (EASES[k]) return EASES[k]
  const m = k.match(/^cubic-bezier\(([^)]*)\)$/)
  if (m) { const p = m[1].split(',').map(Number); return p.length === 4 && p.every(Number.isFinite) ? p : null }
  return k
}
const sameTiming = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.every((x, i) => Math.abs(x - b[i]) <= 0.011) : a === b)
const ms = (t) => { const m = String(t).match(/^(-?[\d.]+)(m?s)$/i); return m ? +m[1] * (m[2].toLowerCase() === 's' ? 1000 : 1) : null }

/** @typedef {{ props: string[], ms: number, timing: number[] | string }} Trans */

/** One authored transition item ("transform 160ms ease-out 20ms"). @param {string} item @returns {Trans | null} */
function transItem(item) {
  const toks = item.match(/[a-z-]+\([^)]*\)|\S+/gi) ?? []
  let prop = 'all', dur = null, t = EASES.ease
  for (const tok of toks) {
    if (ms(tok) !== null) { if (dur === null) dur = ms(tok) }
    else if (/^(cubic-bezier|steps)\(|^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)$/i.test(tok)) t = timing(tok)
    else prop = tok.toLowerCase()
  }
  return dur === null ? null : { props: [prop], ms: dur, timing: t }
}

/** The digest's transition form: "<props, …> <duration> <timing>". @param {string} v @returns {Trans | null} */
function digestTrans(v) {
  const m = v.trim().match(/^(.*?)\s+(-?[\d.]+m?s)\s+((?:cubic-bezier|steps)\([^)]*\)|[a-z-]+)$/i)
  if (!m) return null
  return { props: splitTop(m[1]).map((p) => p.toLowerCase()), ms: ms(m[2]), timing: timing(m[3]) }
}

/** Type row "-apple-system · 14px/1.14 · 500 · ls 0 · span" as size and weight. @param {string} v */
function typeOf(v) {
  const parts = v.split('·').map((s) => s.trim())
  const size = parseFloat((parts[1] || '').split('/')[0])
  const weight = parseFloat(parts[2])
  return Number.isFinite(size) && Number.isFinite(weight) ? { size, weight } : null
}

// ——— the header ———

/**
 * The header comment's fields (Feels, Rules, Swaps, Avoid, Dismissed, …), continuation lines
 * included. Dismissed is "value: reason; value: reason", or "none"; `·` separates entries too when
 * there is no `;` (C8). An entry without ": reason" is kept and listed in `unread`.
 * @param {string} html
 */
export function parseHeader(html) {
  const body = html.split(/<body\b[^>]*>/i)[1] ?? html
  const text = [...body.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]).find((t) => /Rules:/.test(t)) ?? ''
  /** @type {Record<string, string>} */
  const fields = {}
  let cur = null
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z][A-Za-z]+):\s?(.*)$/)
    if (m) { cur = m[1].toLowerCase(); fields[cur] = fields[cur] ? fields[cur] + '\n' + m[2] : m[2] }
    else if (cur) fields[cur] += '\n' + line
  }
  const rules = (fields.rules ?? '').split('\n').filter((l) => /^\s*-\s/.test(l)).map((l) => l.trim().slice(2).trim())
  const avoid = (fields.avoid ?? '').replace(/\s+/g, ' ').trim()
  const d = (fields.dismissed ?? '').replace(/\s+/g, ' ').trim()
  // C8: entries split on ';', or else on '·'; with '·', a piece without ': ' belongs to the entry it
  // is in (a type value "Inter · 15px/1.60 · 400: hero only", or a reason with a '·' in it)
  /** @type {string[]} */
  let parts = []
  if (/^(none\b|$)/i.test(d)) parts = []
  else if (d.includes(';')) parts = d.split(';')
  else {
    let cur = ''
    for (const piece of d.split('·')) {
      const done = cur.includes(': ')
      if (done && piece.includes(': ')) { parts.push(cur); cur = piece } else cur = cur ? cur + '·' + piece : piece
    }
    parts.push(cur)
  }
  const dismissed = parts.map((s) => s.trim()).filter(Boolean).map((s) => {
    const at = s.indexOf(': ')
    return { value: (at < 0 ? s : s.slice(0, at)).trim(), reason: at < 0 ? '' : s.slice(at + 2).trim() }
  })
  const unread = dismissed.filter((x) => !x.reason || !x.value).map((x) => x.value)
  return { text, fields, rules, avoid, dismissed, unread }
}

// ——— the audit ———

const CATEGORY = { lines: 'border', radius: 'radius', shadow: 'shadow', transitions: 'transition' }

/**
 * Whether a Dismissed entry names this ● value: the digest's own text, or the same value
 * normalised (a leading category word is allowed: "radius 9999px pill").
 * @param {string} cat @param {Row} row @param {{ value: string }[]} dismissed
 */
function isDismissed(cat, row, dismissed) {
  return dismissed.some(({ value }) => {
    const v = value.replace(/^(radius|radii|border|line|lines|shadow|transition)\s+/i, '').trim()
    if (v.toLowerCase().includes(row.value.toLowerCase())) return true
    if (cat === 'radius') { const want = radiusKeys(row.value), have = radiusKeys(v.split(/\s+/).filter((t) => px(t) !== null || /%$/.test(t)).join(' ')); return want.size > 0 && [...want].every((k) => have.has(k)) }
    if (cat === 'lines') { const a = borderOf(row.value), b = borderOf(v); return !!a && !!b && a.w === b.w && sameColor(a.c, b.c) }
    if (cat === 'shadow') { const a = layersOf(row.value), b = layersOf(v); return !!a && !!b && a.length > 0 && a.length === b.length && a.every((l, i) => sameLayer(l, b[i])) }
    if (cat === 'transitions') { const a = digestTrans(row.value), b = digestTrans(v) ?? transItem(v); return !!a && !!b && a.ms === b.ms && sameTiming(a.timing, b.timing) }
    return false
  })
}

/** What the canvas actually declares, normalised: borders, radii, shadows, transitions. @param {string} html */
function canvasValues(html) {
  const rules = canvasRules(html)
  const res = resolver(rules)
  const borders = [], radii = new Set(), shadows = [], trans = []
  for (const r of rules) {
    const own = new Map(decls(r.body).filter(([p]) => !p.startsWith('--')).map(([p, v]) => [p, res(v)]))
    for (const [p, v] of own) {
      if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/.test(p)) { const b = borderOf(v); if (b) borders.push(b) }
      else if (/^border(-[a-z]+)*-radius$/.test(p)) for (const k of radiusKeys(v)) radii.add(k)
      else if (p === 'box-shadow') { const l = layersOf(v); if (l && l.length) shadows.push(l) }
      else if (p === 'transition') for (const it of splitTop(v)) { const t = transItem(it); if (t && t.ms > 0) trans.push(t) }
    }
    if (own.has('border-width') && !own.has('border')) {
      const w = px(own.get('border-width').split(/\s+/)[0]), c = own.get('border-color')
      if (w && !/none|hidden/.test(own.get('border-style') ?? '')) borders.push({ w, c: c ? rgba(c) : null })
    }
    if (own.has('transition-duration')) {
      const props = splitTop(own.get('transition-property') ?? 'all'), durs = splitTop(own.get('transition-duration')), tf = splitTop(own.get('transition-timing-function') ?? 'ease')
      durs.forEach((d, i) => { const n = ms(d); if (n) trans.push({ props: [props[i % props.length].toLowerCase()], ms: n, timing: timing(tf[i % tf.length]) }) })
    }
  }
  return { rules, res, borders, radii, shadows, trans }
}

/** @param {Trans} want @param {Trans[]} have */
const transUsed = (want, have) => have.some((t) => Math.abs(t.ms - want.ms) <= 1 && sameTiming(t.timing, want.timing) && (t.props.includes('all') || want.props.includes('all') || want.props.some((p) => t.props.includes(p))))

/** The pieces: <template id data-name>, with their markup. @param {string} html */
function pieces(html) {
  return [...stripComments(html).matchAll(/<template\b([^>]*)>([\s\S]*?)<\/template>/gi)].map((m) => ({ id: attr(m[1], 'id') ?? '', name: attr(m[1], 'data-name') ?? '', src: m[2] })).filter((p) => p.name)
}

/**
 * A literal colour left after var(…) references are taken out, in a colour, background, border or
 * shadow. A shadow whose colour is a var() follows the theme already.
 * @param {string} v
 */
function literal(v) {
  const bare = v.replace(/var\((?:[^()]|\([^()]*\))*\)/g, ' ')
  return bare.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\((?:[^()]|\([^()]*\))*\)|\b(?:white|black)\b/i)?.[0] ?? null
}

const nameless = /^(palette|fonts?|source)\b/i

/**
 * The checks that need an app digest.
 * @param {{ html: string, digest: Digest, pairs?: { id: string, name?: string, pairs: [number, number][] }[], coverage?: string }} input
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function audit({ html, digest, pairs = [], coverage = '' }) {
  const problems = [], warnings = []
  const head = parseHeader(html)
  const cv = canvasValues(html)
  const t = digest

  // 1. every ● border, radius, shadow and transition is used, or dismissed
  for (const cat of ['lines', 'radius', 'shadow', 'transitions']) {
    for (const row of system(t, cat)) {
      let used = true
      if (cat === 'lines') { const b = borderOf(row.value); used = !b || cv.borders.some((x) => Math.abs(x.w - b.w) < 0.01 && sameColor(x.c, b.c)) }
      else if (cat === 'radius') { const k = radiusKeys(row.value); used = [...k].every((x) => cv.radii.has(x)) }
      else if (cat === 'shadow') { const want = layersOf(row.value); used = !want || !want.length || cv.shadows.some((s) => want.every((l) => s.some((h) => sameLayer(l, h)))) }
      else { const want = digestTrans(row.value); used = !want || !want.ms || transUsed(want, cv.trans) }
      if (!used && !isDismissed(cat, row, head.dismissed)) warnings.push(`● ${CATEGORY[cat]} ${cut(row.value)} (${share(row, t)}) is used by no piece and not dismissed: use it where the source does, or add it to the header's Dismissed: line with a reason.`)
    }
  }

  // 2. a Rules or Avoid line that forbids a ● value contradicts the measurement
  const lines = [...head.rules.map((text) => ({ where: 'Rules', text, items: [text] })), ...(head.avoid ? [{ where: 'Avoid', text: head.avoid, items: splitTop(head.avoid).flatMap((s) => splitTop(s, ';')) }] : [])]
  /** @param {{ where: string }} l @param {string} phrase @param {string} cat @param {Row} row @param {Theme} th @param {string} [label] */
  const forbid = (l, phrase, cat, row, th, label) => {
    if (isDismissed(cat, row, head.dismissed)) return
    problems.push(`${l.where} line “${cut(phrase, 70)}” forbids a measured value: ● ${label ?? cat} ${cut(row.value, 70)} (${share(row, th)}${th === t.dark ? ', dark' : ''}). Reword it so it agrees with the measurement.`)
  }
  const scope = (item) => (/\b(on|in) dark\b|\bdark (mode|theme)\b/i.test(item) ? t.dark : t)
  const qualified = /\b(bigger|larger|heavier|softer|above|over|more than|beyond|wider|deeper|outside|except|other than|apart from|besides|on text|in text)\b/i
  for (const l of lines) {
    for (const m of l.text.matchAll(/\bradi(?:i|us(?:es)?)\s+(?:above|over|larger than|bigger than|greater than|beyond|more than)\s+(\d+(?:\.\d+)?)/gi)) {
      const n = +m[1]
      const row = system(t, 'radius').find((r) => r.value.split(/[\s/]+/).some((x) => { const v = px(x); return v !== null && v > n }))
      if (row) forbid(l, m[0], 'radius', row, t)
    }
    for (const m of l.text.matchAll(/\bweights?\s+(?:above|over|heavier than|greater than|beyond|more than)\s+(\d{3})\b/gi)) {
      const row = system(t, 'type').find((r) => (typeOf(r.value)?.weight ?? 0) > +m[1])
      if (row) forbid(l, m[0], 'type', row, t, 'type')
    }
    for (const item of l.items) {
      const th = scope(item)
      if (!th) continue
      const noShadow = l.where === 'Rules' ? /\bno (?:drop |box[- ])?shadows?\b/i.exec(item) : /^(?:any |all )?(?:drop |box[- ])?shadows?\b|\bdrop[- ]shadows?\b/i.exec(item)
      if (noShadow && !(l.where === 'Avoid' && /\b(bigger|larger|heavier|above|over|more than|beyond|deeper)\b/i.test(item))) {
        const row = system(th, 'shadow').find((r) => (layersOf(r.value) ?? []).some(drop))
        if (row) forbid(l, item, 'shadow', row, th)
      }
      const noGrad = l.where === 'Rules' ? /\bno gradients?\b/i.exec(item) : /^(?:any |all )?gradients?\b/i.exec(item)
      if (noGrad && !qualified.test(item)) {
        const row = system(th, 'gradients').find((r) => (r.value.match(COLOR_TOKEN) ?? []).some((c) => (rgba(c)?.[3] ?? 1) > 0))
        if (row) forbid(l, item, 'gradients', row, th, 'gradient')
      }
      const noBorder = /\bno borders?\b|\brings?,?\s+not borders?\b|\bedges are (?:drawn as )?(?:box-shadow )?rings\b/i.exec(item) || (l.where === 'Avoid' && /^(?:any |all )?borders?\b/i.exec(item) && !qualified.test(item))
      if (noBorder) {
        const row = system(th, 'lines')[0]
        if (row) forbid(l, item, 'lines', row, th, 'border')
      }
    }
  }

  // 3. the source draws real borders; the canvas only box-shadow rings
  const realLine = system(t, 'lines').find((r) => { const b = borderOf(r.value); return b && (b.c?.[3] ?? 1) > 0 })
  if (realLine && !cv.borders.some((b) => b.w > 0) && cv.shadows.some((s) => s.some(ring))) warnings.push(`Edges are drawn only as box-shadow rings, but the source draws real borders (● border ${realLine.value}, ${share(realLine, t)}): use border where the source does, a ring only where it uses one.`)

  // 4. piece type that the digest never measured
  const rows = t.rows('type').map((r) => ({ r, ...typeOf(r.value) })).filter((r) => Number.isFinite(r.size))
  if (rows.length) for (const p of pairs) {
    if (nameless.test(p.name ?? '')) continue
    for (const [size, weight] of p.pairs.slice()) {
      if (rows.some((r) => Math.abs(r.size - size) <= 0.5 && r.weight === weight)) continue
      const near = rows.slice().sort((a, b) => Math.abs(a.size - size) + Math.abs(a.weight - weight) / 100 - (Math.abs(b.size - size) + Math.abs(b.weight - weight) / 100) || b.r.screens - a.r.screens)[0]
      warnings.push(`${p.id}: type ${size}px ${weight} matches no measured type row (closest: ${near.r.value}, ${share(near.r, t)}): take size and weight from the element it represents.`)
    }
  }

  // 5. R-05: with a dark block, a piece's literal colours and shadows need a dark rule
  if (cv.rules.some((r) => r.media.some(isDark))) {
    for (const p of pieces(html)) {
      if (nameless.test(p.name)) continue
      const rs = [...p.src.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].flatMap((m) => cssRules(m[1]))
      const norm = (s) => s.replace(/\s+/g, ' ').trim()
      const darkSel = new Set(rs.filter((r) => r.media.some(isDark)).flatMap((r) => splitTop(r.sel).map(norm)))
      const found = []
      for (const r of rs.filter((r) => !r.media.some(isDark))) {
        if (splitTop(r.sel).some((s) => darkSel.has(norm(s)))) continue
        for (const [prop, v] of decls(r.body)) { const lit = literal(v); if (lit) found.push(`${lit} (${norm(r.sel)} ${prop})`) }
      }
      if (!darkSel.size) for (const m of p.src.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) for (const [prop, v] of decls(m[1] ?? m[2])) { const lit = literal(v); if (lit) found.push(`${lit} (style="" ${prop})`) }
      if (found.length) warnings.push(`${p.id}: literal ${found[0]} has no dark override${found.length > 1 ? ` (and ${found.length - 1} more)` : ''}, and the canvas has a dark block: add the selector to a @media (prefers-color-scheme: dark) rule in the piece, or use a --taste-* value.`)
    }
  }

  // 6. R-08: every shell element has a piece or a coverage.md line
  // B4: matched on the label, as whole words; the kind counts only together with a word of the label
  // (a piece "Button · primary" does not cover the shell button "Inbox"). A nameless element matches on its kind.
  const wordsOf = (x) => String(x ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const named = [...pieces(html).map((p) => p.name), ...coverage.split('\n')].map((l) => ` ${wordsOf(l)} `)
  const has = (line, w) => !!w && line.includes(` ${w} `)
  // P2-7: coverage.md may cite an element by its place ("sidebar row 3", "top bar item 2"; row and item
  // are one), so it never has to repeat the account's label; the warning names the place, not the label
  const places = shellPlaces(t.shell)
  t.shell.forEach((s, i) => {
    const label = wordsOf(s.label)
    const kind = wordsOf(s.kind)
    const some = label.split(' ').filter((w) => w.length >= 3 && !/^\d+$/.test(w))
    const place = places[i]
    const cites = [place, place.replace(/ (row|item) /, (m, w) => ` ${w === 'row' ? 'item' : 'row'} `)]
    const covered = named.some((l) => cites.some((c) => has(l, c))) || (label ? named.some((l) => has(l, label) || (has(l, kind) && some.some((w) => has(l, w)))) : !kind || named.some((l) => has(l, kind)))
    if (covered) return
    const b = Array.isArray(s.box) ? s.box : null
    warnings.push(`Shell element ${place} (${cut(String(s.kind ?? 'shell'), 30)}${s.screens ? `, ${s.screens}/${s.N ?? t.N} screens` : ''}${b ? `, box ${b[0]},${b[1]} ${b[2]}×${b[3]}` : ''}) has no piece and no coverage.md line: draw it, or cite it in coverage.md by its place ("${place} · skipped: …") and say why not.`)
  })
  return { problems, warnings }
}

/**
 * Checks on the canvas alone, digest or not: remote font files, and the :root cap (20 a theme).
 * @param {{ html: string, dir: string }} input @returns {{ warnings: string[] }}
 */
export function canvasChecks({ html, dir }) {
  const warnings = []
  // C8: a Dismissed: entry check cannot read is silently ignored otherwise
  for (const v of parseHeader(html).unread) warnings.push(`Dismissed: entry “${cut(v, 60)}” has no reason, so it is not read: write \`<value>: <reason>\`, entries separated by \`;\`.`)
  const h = stripComments(html)
  const headHtml = h.split(/<\/head>/i)[0]
  const remote = []
  for (const m of headHtml.matchAll(/<link\b[^>]*>/gi)) {
    const href = attr(m[0], 'href') ?? '', rel = attr(m[0], 'rel') ?? ''
    if (!/^(https?:)?\/\//i.test(href) || /preconnect|dns-prefetch/i.test(rel)) continue
    if (/stylesheet/i.test(rel) || /^font$/i.test(attr(m[0], 'as') ?? '') || /fonts\.(googleapis|gstatic)\.com|use\.typekit\.net|rsms\.me|fonts\.bunny\.net/i.test(href)) remote.push(`<link> ${href}`)
  }
  for (const m of h.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const i of m[1].matchAll(/@import\s+(?:url\()?\s*["']?((?:https?:)?\/\/[^"')\s;]+)/gi)) remote.push(`@import ${i[1]}`)
    for (const f of m[1].matchAll(/@font-face\s*\{([^}]*)\}/gi)) for (const u of f[1].matchAll(/url\(\s*["']?((?:https?:)?\/\/[^"')\s]+)/gi)) remote.push(`@font-face ${u[1]}`)
  }
  for (const r of [...new Set(remote)]) warnings.push(`Remote font file (${cut(r, 100)}): a builder offline gets a fallback face. Run \`M fonts ${dir}\` to ship open-licence fonts beside the canvas, or name the swap.`)
  const { light, dark } = readTasteVars(html)
  for (const [label, m] of /** @type {[string, Map<string, string>][]} */ ([['light', light], ['dark', dark]])) if (m.size > 20) warnings.push(`:root has ${m.size} --taste-* values (${label}); keep each theme to 20: the rest belong in the pieces that use them.`)
  return { warnings }
}

// ——— T6: nothing from the user's account ships in the canvas ———

// Words every app's chrome uses: a label made only of these is the product's, not the user's
const STOCK = new Set(
  ('home inbox settings search projects project docs documents help dashboard overview notifications messages profile account accounts ' +
    'new create add edit delete remove save cancel close open more menu filter filters sort view views share export import upload download ' +
    'back next previous done apply reset clear submit send reply forward archive star pin copy move rename duplicate refresh reload ' +
    'issues issue pull requests pull request code actions wiki security insights discussions packages releases repositories repository ' +
    'files file folder folders tasks task boards board lists list calendar chat chats team teams members people users user admin billing ' +
    'plans plan pricing features integrations apps app reports report analytics activity history recent favorites favourites starred ' +
    'pages page spaces space workspace workspaces templates template trash drafts sent spam all mine assigned mentioned created ' +
    'open closed merged pending today yesterday tomorrow week month year status priority labels label tags tag comments comment ' +
    'sign in out up log logout login signup preferences appearance theme light dark system language general privacy notifications ' +
    'the a an and or of for to in on with by your my me our you it this that is are new untitled loading more less show hide expand collapse ' +
    'toggle navigation main content sidebar header footer toolbar button link tab tabs panel learn explore discover get started ' +
    'global breadcrumbs breadcrumb feed stars preview saved branches branch commits commit tags mode command palette jump go then ' +
    'chat have unread homepage keyboard shortcuts shortcut quick find skip what whats new updates update upgrade invite guide ' +
    // P2-6: button words a type sample often is ("Continue", "Got it")
    'continue ok okay yes no confirm finish start try again retry got accept decline dismiss learn ' +
    // P2-6: the canvas's own type-role words
    'heading headings body caption title subtitle display')
    .split(/\s+/),
)
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
const EXAMPLE = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net)|[a-z0-9-]+\.(?:test|example|invalid|localhost))$/i

/**
 * T6: strings from the user's account in the shipped canvas: an email address, a page label read on
 * the user's screens (4+ characters, not stock UI words), or a 6+ digit run from a snapped URL (an
 * account or workspace id). Each problem names where, never the value. Pure.
 * Words in the product's public help (docs.json titles and sections) count as stock too.
 * @param {{ files: { name: string, text: string }[], labels?: string[], urls?: string[], publicWords?: string[] }} input
 * @returns {string[]}
 */
export function leaks({ files, labels = [], urls = [], publicWords = [] }) {
  const pub = new Set(publicWords.flatMap((w) => String(w).toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter(Boolean))
  const stock = (w) => w.length <= 2 || STOCK.has(w) || pub.has(w) // one- and two-letter keys ("g then d") are not names
  const own = [...new Set(labels.map((l) => String(l ?? '').replace(/\s+/g, ' ').trim()))].filter((l) => l.length >= 4 && !/^[\d\s.,:/#%+-]+$/.test(l) && !l.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(stock))
  const ids = new Set(urls.flatMap((u) => String(u ?? '').match(/\d{6,}/g) ?? []))
  const out = []
  for (const f of files) {
    // where an offset sits: the piece (<template id>) it is in, else the file and line
    const spans = [...f.text.matchAll(/<template\b([^>]*)>[\s\S]*?<\/template>/gi)].map((m) => ({ from: m.index ?? 0, to: (m.index ?? 0) + m[0].length, id: attr(m[1], 'id') ?? '?' }))
    const where = (i) => {
      const p = spans.find((s) => i >= s.from && i < s.to)
      return p ? `piece ${p.id} (${f.name})` : `${f.name} line ${f.text.slice(0, i).split('\n').length}`
    }
    const said = new Set()
    const say = (msg) => !said.has(msg) && (said.add(msg), out.push(msg))
    for (const m of f.text.matchAll(EMAIL)) if (!EXAMPLE.test(m[0])) say(`An email address appears in ${where(m.index ?? 0)}: take it out; the canvas never carries the user's account details.`)
    // labels are matched in text and attributes, not inside <style> or <script>
    const prose = f.text.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, (s) => s.replace(/[^\n]/g, ' '))
    for (const l of own) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu')
      for (const m of prose.matchAll(re)) say(`A label from the user's account appears in ${where(m.index ?? 0)}: replace it with neutral sample text.`)
    }
    for (const m of f.text.matchAll(/(?<![\d#A-Za-z])\d{6,}(?!\d)/g)) if (ids.has(m[0])) say(`An id from a snapped URL (a run of ${m[0].length} digits) appears in ${where(m.index ?? 0)}: take it out.`)
  }
  return out
}
