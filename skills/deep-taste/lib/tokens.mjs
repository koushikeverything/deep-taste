// @ts-check
// The canvas's --taste-* values as files other projects can use: W3C Design Tokens (DTCG 2025.10)
// and a Tailwind v4 theme. Node only: no browser, no network. Reads the canvas's <head> styles —
// the light :root block and, if present, @media (prefers-color-scheme: dark) { :root { … } }.
//
// Formats, verified 2026-12-09 against designtokens.org/tr/2025.10 (format, color, resolver) and
// tailwindcss.com/docs/theme (v4.3):
// - color $value is { colorSpace, components, alpha?, hex? }; dimension and duration are { value, unit }
//   (px|rem, ms|s); cubicBezier is 4 numbers; fontFamily a string or array; untyped tokens are invalid.
// - light and dark are a resolver's theme modifier over separate token files, not a mode in the format.
// - Tailwind theme variables must be top level, so dark values live on plain :root variables and
//   @theme inline points at them.
// - shadow, verified live 2026-12-14 against designtokens.org/tr/2025.10/format/ §Shadow: $type
//   "shadow"; $value one shadow object or an array of them; each MUST have color (a colour value
//   object), offsetX, offsetY, blur and spread (dimensions, px or rem), and MAY have inset (boolean).
//   Tailwind v4 reads box-shadow sizes from --shadow-* theme variables.
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

/** @typedef {{ name: string, value: string }} Decl */

/** Text inside the braces that open at `open` (the index of a "{"). @param {string} s @param {number} open */
function block(s, open) {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return { body: s.slice(open + 1, i), end: i }
  }
  return { body: s.slice(open + 1), end: s.length }
}

/** --taste-* declarations in a declaration list, in order. @param {string} body @returns {Decl[]} */
const decls = (body) => [...body.matchAll(/(--taste-[\w-]+)\s*:\s*([^;]+?)\s*(?:;|$)/g)].map((m) => ({ name: m[1], value: m[2].trim() }))

/**
 * The light and dark --taste-* values of a canvas. Later declarations win, as in CSS.
 * @param {string} html the canvas's index.html
 * @returns {{ light: Map<string, string>, dark: Map<string, string> }}
 */
export function readTasteVars(html) {
  const head = html.split(/<\/head>/i)[0]
  const css = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
  const light = new Map(), dark = new Map()
  let i = 0
  while (i < css.length) {
    const rest = css.slice(i)
    const media = rest.match(/^\s*@media\s*([^{]*)\{/)
    const root = rest.match(/^\s*:root\s*\{/)
    if (media) {
      const { body, end } = block(css, i + media[0].length - 1)
      if (/prefers-color-scheme\s*:\s*dark/.test(media[1])) for (const r of body.matchAll(/:root\s*\{([^}]*)\}/g)) for (const d of decls(r[1])) dark.set(d.name, d.value)
      i = end + 1
    } else if (root) {
      const { body, end } = block(css, i + root[0].length - 1)
      for (const d of decls(body)) light.set(d.name, d.value)
      i = end + 1
    } else {
      const next = css.indexOf('{', i), semi = css.indexOf(';', i)
      if (next < 0) break
      if (semi >= 0 && semi < next) { i = semi + 1; continue } // @import, @charset, @layer a, b; — no block of their own
      i = block(css, next).end + 1
    }
  }
  return { light, dark }
}

// Values never exported: they could fetch (url() or an at-rule) or break out of a declaration.
const UNSAFE = /url\s*\(|@|[{}\\]|;/i

const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d
const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0')

/** A CSS colour as a DTCG color $value, or null. @param {string} v */
export function color(v) {
  let m = v.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)
  if (m) {
    let h = m[1]
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const [r, g, b] = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16))
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    return srgb(r, g, b, a)
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/i)
  if (m) return srgb(+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[5] ? +m[4] / 100 : +m[4])
  m = v.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/i)
  if (m) {
    const out = { colorSpace: 'oklch', components: [m[2] ? +m[1] / 100 : +m[1], +m[3], +m[4]] }
    const a = m[5] === undefined ? 1 : m[6] ? +m[5] / 100 : +m[5]
    return a < 1 ? { ...out, alpha: round(a, 3) } : out
  }
  return null
}

/**
 * Splits a CSS list at top-level separators, leaving those inside parentheses alone
 * ("0 1px rgb(0, 0, 0), 0 2px red" → two items). Items are trimmed; empty ones are dropped.
 * @param {string} s @param {string} [sep]
 */
export function splitTop(s, sep = ',') {
  const out = []
  let depth = 0, from = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++
    else if (s[i] === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0 && s[i] === sep) { out.push(s.slice(from, i)); from = i + 1 }
  }
  out.push(s.slice(from))
  return out.map((x) => x.trim()).filter(Boolean)
}

/** @typedef {{ value: number, unit: 'px' | 'rem' }} Dim */
/** @typedef {{ inset: boolean, x: Dim, y: Dim, blur: Dim, spread: Dim, color: string | null }} ShadowLayer */

/**
 * A box-shadow value as layers, in either order of colour and lengths (authored "0 1px 2px #000"
 * or computed "rgba(0, 0, 0, 0.1) 0px 1px 2px 0px"). Lengths in px or rem (a bare 0 is px). Returns
 * null when a layer can't be read (em, calc(), var(), a stray word); [] for "none".
 * @param {string} v @returns {ShadowLayer[] | null}
 */
export function parseShadow(v) {
  if (/^\s*none\s*$/i.test(v)) return []
  const layers = []
  for (const part of splitTop(v)) {
    const toks = part.match(/[a-z-]+\((?:[^()]|\([^()]*\))*\)|[^\s()]+/gi) ?? []
    let inset = false
    let color = null
    /** @type {Dim[]} */
    const lens = []
    for (const t of toks) {
      const n = t.match(/^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/i)
      if (/^inset$/i.test(t)) inset = true
      else if (n && (n[2] || +n[1] === 0)) lens.push({ value: +n[1], unit: /** @type {'px' | 'rem'} */ ((n[2] || 'px').toLowerCase()) })
      else if (color === null && !/^(var|calc|env|min|max|clamp)\(/i.test(t) && !/^[-+.\d]/.test(t)) color = t
      else return null
    }
    if (lens.length < 2 || lens.length > 4) return null
    const zero = /** @type {Dim} */ ({ value: 0, unit: 'px' })
    layers.push({ inset, x: lens[0], y: lens[1], blur: lens[2] ?? zero, spread: lens[3] ?? zero, color })
  }
  return layers
}

/** A layer that paints nothing: a transparent colour, or all four lengths 0. @param {ShadowLayer} l */
export const blankLayer = (l) => /^transparent$/i.test(l.color ?? '') || color(l.color ?? '')?.alpha === 0 || [l.x, l.y, l.blur, l.spread].every((d) => d.value === 0)

/** @param {number} r @param {number} g @param {number} b @param {number} a */
function srgb(r, g, b, a) {
  const out = { colorSpace: 'srgb', components: [r, g, b].map((c) => round(c / 255)), hex: '#' + [r, g, b].map(hex2).join('') }
  return a < 1 ? { ...out, alpha: round(a, 3) } : out
}

/** a clamp()/min()/max()/calc() of lengths, numbers and viewport or container units, nothing else */
const FLUID = /^(?![\s\S]*url\s*\()(?:clamp|min|max|calc)\((?:[-+*/.,%\s\w]|\((?:[-+*/.,%\s\w]|\([-+*/.,%\s\w]*\))*\))*\)$/i
/** the $extensions key deep-taste writes under (DTCG: a vendor key, reverse-domain style) */
export const EXT = 'dev.deep-taste'

const EASE = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1], linear: [0, 0, 1, 1] }
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|math|emoji)$/i

/** Font families in order, quotes removed. @param {string} v */
// Single words that read as a colour or a CSS-wide keyword, never as a font family
const KEYWORDS = /^(white|black|gr[ae]y|silver|red|maroon|orange|yellow|olive|lime|green|teal|aqua|cyan|blue|navy|fuchsia|magenta|purple|pink|brown|transparent|currentcolor|inherit|initial|unset|revert|none|normal)$/i

const families = (v) => v.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).filter(Boolean)

const NAMED_COLOR = { black: '#000000', white: '#ffffff' }

/**
 * A box-shadow as a DTCG shadow token: one layer an object, several an array; transparent
 * 0 0 0 0 layers dropped. null when the value isn't a shadow at all; { skip } when it is one
 * (by its name, or by colour-carrying layers) that DTCG can't hold.
 * @param {string} name @param {string} v
 * @returns {{ $type: 'shadow', $value: any } | { skip: string } | null}
 */
export function shadowToken(name, v) {
  const named = /shadow|elevation|depth/.test(name)
  const layers = parseShadow(v)
  if (!layers || !layers.length || !(named || layers.every((l) => l.color))) {
    return named && !/^\s*none\s*$/i.test(v) ? { skip: 'a shadow DTCG 2025.10 cannot hold: each layer needs lengths in px or rem and a hex, rgb() or oklch() colour, with no var() or calc()' } : null
  }
  const out = []
  for (const l of layers) {
    if (blankLayer(l)) continue
    const c = color(NAMED_COLOR[(l.color ?? '').toLowerCase()] ?? l.color ?? '')
    if (!c) return { skip: `a shadow layer's colour (${l.color ?? 'none given'}) is not hex, rgb() or oklch(), so DTCG 2025.10 cannot hold it` }
    out.push({ color: c, offsetX: l.x, offsetY: l.y, blur: l.blur, spread: l.spread, ...(l.inset ? { inset: true } : {}) })
  }
  if (!out.length) return { skip: 'every shadow layer is transparent; nothing to export' }
  return { $type: 'shadow', $value: out.length === 1 ? out[0] : out }
}

/**
 * One value as a DTCG token, or the reason it can't be one.
 * @param {string} name without the --taste- prefix @param {string} v
 * @returns {{ $type: string, $value: any, $extensions?: Record<string, any> } | { skip: string }}
 */
export function typeOf(name, v) {
  const ref = v.match(/^var\(\s*--taste-([\w-]+)\s*\)$/)
  if (ref) return { $type: 'alias', $value: `{taste.${ref[1]}}` }
  const c = color(v)
  if (c) return { $type: 'color', $value: c }
  let m = v.match(/^(-?[\d.]+)(px|rem)$/)
  if (m) return { $type: 'dimension', $value: { value: +m[1], unit: m[2] } }
  if (v === '0') return { $type: 'dimension', $value: { value: 0, unit: 'px' } }
  // loop 4 U9 (R-05, R-12): a fluid type size, --taste-text-<role>: clamp(…) (or min(), max(), calc()). DTCG
  // 2025.10 has no fluid dimension, so the expression is kept as written, a string $value, with an
  // $extensions note saying it is fluid; Tailwind gets it as is
  if (FLUID.test(v) && /^text-/.test(name)) return { $type: 'dimension', $value: v, $extensions: { [EXT]: { fluid: true } } }
  m = v.match(/^([\d.]+)(ms|s)$/)
  if (m) return { $type: 'duration', $value: { value: +m[1], unit: m[2] } }
  m = v.match(/^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/)
  if (m) {
    const p = m.slice(1, 5).map(Number)
    if (p[0] < 0 || p[0] > 1 || p[2] < 0 || p[2] > 1) return { skip: 'cubic-bezier x values must be within 0–1 for DTCG' }
    return { $type: 'cubicBezier', $value: p }
  }
  if (EASE[v]) return { $type: 'cubicBezier', $value: EASE[v] }
  const sh = shadowToken(name, v)
  if (sh) return sh
  if (/^\d{3}$/.test(v) && +v >= 100 && +v <= 900 && /weight/.test(name)) return { $type: 'number', $value: +v }
  // loop 5 U10 (R-12): what a movement starts from, and how fast it drifts against the scroll
  if (/^-?[\d.]+$/.test(v) && Number.isFinite(+v) && /^(?:scale|opacity|rate)-(?:load|reveal|scrub|parallax|spin|pulse|slides|hover-(?:button|link|card|nav-item))(?:-[2-9])?$/.test(name)) return { $type: 'number', $value: +v }
  if (/^[\d.]+$/.test(v)) return { skip: 'a bare number; name it with "weight" for a font weight, or give it a unit' }
  if (KEYWORDS.test(v)) return { skip: 'a CSS keyword, not a font; write colours as hex, rgb() or oklch() to export them' }
  const fam = families(v)
  if (v.includes(',') || /["']/.test(v) || fam.some((f) => GENERIC.test(f)) || /sans|serif|mono|font|display|heading|body|text/.test(name)) {
    if (fam.every((f) => /^[\w .-]+$/.test(f))) return { $type: 'fontFamily', $value: fam.length === 1 ? fam[0] : fam }
  }
  if (/^-?[\d.]+em$/.test(v)) return { skip: 'em lengths have no DTCG unit (px or rem only)' }
  return { skip: 'not a value DTCG 2025.10 can type' }
}

/**
 * A DTCG token tree { taste: { <name>: token } } from --taste-* values, plus what was left out.
 * Aliases take the referenced token's type; an alias to a skipped value is skipped too.
 * @param {Map<string, string>} vars @param {Map<string, string>} [types] resolved types, for aliases in a dark file
 */
export function toDtcg(vars, types = new Map()) {
  /** @type {Record<string, any>} */
  const tree = {}
  /** @type {{ name: string, value: string, why: string }[]} */
  const skipped = []
  const typed = new Map(types)
  const all = [...vars].map(([k, v]) => ({ name: k.slice('--taste-'.length), v, t: typeOf(k.slice('--taste-'.length), v) }))
  for (const { name, t } of all) if (!('skip' in t) && t.$type !== 'alias') typed.set(name, t.$type)
  for (const { name, v, t } of all) {
    if ('skip' in t) { skipped.push({ name: '--taste-' + name, value: v, why: t.skip }); continue }
    if (t.$type === 'alias') {
      const target = String(t.$value).slice('{taste.'.length, -1)
      const type = typed.get(target)
      if (!type) { skipped.push({ name: '--taste-' + name, value: v, why: `refers to --taste-${target}, which is not exported` }); continue }
      tree[name] = { $type: type, $value: t.$value }
      typed.set(name, type)
    } else tree[name] = { $type: t.$type, $value: t.$value, ...('$extensions' in t ? { $extensions: t.$extensions } : {}) }
  }
  return { tokens: { taste: tree }, skipped, types: typed }
}

/** The resolver that puts light and dark together (DTCG Resolver Module 2025.10). @param {string} slug */
export const toResolver = (slug) => ({
  name: `taste ${slug}`,
  version: '2025.10',
  description: 'Light is the base; the dark context overrides the values that change.',
  sets: { base: { sources: [{ $ref: 'tokens.json' }] } },
  modifiers: { theme: { description: 'Colour theme', contexts: { light: [{ $ref: 'tokens.json' }], dark: [{ $ref: 'tokens.dark.json' }] }, default: 'light' } },
  resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/theme' }],
})

/**
 * Theme variable for one token in Tailwind v4, or null when Tailwind has no namespace for it.
 * The namespace word is dropped from the name; nothing left means "taste" (--taste-radius → --radius-taste).
 * @param {string} name @param {string} type
 */
export function twName(name, type) {
  const rest = (word) => name.replace(new RegExp(`(^|-)${word}(-|$)`), '$1').replace(/^-|-$/g, '') || 'taste'
  if (type === 'color') return `--color-${name}`
  if (type === 'fontFamily') return `--font-${name}`
  if (type === 'cubicBezier') return `--ease-${rest('ease')}`
  if (type === 'number' && /weight/.test(name)) return `--font-weight-${rest('weight')}`
  if (type === 'dimension' && /radius/.test(name)) return `--radius-${rest('radius')}`
  if (type === 'shadow') return `--shadow-${rest('shadow')}`
  // loop 4 U9: --taste-text-<role> (a size, fixed or fluid) is Tailwind's font-size namespace: text-<role>
  if (type === 'dimension' && /^text-[\w-]+$/.test(name)) return `--text-${name.slice('text-'.length)}`
  if (type === 'dimension' && /space|gap/.test(name)) return `--spacing-${rest('space').replace(/(^|-)gap(-|$)/, '$1') || 'taste'}`
  return null
}

/**
 * tailwind.theme.css: plain :root variables (light, then dark in a media query) and an
 * @theme inline block that points Tailwind's namespaces at them, so utilities follow the theme.
 * @param {Map<string, string>} light @param {Map<string, string>} dark @param {Map<string, string>} types @param {string} from
 */
export function toTailwind(light, dark, types, from) {
  const lines = [`/* Generated by deep-taste from ${from}. Import after @import "tailwindcss"; */`, ':root {', ...[...light].map(([k, v]) => `  ${k}: ${v};`), '}']
  if (dark.size) lines.push('', '@media (prefers-color-scheme: dark) {', '  :root {', ...[...dark].map(([k, v]) => `    ${k}: ${v};`), '  }', '}')
  const theme = [], plain = []
  for (const k of light.keys()) {
    const name = k.slice('--taste-'.length), tw = types.has(name) ? twName(name, types.get(name)) : null
    if (tw) theme.push(`  ${tw}: var(${k});`)
    else plain.push(k)
  }
  lines.push('', '@theme inline {', ...theme, '}')
  if (plain.length) lines.push('', `/* No Tailwind theme namespace for: ${plain.join(', ')}. Use them as var(…) directly. */`)
  return lines.join('\n') + '\n'
}

/**
 * Writes tokens.json, tailwind.theme.css and, when the canvas has dark values, tokens.dark.json and
 * taste.resolver.json — beside the canvas and nowhere else.
 * @param {string} file the canvas's index.html
 * @returns {{ written: string[], skipped: { name: string, value: string, why: string }[], notes: string[] }}
 */
export function writeTokens(file) {
  const html = readFileSync(file, 'utf8')
  const { light, dark } = readTasteVars(html)
  if (!light.size) {
    if (/--taste-[\w-]+\s*:/.test(html)) throw new Error(`Found --taste-* declarations in ${file}, but not in a top-level :root { } (or @media (prefers-color-scheme: dark) { :root { } }) inside a <style> in <head>. Move them there; step 2 of SKILL.md shows the shape.`)
    throw new Error(`No --taste-* values in :root of ${file}; step 2 of SKILL.md puts them there.`)
  }
  const refused = []
  for (const [label, m] of /** @type {[string, Map<string, string>][]} */ ([['', light], [' (dark)', dark]])) for (const [k, v] of [...m]) if (UNSAFE.test(v)) { m.delete(k); refused.push({ name: k + label, value: v.slice(0, 80), why: 'refused: url(), @, braces or backslashes could load or inject CSS in projects that import the theme' }) }
  if (!light.size) throw new Error(`Every --taste-* value in ${file} was refused (url(), @, braces or backslashes).`)
  const dir = dirname(file), slug = basename(dir)
  const base = toDtcg(light)
  const written = [], notes = []
  const put = (name, data) => {
    const p = join(dir, name)
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${p} is a symbolic link; refusing to write through it. Remove it and run again.`)
    writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n')
    written.push(p)
  }
  put('tokens.json', base.tokens)
  let skipped = refused.concat(base.skipped)
  const changed = new Map([...dark].filter(([k, v]) => light.get(k) !== v))
  if (changed.size) {
    const d = toDtcg(changed, base.types)
    put('tokens.dark.json', d.tokens)
    put('taste.resolver.json', toResolver(slug))
    skipped = skipped.concat(d.skipped.map((s) => ({ ...s, name: s.name + ' (dark)' })))
  } else for (const stale of ['tokens.dark.json', 'taste.resolver.json']) if (existsSync(join(dir, stale))) notes.push(`${stale} is from an earlier run and no longer matches: this canvas has no dark values. Delete it.`)
  put('tailwind.theme.css', toTailwind(light, changed, base.types, basename(dir) + '/' + basename(file)))
  return { written, skipped, notes }
}

/** The CLI: `node measure.mjs tokens <index.html>`. @param {string} file */
export function tokens(file) {
  const r = writeTokens(file)
  console.log('Written beside the canvas:\n' + r.written.join('\n'))
  if (r.skipped.length) console.log('\nNot exported to tokens.json (kept as plain variables in tailwind.theme.css):\n' + r.skipped.map((s) => `- ${s.name}: ${s.value} — ${s.why}`).join('\n'))
  if (r.notes.length) console.log('\n' + r.notes.join('\n'))
}
