// @ts-check
// Every snap of a run into one app-wide digest: app-digest.md and app-digest.json.
// R-05: light and dark are ranked apart. A snap is dark when dark actually applied (snap.themeApplied,
// recorded by snap since U6) or when the page's own color-scheme is dark; a dark that was requested
// but had no effect counts as light, and "Colour schemes seen" says it was not applied.
// R-08: the persistent shell is the elements (elements.json) on half the light snaps or more, matched
// by kind, normalised label and box x / width rounded to 8px. Component entries (loop 3) are not shell.
// R-07: icon styles are ranked across snaps.
// app-digest.json keeps every top-level aggregate it always had (all snaps), and adds:
//   themes:    { light: { <cat>: rows, screens: N }, dark: { … } }   rows { value, weight, screens, only?, sample?, stack? }
//   themeOnly: { dark: { <cat>: [values on dark snaps and on no light snap] } }
//   shell:     [{ kind, label, box, screens, N }]
//   icons:     { styles: [{ value, weight, screens }], sets: { <set>: count } }
//   recurring: [{ key, set, name, meaning, screens, count, style, size, paint, color, stroke, contexts, container, vendorable, snap, svg }]  (loop 3, R-01;
//              contexts: { <context>: <its commonest colour> }, as { tab: '#7b68ee', nav: '#6b6f76' })
//   logo:      { light?: { kind, slot: { box, color }, snap, src? }, dark?: … }  (loop 3, R-02)
//   layouts:   [{ id: 'L1', screens: [dir], folded: [dir], signature, regions: [{ name, how, box, share,
//                surface: { light, dark }, ownFill: { light, dark }, edges, edgesDark, spans, tint?, panel, of?, gap?, screens, N }],
//                bars: [{ kind, label, in, height, width, screens, N }], container: { box, maxWidth } | null, containerMeasured }]
//              (1.3.1 L-1: snaps grouped by shell, most screens first; a surface no snap of that theme shows is null)
//   regions:   { light: [{ name, how, box, share, surface, ownFill, edges, spans, panel, tint?, of?, gap?, screens, N }], dark: [...] }
//   bars:      { light: [{ kind, label, in, height, width, screens, N }], dark: [...] }
//              (regions and bars are layout L1's only, per theme, kept in the shape older readers know)
//   components: [{ kind: table|bar|code, screens, N, count, snaps, headAlign? | height?, segments?, radius? | fill?, radius? }]
// Page strings (titles, labels, values) are data: cleaned to one line and capped here.
import { shellPlaces } from './shellplace.mjs'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_NOTE, clean, cssShow, kind, quote } from './digest-format.mjs'
import { DRAWN, iconLook } from './glyphs.mjs'
import { isSiteRun, siteMarkdown, siteOf } from './site-digest.mjs'

export { siteOf }

/** T3: a number read from a snap's JSON, or 0: a page cannot smuggle text through a weight or a box. @param {unknown} x */
const num = (x) => (x !== null && x !== '' && typeof x !== 'object' && Number.isFinite(+(/** @type {any} */ (x))) ? +(/** @type {any} */ (x)) : 0)
/** @param {unknown} b */
const boxOf = (b) => (Array.isArray(b) ? [0, 1, 2, 3].map((i) => num(b[i])) : null)

const CATS = { type: 'Type (family · size/line · weight · tracking · tag), by characters', ink: 'Text colours, by characters', fill: 'Fills, by area', lines: 'Borders', radius: 'Radii', shadow: 'Shadows', gradients: 'Gradients', filters: 'Filters', spacing: 'Spacing values', maxWidths: 'Max widths', transitions: 'Transitions', animations: 'Animations' }
const CUTS = { type: 36, ink: 16, fill: 18, lines: 12, radius: 14, shadow: 12, gradients: 8, filters: 8, spacing: 20, maxWidths: 8, transitions: 14, animations: 10 }

/** The theme the snap was measured in, or null; snaps from before U6 have no themeApplied and keep their theme. @param {any} s */
const applied = (s) => (s.snap && 'themeApplied' in s.snap ? s.snap.themeApplied : s.snap?.theme ?? null)
/** @param {any} s */
export const isDark = (s) => applied(s) === 'dark' || s.colorScheme === 'dark'

/** Per category, each value with its weight and how many of these snaps show it. @param {any[]} snaps */
function aggregate(snaps) {
  /** @type {Record<string, any[]>} */
  const agg = {}
  for (const c of Object.keys(CATS)) {
    const m = new Map()
    for (const s of snaps)
      for (const r of Array.isArray(s[c]) ? s[c] : []) {
        if (!r || typeof r !== 'object') continue
        const value = String(r.value ?? '')
        const e = m.get(value) ?? { w: 0, on: new Set(), sample: r.sample, stack: r.stack, faces: new Map() }
        e.w += num(r.weight)
        // F1: which face drew this style on each snap, weighted by characters
        if (c === 'type' && typeof r.rendered === 'string' && r.rendered) {
          const f = e.faces.get(r.rendered) ?? { w: 0, web: false }
          f.w += Math.max(1, num(r.weight))
          f.web ||= !!r.webFont
          e.faces.set(r.rendered, f)
        }
        m.set(value, e)
        e.on.add(s.snap?.name || s.dir)
      }
    agg[c] = [...m]
      .map(([value, e]) => {
        const face = [...e.faces].sort((a, b) => b[1].w - a[1].w)[0]
        return { value, weight: e.w, screens: e.on.size, only: e.on.size === 1 ? [...e.on][0] : undefined, sample: e.sample, ...(c === 'type' && e.stack ? { stack: e.stack } : {}), ...(face ? { rendered: face[0], webFont: face[1].web } : {}) }
      })
      .sort((a, b) => b.screens - a.screens || b.weight - a.weight)
  }
  return agg
}

/** Values counted once per snap that has them. @param {any[]} snaps @param {string} key @returns {[string, number][]} */
function union(snaps, key) {
  const m = new Map()
  for (const s of snaps) for (const v of new Set(s[key] || [])) m.set(v, (m.get(v) || 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1])
}

/** A label as the shell matches it: one line, lower case, counters generalised ("Inbox 3" = "Inbox 12"). @param {string} l */
const normLabel = (l) => String(l || '').toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim()
/** @param {number} v */
const r8 = (v) => Math.round(v / 8) * 8

/**
 * R-08: elements on half the light snaps or more (all snaps when none is light). Snaps without an
 * elements.json (older runs, the pane probes) are left out of the count. `main` is content, not shell.
 * @param {any[]} snaps each with .elements (or null) @returns {{ kind: string, label: string, box: number[], screens: number, N: number }[]}
 */
function shellOf(snaps) {
  const withEls = snaps.filter((s) => Array.isArray(s.elements))
  const light = withEls.filter((s) => !isDark(s))
  const basis = light.length ? light : withEls
  if (!basis.length) return []
  const seen = new Map()
  for (const s of withEls) {
    const mine = new Set()
    for (const raw of s.elements) {
      if (!raw || typeof raw !== 'object' || raw.role === 'main' || raw.component || !Array.isArray(raw.box)) continue
      const e = { ...raw, kind: String(raw.kind ?? ''), label: String(raw.label ?? ''), box: boxOf(raw.box) }
      const key = [e.kind, normLabel(e.label), r8(e.box[0]), r8(e.box[2])].join('|')
      if (mine.has(key)) continue
      mine.add(key)
      const row = seen.get(key) ?? { kind: e.kind, label: e.label, box: e.box, all: 0, basis: 0 }
      row.all++
      if (basis.includes(s)) row.basis++
      seen.set(key, row)
    }
  }
  return [...seen.values()]
    .filter((r) => r.basis / basis.length >= 0.5)
    .sort((a, b) => b.all - a.all || a.box[1] - b.box[1] || a.box[0] - b.box[0])
    .map((r) => ({ kind: r.kind, label: r.label, box: r.box, screens: r.all, N: withEls.length }))
}

/** I1: does an icon style's colour carry a hue (not black, white or a grey)? @param {string} style */
const coloured = (style) => {
  const m = String(style).match(/#([0-9a-f]{6})\b/i)
  if (!m) return false
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16))
  return Math.max(r, g, b) - Math.min(r, g, b) > 24
}

/** R-07: icon styles ranked by screens, then count; sets summed (each snap already leaves logos out). @param {any[]} snaps */
function iconsOf(snaps) {
  const m = new Map()
  /** @type {Record<string, number>} */
  const sets = {}
  for (const s of snaps) {
    for (const r of Array.isArray(s.icons?.styles) ? s.icons.styles : []) {
      if (!r || typeof r !== 'object') continue
      const value = String(r.value ?? '')
      const e = m.get(value) ?? { weight: 0, on: new Set() }
      e.weight += num(r.weight)
      e.on.add(s.dir)
      m.set(value, e)
    }
    for (const [k, v] of Object.entries(s.icons?.sets && typeof s.icons.sets === 'object' ? s.icons.sets : {})) sets[k] = (sets[k] || 0) + num(v)
  }
  return { styles: [...m].map(([value, e]) => ({ value, weight: e.weight, screens: e.on.size })).sort((a, b) => b.screens - a.screens || b.weight - a.weight), sets }
}

/** P5 (check S-P2-2): an icon name as a key part: lowercase [a-z0-9-]{1,60} ("_" as "-"), else null. @param {unknown} n */
export const iconName = (n) => { const v = typeof n === 'string' ? n.toLowerCase().replace(/_/g, '-') : ''; return /^[a-z0-9-]{1,60}$/.test(v) ? v : null }
const MEANING = /^[a-z]{2,20}(?: [a-z]{2,20}){0,3}$/
/**
 * R-01: an icon's key as merge prints and files it: lowercase, [a-z0-9:. -] only, 64 at most. A name
 * outside [a-z0-9-]{1,60} (page prose in a data-icon or class) never makes the key: the meaning
 * words, else the size, do (check S-P2-2).
 * @param {any} i
 */
export function iconKey(i) {
  const name = iconName(i?.name)
  const meaning = typeof i?.meaning === 'string' && MEANING.test(i.meaning) ? i.meaning : null
  const size = `size:${Math.round(num(i?.box?.[2]))}x${Math.round(num(i?.box?.[3]))}`
  const badName = typeof i?.name === 'string' && i.name !== '' && !name
  const raw = badName ? meaning ?? size : typeof i?.key === 'string' && i.key ? i.key : i?.set && name ? `${i.set}:${name}` : meaning ?? size
  return String(raw).toLowerCase().replace(/[^a-z0-9:. -]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 64) || 'icon'
}
/** A logo src as kept: a data: URL only as its prefix (40 characters at most) before the comma (check S-P2-2). @param {string} v */
const srcRef = (v) => (/^data:/i.test(v) ? v.slice(0, Math.min(40, v.indexOf(',') > 0 ? v.indexOf(',') : 40)) + ',…' : clean(v, 500))
/** A snap folder name as printed: bare when it is a plain folder name, else quoted. @param {unknown} d */
const dirShow = (d) => (/^[\w.-]{1,60}$/.test(String(d ?? '')) ? String(d) : quote(d, 60))
/** A container read from a snap: numbers and a hex fill only. @param {any} c */
const containerOf = (c) => (c && typeof c === 'object' ? { fill: typeof c.fill === 'string' && /^#[0-9a-f]{6}(?: @\d+%)?$/i.test(c.fill) ? c.fill : null, radius: num(c.radius), box: boxOf(c.box) } : null)
/** A table cell: one line, no pipe. @param {unknown} v */
const cell = (v) => clean(v, 64).replace(/\|/g, '/')
/** @param {Map<string, number>} m */
const commonest = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

/**
 * R-01: the icons the screens repeat (on 2 screens or more, or twice on one), one row per key: the
 * commonest style, its size, paint and colour, the commonest container, whether any copy is from an
 * open set, and where one markup copy is (snap dir + index into that snap's icons.json svgs).
 * Logos are left out. Snaps without an icons.json (older runs, pane probes) are skipped.
 * @param {any[]} snaps each with .iconsJson (or null)
 */
function recurringOf(snaps) {
  const rows = new Map()
  for (const s of snaps) {
    const list = Array.isArray(s.iconsJson?.icons) ? s.iconsJson.icons : []
    for (const i of list) {
      if (!i || typeof i !== 'object' || i.logo) continue
      const key = iconKey(i)
      const r = rows.get(key) ?? { key, set: null, name: null, meaning: null, drawn: null, look: null, on: new Set(), count: 0, styles: new Map(), shape: new Map(), containers: new Map(), contexts: new Map(), vendorable: false, copy: null, copyVendorable: false }
      r.count++
      r.on.add(s.dir)
      const style = clean(i.style, 80)
      r.styles.set(style, (r.styles.get(style) || 0) + 1)
      if (!r.shape.has(style)) r.shape.set(style, { size: [num(i.box?.[2]), num(i.box?.[3])], paint: /^(fill|stroke|fill\+stroke)$/.test(i.paint) ? i.paint : null, color: typeof i.color === 'string' && /^#[0-9a-f]{6}(?: @\d+%)?$/i.test(i.color) ? i.color : null, stroke: i.stroke == null ? null : num(i.stroke) })
      const c = containerOf(i.container)
      if (c) r.containers.set(JSON.stringify(c), (r.containers.get(JSON.stringify(c)) || 0) + 1)
      // DX R-01: the colour per context (tab, nav, button…): a tab icon and a sidebar icon can differ
      const ctxColour = typeof i.color === 'string' && /^#[0-9a-f]{6}(?: @\d+%)?$/i.test(i.color) ? i.color : null
      if (ctxColour && typeof i.context === 'string' && /^[a-z]{1,20}$/.test(i.context)) {
        const m = r.contexts.get(i.context) ?? new Map()
        m.set(ctxColour, (m.get(ctxColour) || 0) + 1)
        r.contexts.set(i.context, m)
      }
      r.set ??= typeof i.set === 'string' ? clean(i.set, 40) : null
      r.name ??= iconName(i.name) // check S-P2-2: [a-z0-9-]{1,60} or nothing
      r.meaning ??= typeof i.meaning === 'string' && MEANING.test(i.meaning) ? i.meaning : null // P5: lookup words only
      r.drawn ??= DRAWN.has(i.drawn) ? i.drawn : null // 1.4.2: the figure its shapes draw
      r.look ??= iconLook(i.look) // 1.4.3: solid or in lines, how heavy, how much of its box
      r.vendorable ||= i.vendorable === true
      const svgs = Array.isArray(s.iconsJson.svgs) ? s.iconsJson.svgs : []
      if (Number.isInteger(i.svg) && i.svg >= 0 && i.svg < svgs.length && (!r.copy || (i.vendorable && !r.copyVendorable))) { r.copy = { snap: s.dir, svg: i.svg }; r.copyVendorable = i.vendorable === true }
      rows.set(key, r)
    }
  }
  return [...rows.values()]
    .filter((r) => r.on.size >= 2 || r.count >= 2)
    .sort((a, b) => b.on.size - a.on.size || b.count - a.count || (a.key < b.key ? -1 : 1))
    .slice(0, 60)
    .map((r) => {
      const style = commonest(r.styles)
      const c = commonest(r.containers)
      const contexts = Object.fromEntries([...r.contexts].sort((a, b) => [...b[1].values()].reduce((x, y) => x + y, 0) - [...a[1].values()].reduce((x, y) => x + y, 0)).slice(0, 8).map(([k, m]) => [k, commonest(m)]))
      return { key: r.key, set: r.set, name: r.name, meaning: r.meaning, drawn: r.drawn, ...(r.look ? { look: r.look } : {}), screens: r.on.size, count: r.count, style, ...r.shape.get(style), contexts, container: c ? JSON.parse(c) : null, vendorable: r.vendorable, snap: r.copy?.snap ?? null, svg: r.copy?.svg ?? null }
    })
}

/**
 * R-02: the logo's slot per theme, from the first snap of that theme whose icons.json found one:
 * { kind, slot: { box, color }, snap, src? }. The markup stays in that snap's icons.json (logo.logoSvg).
 * @param {any[]} snaps
 */
function logoOf(snaps) {
  /** @type {Record<string, any>} */
  const out = {}
  for (const s of snaps) {
    const l = s.iconsJson?.logo
    const theme = isDark(s) ? 'dark' : 'light'
    if (out[theme] || !l || typeof l !== 'object' || !/^(svg|img|css)$/.test(l.kind)) continue
    const color = typeof l.slot?.color === 'string' && /^#[0-9a-f]{6}(?: @\d+%)?$/i.test(l.slot.color) ? l.slot.color : null
    out[theme] = { kind: l.kind, slot: { box: boxOf(l.slot?.box), color }, snap: s.dir, ...(typeof l.src === 'string' ? { src: srcRef(l.src) } : {}) }
  }
  return out
}

/** @param {number[]} xs */
const median = (xs) => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b)
  return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0
}
/** The most common of some strings (first seen wins a tie), or null. @param {(string | null)[]} xs */
const mode = (xs) => {
  const m = new Map()
  for (const x of xs) m.set(x, (m.get(x) || 0) + 1)
  let best = null, n = 0
  for (const [k, c] of m) if (c > n) [best, n] = [k, c]
  return best
}
// T3: a region's strings come from a snap's JSON: only these shapes are kept
const REGION_NAMES = /^(header|sidebar|canvas|rail|footer|column)$/
const HEX = /^#[0-9a-f]{6}( @\d{1,3}%)?$/
const BORDER = /^\d+(\.\d+)?px [a-z]+ #[0-9a-f]{6}( @\d{1,3}%)?$/
/** @param {unknown} c */
const hexOrNull = (c) => (typeof c === 'string' && HEX.test(c) ? c : null)
/** Per-channel median of #rrggbb colours (the translucency mark, if any, of the most common). @param {string[]} cs */
const medianColour = (cs) => {
  const ok = cs.filter((c) => /^#[0-9a-f]{6}/.test(c))
  if (!ok.length) return null
  const ch = (i) => Math.round(median(ok.map((c) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16))))
  const alpha = mode(ok.map((c) => c.slice(7)))
  return '#' + [0, 1, 2].map((i) => ch(i).toString(16).padStart(2, '0')).join('') + (alpha || '')
}
/** @param {unknown} e an edge from regions.js @returns {string | null} "1px solid #d1d9e0" or "… (neighbour)" */
const edgeText = (e) => (e && typeof e === 'object' && typeof (/** @type {any} */ (e).border) === 'string' && BORDER.test(/** @type {any} */ (e).border) ? /** @type {any} */ (e).border + (/** @type {any} */ (e).own ? '' : ' (neighbour)') : null)

/**
 * 1.3.1 L-3: whether a region is a panel. regions.js says so since 1.3.1; for an older snap, a region
 * is a panel when it paints its own fill or draws its own left or right border, else it shows the
 * page beneath.
 * @param {any} r a region from a snap @returns {'yes' | 'no'}
 */
const panelOf = (r) => (r.panel === 'yes' || r.panel === 'no' ? r.panel : hexOrNull(r.ownFill) || r.edges?.left?.own === true || r.edges?.right?.own === true ? 'yes' : 'no')

/**
 * R-03, R-07a (loop 3 U5): one row per region name, over the snaps that have it: the median box,
 * share and surface, the most common own fill, edge per side, spans and panel, and screens. Columns
 * are one row (the first column of each snap) with their count and gap. Snaps from before loop 3
 * have no regions and are left out.
 * @param {any[]} list
 */
function regionRows(list) {
  const by = new Map()
  for (const s of list) {
    const mine = new Set()
    for (const r of Array.isArray(s.regions) ? s.regions : []) {
      if (!r || typeof r !== 'object' || !REGION_NAMES.test(String(r.name)) || mine.has(r.name)) continue
      mine.add(r.name)
      const e = by.get(r.name) ?? { name: r.name, hows: [], boxes: [], shares: [], surfaces: [], fills: [], edges: { top: [], right: [], bottom: [], left: [] }, spans: [], tints: [], panels: [], of: [], gap: [], on: 0 }
      e.on++
      e.hows.push(/^(landmark|inferred|columns)$/.test(String(r.how)) ? r.how : 'inferred')
      e.boxes.push(boxOf(r.box) ?? [0, 0, 0, 0])
      e.shares.push(num(r.share))
      e.surfaces.push(hexOrNull(r.surface) ?? '')
      e.fills.push(hexOrNull(r.ownFill))
      for (const side of ['top', 'right', 'bottom', 'left']) e.edges[side].push(edgeText(r.edges?.[side]))
      e.spans.push(r.spans === 'content' ? 'content' : 'full')
      e.tints.push(hexOrNull(r.tint))
      e.panels.push(panelOf(r))
      if (r.name === 'column') { e.of.push(num(r.of)); e.gap.push(num(r.gap)) }
      by.set(r.name, e)
    }
  }
  return [...by.values()]
    .sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name))
    .map((e) => ({
      name: e.name,
      how: mode(e.hows),
      box: [0, 1, 2, 3].map((i) => Math.round(median(e.boxes.map((b) => b[i])))),
      share: Math.round(median(e.shares) * 1000) / 1000,
      surface: medianColour(e.surfaces),
      ownFill: mode(e.fills),
      edges: Object.fromEntries(Object.entries(e.edges).map(([k, v]) => [k, mode(v)])),
      spans: mode(e.spans),
      ...(mode(e.tints) ? { tint: mode(e.tints) } : {}),
      panel: mode(e.panels),
      ...(e.name === 'column' ? { of: Math.round(median(e.of)), gap: Math.round(median(e.gap)) } : {}),
      screens: e.on,
      N: list.length,
    }))
}
const ORDER = ['header', 'sidebar', 'canvas', 'rail', 'footer', 'column']

/** Bars over some snaps: one row per kind, label and region, with the median height and width. @param {any[]} list */
function barRows(list) {
  const by = new Map()
  for (const s of list) {
    const mine = new Set()
    for (const b of Array.isArray(s.bars) ? s.bars : []) {
      if (!b || typeof b !== 'object') continue
      const kind = b.kind === 'tablist' ? 'tablist' : 'nav'
      const label = clean(b.label, 60)
      const where = REGION_NAMES.test(String(b.in)) ? b.in : null
      const key = [kind, label.toLowerCase(), where].join('|')
      if (mine.has(key)) continue
      mine.add(key)
      const e = by.get(key) ?? { kind, label, in: where, heights: [], widths: [], on: 0 }
      e.on++
      e.heights.push(num(b.height))
      e.widths.push(num(boxOf(b.box)?.[2]))
      by.set(key, e)
    }
  }
  return [...by.values()].sort((a, b) => b.on - a.on).map((e) => ({ kind: e.kind, label: e.label, in: e.in, height: Math.round(median(e.heights)), width: Math.round(median(e.widths)), screens: e.on, N: list.length }))
}

/** Per theme, the regions and bars over some snaps (those with regions). @param {any[]} snaps */
function themeRegions(snaps) {
  const measured = snaps.filter((s) => Array.isArray(s.regions))
  const light = measured.filter((s) => !isDark(s)), dark = measured.filter(isDark)
  return { regions: { light: regionRows(light), dark: regionRows(dark) }, bars: { light: barRows(light), dark: barRows(dark) } }
}

/**
 * 1.3.1 L-2: the content container over some snaps: the median box and most common max-width of
 * those that measured one; null when none did. measured: whether any snap carries the key at all
 * (snaps from before 1.3.1 do not).
 * @param {any[]} list @returns {{ container: { box: number[], maxWidth: number | null } | null, measured: boolean }}
 */
function containerOfSnaps(list) {
  const measured = list.some((s) => s && 'container' in s)
  const got = list.map((s) => s?.container).filter((c) => c && typeof c === 'object' && boxOf(c.box))
  if (!got.length) return { container: null, measured }
  const boxes = got.map((c) => /** @type {number[]} */ (boxOf(c.box)))
  const mw = mode(got.map((c) => (Number.isFinite(+c.maxWidth) && c.maxWidth !== null ? String(Math.round(+c.maxWidth)) : null)))
  return { container: { box: [0, 1, 2, 3].map((i) => Math.round(median(boxes.map((b) => b[i])))), maxWidth: mw === null ? null : +mw }, measured }
}
/** @param {ReturnType<typeof containerOfSnaps>} c */
const containerLine = ({ container: c, measured }) =>
  c ? `Container: box ${c.box[0]},${c.box[1]} ${c.box[2]}×${c.box[3]} · max-width ${c.maxWidth === null ? 'none' : c.maxWidth + 'px'} (the centred content column: draw the canvas's content inside it)`
    : measured ? 'Container: none (the content runs edge to edge)' : 'Container: not measured (snaps from before 1.3.1)'

/**
 * 1.3.1 L-1: a snap's shell signature: the region names present, the header height to 16px, the sidebar
 * width to 24px (or none), whether a rail is present, and the container width to 32px (or none).
 * @param {any} s @returns {{ names: string[], header: number | null, sidebar: number | null, rail: boolean, container: number | null }}
 */
function signatureOf(s) {
  const rs = (Array.isArray(s.regions) ? s.regions : []).filter((r) => r && typeof r === 'object' && REGION_NAMES.test(String(r.name)))
  const names = [...new Set(rs.map((r) => String(r.name)))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
  const side = rs.find((r) => r.name === 'sidebar')
  const head = rs.find((r) => r.name === 'header')
  const cw = s.container && typeof s.container === 'object' ? boxOf(s.container.box)?.[2] : null
  return { names, header: head ? Math.round(num(boxOf(head.box)?.[3]) / 16) : null, sidebar: side ? Math.round(num(boxOf(side.box)?.[2]) / 24) : null, rail: names.includes('rail'), container: cw ? Math.round(cw / 32) : null }
}
/** How far apart two signatures are: 4 per region name one has and the other lacks, plus the bucket steps. @param {ReturnType<typeof signatureOf>} a @param {ReturnType<typeof signatureOf>} b */
function signatureDistance(a, b) {
  const step = (x, y) => (x === null && y === null ? 0 : x === null || y === null ? 4 : Math.min(4, Math.abs(x - y)))
  const names = new Set([...a.names, ...b.names])
  return [...names].filter((n) => a.names.includes(n) !== b.names.includes(n)).length * 4 + step(a.header, b.header) + step(a.sidebar, b.sidebar) + step(a.container, b.container) + (a.rail === b.rail ? 0 : 1)
}
const MAX_LAYOUTS = 6

/**
 * 1.3.1 L-1: layouts, not medians. Snaps (light and dark alike) are grouped by their shell signature;
 * groups are ordered by screen count (then by their first snap) and named L1, L2, …; past six, a
 * group's snaps fold into the nearest kept layout by signature distance. Within a layout every value
 * is over that layout's snaps only: per region the median box and share, the light and the dark
 * surface (null when the layout has no snap of that theme), own fill, edges, spans and panel.
 * @param {any[]} snaps
 */
function layoutsOf(snaps) {
  const measured = snaps.filter((s) => Array.isArray(s.regions) && s.regions.length)
  /** @type {Map<string, { sig: ReturnType<typeof signatureOf>, snaps: any[], folded: any[] }>} */
  const groups = new Map()
  for (const s of measured) {
    const sig = signatureOf(s)
    const key = JSON.stringify(sig)
    const g = groups.get(key) ?? { sig, snaps: [], folded: [] }
    g.snaps.push(s)
    groups.set(key, g)
  }
  const ranked = [...groups.values()].sort((a, b) => b.snaps.length - a.snaps.length || measured.indexOf(a.snaps[0]) - measured.indexOf(b.snaps[0]))
  const kept = ranked.slice(0, MAX_LAYOUTS)
  for (const g of ranked.slice(MAX_LAYOUTS)) {
    const near = kept.reduce((best, k) => (signatureDistance(g.sig, k.sig) < signatureDistance(g.sig, best.sig) ? k : best), kept[0])
    near.snaps.push(...g.snaps)
    near.folded.push(...g.snaps)
  }
  return kept.map((g, i) => {
    const all = measured.filter((s) => g.snaps.includes(s))
    const light = all.filter((s) => !isDark(s)), dark = all.filter(isDark)
    const L = regionRows(light), D = regionRows(dark)
    const regions = regionRows(all).map((r) => {
      const l = L.find((x) => x.name === r.name), d = D.find((x) => x.name === r.name)
      const { surface, ownFill, edges, tint, ...rest } = r
      return {
        ...rest,
        surface: { light: l?.surface ?? null, dark: d?.surface ?? null },
        ownFill: { light: l ? l.ownFill : null, dark: d ? d.ownFill : null },
        edges: (l ?? d ?? r).edges,
        edgesDark: d ? d.edges : null,
        ...((l ?? d)?.tint ? { tint: (l ?? d)?.tint } : {}),
        panel: r.panel,
      }
    })
    const c = containerOfSnaps(all)
    return { id: `L${i + 1}`, screens: all.map((s) => s.dir), folded: g.folded.map((s) => s.dir), signature: g.sig, regions, bars: barRows(all), container: c.container, containerMeasured: c.measured, light, dark }
  })
}

/** "1px solid #d1d9e0" edges as one cell. @param {Record<string, string | null>} edges */
const edgesCell = (edges) => Object.entries(edges ?? {}).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join('; ') || 'none'

/** app-digest.md: one table per layout, then its bars and its container line. @param {ReturnType<typeof layoutsOf>} layouts */
function layoutsMarkdown(layouts) {
  if (!layouts.length) return ''
  const out = [
    `\n## Layouts · ${layouts.length} shell${layouts.length === 1 ? '' : 's'} (1.3.1)`,
    'Screens grouped by shell: the regions present, sidebar width, rail, and content container width. Each table is the median of its own screens only; never blend two layouts.',
    'surface is the colour shown (own fill over painted ancestors), per theme ("not captured" when the layout has no screen in that theme); edges are borders per side.',
    'panel: yes paints its own fill or full-height border (draw it as a panel, from a --taste-surface-* token); no shows the page beneath (paint nothing there: no block of its surface).',
  ]
  for (const l of layouts) {
    const names = l.screens.slice(0, 6).map(dirShow).join(', ') + (l.screens.length > 6 ? `, +${l.screens.length - 6} more` : '')
    const folded = l.folded.length ? ` (${l.folded.length} folded in from layouts past ${MAX_LAYOUTS}, nearest by shell: ${l.folded.slice(0, 6).map(dirShow).join(', ')}${l.folded.length > 6 ? ', …' : ''})` : ''
    out.push(`\n## Layout ${l.id} · ${l.screens.length} screen${l.screens.length === 1 ? '' : 's'}: ${names}${folded}`)
    out.push('| region | box x,y w×h | share | surface light | surface dark | own fill | edges | spans | panel |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const r of l.regions) {
      const extra = r.name === 'column' ? ` (${r.of} of them, gap ${r.gap}px)` : ''
      const surf = (t) => (l[t].length ? (r.surface[t] ?? `none (on 0/${l[t].length})`) : 'not captured')
      const fl = r.ownFill.light, fd = r.ownFill.dark
      const fill = !l.light.length ? fd ?? 'none' : !l.dark.length || fl === fd ? fl ?? 'none' : `${fl ?? 'none'} · dark ${fd ?? 'none'}`
      const darkEdges = r.edgesDark && l.light.length && edgesCell(r.edgesDark) !== edgesCell(r.edges) ? ` · dark: ${edgesCell(r.edgesDark)}` : ''
      const seen = r.screens < l.screens.length ? ` (on ${r.screens}/${l.screens.length})` : ''
      out.push(`| ${r.name}${extra}${seen} | ${r.box[0]},${r.box[1]} ${r.box[2]}×${r.box[3]} | ${r.share} | ${surf('light')} | ${surf('dark')} | ${fill} | ${edgesCell(r.edges)}${darkEdges} | ${r.spans}${r.tint ? ' (tint ' + r.tint + ')' : ''} | ${r.panel} |`)
    }
    if (l.bars.length) out.push(`\n### Bars (${l.id}): tab lists and nav rows, median height`, ...l.bars.slice(0, 12).map((b) => `- ${b.kind} ${quote(b.label, 60)} · ${b.height}px tall · ${b.width}px wide · in ${b.in ?? 'page'} · ${b.screens}/${b.N} screens`))
    out.push('', containerLine({ container: l.container, measured: l.containerMeasured }))
  }
  return out.join('\n') + '\n'
}

/**
 * One page's regions (measure.mjs site): a region table per theme, its container line (1.3.1 L-5), then its bars.
 * @param {ReturnType<typeof themeRegions>} rg @param {any} [container] page/regions.js's container, if measured
 */
function regionsMarkdown(rg, container) {
  const out = []
  for (const t of /** @type {const} */ (['light', 'dark'])) {
    const list = rg.regions[t]
    if (!list.length) continue
    out.push(`\n## Regions (${t}) · surface is the colour shown (own fill over painted ancestors); edges are borders per side; panel no shows the page beneath; median over ${list[0].N} screen${list[0].N === 1 ? '' : 's'}`)
    out.push('| region | how | box x,y w×h | share | surface | own fill | edges | spans | panel | screens |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const r of list) {
      const extra = r.name === 'column' ? ` (${r.of} of them, gap ${r.gap}px)` : ''
      out.push(`| ${r.name}${extra} | ${r.how} | ${r.box[0]},${r.box[1]} ${r.box[2]}×${r.box[3]} | ${r.share} | ${r.surface ?? '?'} | ${r.ownFill ?? 'none'} | ${edgesCell(r.edges)} | ${r.spans}${r.tint ? ' (tint ' + r.tint + ')' : ''} | ${r.panel} | ${r.screens}/${r.N} |`)
    }
    if (container !== undefined) out.push(containerLine(containerOfSnaps([{ container }])))
    if (rg.bars[t].length) out.push(`\n### Bars (${t}): tab lists and nav rows, median height`, ...rg.bars[t].slice(0, 12).map((b) => `- ${b.kind} ${quote(b.label, 60)} · ${b.height}px tall · ${b.width}px wide · in ${b.in ?? 'page'} · ${b.screens}/${b.N} screens`))
  }
  return out.length ? out.join('\n') + '\n' : ''
}

/**
 * DX P1-2: the Regions table, container line and Bars for one page's REGIONS result (lib/site.mjs):
 * '' when the page has none.
 * @param {any} found page/regions.js's { regions, bars, container } @param {'light' | 'dark'} theme
 */
export function regionsSection(found, theme) {
  const snap = { dir: 'page', regions: Array.isArray(found?.regions) ? found.regions : [], bars: Array.isArray(found?.bars) ? found.bars : [], snap: { themeApplied: theme } }
  return regionsMarkdown(themeRegions([snap]), found && typeof found === 'object' && 'container' in found ? found.container : undefined)
}

/**
 * DX P2 (check): where the logo sits, the way the persistent shell names places: the region whose
 * box holds the logo's centre (header, sidebar, rail, footer; else by the box at 1440×900), and its
 * third of that region: "header, left", "sidebar, top".
 * @param {number[] | null} box @param {{ name: string, box: number[] }[]} regions this theme's rows
 */
export function logoPlace(box, regions) {
  if (!Array.isArray(box) || box.length < 4) return null
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2
  const holds = (b) => cx >= b[0] && cx <= b[0] + b[2] && cy >= b[1] && cy <= b[1] + b[3]
  const hit = regions.find((r) => /^(header|sidebar|rail|footer)$/.test(r.name) && Array.isArray(r.box) && holds(r.box))
  const name = hit ? hit.name : cy < 80 ? 'header' : box[0] + box[2] <= 420 ? 'sidebar' : cx >= 1440 - 480 ? 'rail' : cy >= 900 - 80 ? 'footer' : 'page'
  const b = hit ? hit.box : { header: [0, 0, 1440, 80], sidebar: [0, 0, 420, 900], rail: [960, 0, 480, 900], footer: [0, 820, 1440, 80], page: [0, 0, 1440, 900] }[name]
  const wide = b[2] >= b[3]
  const t = wide ? (cx - b[0]) / (b[2] || 1) : (cy - b[1]) / (b[3] || 1)
  return `${name}, ${wide ? (t < 1 / 3 ? 'left' : t > 2 / 3 ? 'right' : 'centre') : t < 1 / 3 ? 'top' : t > 2 / 3 ? 'bottom' : 'middle'}`
}

/**
 * R-07b (loop 3 U6): the component kinds elements.json recorded (table, bar, code), with screen
 * counts: per kind, the snaps that show it, how many in all, and its most common shape (a table's
 * header alignment, a bar's height and segment count, a code block's fill and radius).
 * @param {any[]} snaps @returns {{ kind: string, screens: number, N: number, count: number, snaps: string[], [k: string]: unknown }[]}
 */
function componentsOf(snaps) {
  const withEls = snaps.filter((s) => Array.isArray(s.elements))
  const by = new Map()
  for (const s of withEls)
    for (const e of s.elements) {
      if (!e || typeof e !== 'object' || !/^(table|bar|code)$/.test(String(e.component))) continue
      const k = e.component
      const row = by.get(k) ?? { kind: k, on: new Set(), count: 0, align: [], heights: [], segs: [], fills: [], radii: [] }
      row.on.add(s.dir)
      row.count++
      if (k === 'table') row.align.push(/^(left|right|center|justify)$/.test(String(e.headAlign)) ? e.headAlign : null)
      if (k === 'bar') { row.heights.push(num(boxOf(e.box)?.[3])); row.segs.push(Array.isArray(e.segments) ? e.segments.length : 0) }
      if (k === 'code' || k === 'bar') { row.fills.push(hexOrNull(e.fill)); row.radii.push(typeof e.radius === 'string' && /^[\d.]+px( [\d.]+px){0,3}$/.test(e.radius) ? e.radius : null) }
      by.set(k, row)
    }
  return [...by.values()]
    .sort((a, b) => b.on.size - a.on.size || a.kind.localeCompare(b.kind))
    .map((r) => ({
      kind: r.kind,
      screens: r.on.size,
      N: withEls.length,
      count: r.count,
      snaps: [...r.on].sort(),
      ...(r.kind === 'table' ? { headAlign: mode(r.align) } : {}),
      ...(r.kind === 'bar' ? { height: Math.round(median(r.heights)), segments: Math.round(median(r.segs)), radius: mode(r.radii) } : {}),
      ...(r.kind === 'code' ? { fill: mode(r.fills), radius: mode(r.radii) } : {}),
    }))
}

/** @param {string} run */
export async function merge(run) {
  const root = join(run, 'snaps')
  const dirs = existsSync(root) ? readdirSync(root).filter((d) => existsSync(join(root, d, 'digest.json'))).sort() : []
  if (!dirs.length) throw new Error('No snaps yet. Snap each distinct screen and state first.')
  const read = (d, f) => (existsSync(join(root, d, f)) ? JSON.parse(readFileSync(join(root, d, f), 'utf8')) : null)
  const snaps = dirs.map((d) => ({ dir: d, ...read(d, 'digest.json'), elements: read(d, 'elements.json'), iconsJson: read(d, 'icons.json') }))
  const N = snaps.length
  const agg = aggregate(snaps)
  const lightSnaps = snaps.filter((s) => !isDark(s))
  const darkSnaps = snaps.filter(isDark)
  const themes = { light: { ...aggregate(lightSnaps), screens: lightSnaps.length }, dark: { ...aggregate(darkSnaps), screens: darkSnaps.length } }
  /** @type {Record<string, string[]>} */
  const darkOnly = {}
  for (const c of Object.keys(CATS)) {
    const inLight = new Set(themes.light[c].map((r) => r.value))
    const only = themes.dark[c].filter((r) => !inLight.has(r.value)).map((r) => r.value)
    if (only.length) darkOnly[c] = only
  }
  const shell = shellOf(snaps)
  const places = shellPlaces(shell) // P2-7: what coverage.md cites instead of the label
  const icons = iconsOf(snaps)
  const recurring = recurringOf(snaps)
  const logo = logoOf(snaps)
  const layouts = layoutsOf(snaps) // 1.3.1 L-1
  // the top-level regions and bars keep their older shape (per theme), for layout L1's snaps only
  const rg = layouts.length ? themeRegions([...layouts[0].light, ...layouts[0].dark]) : themeRegions([])
  /** the logo's place, from the regions of the layout its snap belongs to @param {unknown} dir @param {string} t */
  const logoRegions = (dir, t) => { const l = layouts.find((x) => x.screens.includes(dir)); return (l ? themeRegions([...l.light, ...l.dark]) : rg).regions[t === 'dark' ? 'dark' : 'light'] }
  const components = componentsOf(snaps) // loop 3 U6
  const fonts = union(snaps, 'fontsLoaded')
  const vars = union(snaps, 'vars')
  const keyframes = union(snaps, 'keyframes')
  // never claim an emulated dark that did not apply
  const scheme = (s) => {
    const t = s.snap?.theme
    if (!t) return clean(s.colorScheme, 40)
    return applied(s) ? `${clean(s.colorScheme, 40)} (emulated ${clean(applied(s), 10)})` : `${clean(s.colorScheme, 40)} (${clean(t, 10)} requested, not applied: the page ignores prefers-color-scheme)`
  }
  const schemes = [...new Set(snaps.map(scheme))]

  // P3 (b): families, variable values and keyframes are printed bare only when they read as CSS
  const css = cssShow()
  // F1: "Family → rendered Face" where the face that drew the style is not the stack's first
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const typeValue = (r) => {
    const fam = String(r.value).split(' · ')[0]
    const n = norm(r.rendered), f = norm(fam)
    if (!r.rendered || n === f || (r.webFont && (f.includes(n) || n.includes(f)))) return css.typeRow(r.value)
    return css.family(fam) + ' → rendered ' + css.family(r.rendered) + ' ' + clean(String(r.value).slice(fam.length), 300)
  }
  const mark = (r, n) => (r.screens / n >= 0.5 ? '●' : r.screens === 1 ? '○' : '◐')
  const row = (c, r, n) => `- ${mark(r, n)} ${c === 'type' ? typeValue(r) : clean(r.value, 300)}  ×${num(r.weight)} · ${r.screens}/${n} screens${r.only ? ' (only: ' + clean(r.only, 60) + ')' : ''}${r.sample && c === 'type' ? `  ${quote(r.sample, 60)}` : r.sample && /radius|shadow/.test(c) ? `  (${clean(r.sample, 40)})` : ''}`
  const themeSection = (name, t, list) => {
    if (!t.screens) return `\n## ${name} · 0 screens\nNo ${name.toLowerCase()} snaps${name === 'Dark' ? ': none was taken, or dark did not apply (see Colour schemes seen)' : ''}.\n`
    const tv = union(list, 'vars')
    return [
      `\n## ${name} · ${t.screens} screens`,
      `Ranked within this theme: ● on half its screens or more, ◐ on several, ○ on one.`,
      ...Object.keys(CATS).filter((c) => t[c].length).map((c) => `\n### ${CATS[c]}\n` + t[c].slice(0, CUTS[c]).map((r) => row(c, r, t.screens)).join('\n')),
      tv.length ? `\n### Root variables (as these screens declare them; a var() value shows what it resolves to)\n` + tv.slice(0, 160).map(([v, k]) => `- ${css.variable(v)} · ${k}/${t.screens}`).join('\n') : '',
    ].join('\n') + '\n'
  }
  const statesDir = join(run, 'states')
  // T3: states.md lines are page-derived: each made one line and capped; its heading becomes a ### line
  const stateNote = (text) =>
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) => (i === 0 && l.startsWith('#') ? `### ${clean(l.replace(/^#+\s*/, ''), 160)}` : `- ${clean(l, 300)}`))
      .join('\n')
  const stateNotes = existsSync(statesDir) ? readdirSync(statesDir).filter((d) => existsSync(join(statesDir, d, 'states.md'))).map((d) => stateNote(readFileSync(join(statesDir, d, 'states.md'), 'utf8'))) : []
  const md = [
    `# App digest · ${N} screens (${lightSnaps.length} light, ${darkSnaps.length} dark)`,
    DATA_NOTE,
    '● on half the screens or more: the system. ◐ on several. ○ on one screen only: a local choice, or a state.',
    `Colour schemes seen: ${schemes.join(', ')}`,
    '\n## Screens\n' + snaps.map((s) => `- ${s.dir}: ${quote(s.title, 100)} · ${clean(s.url, 200)}${isDark(s) ? ' · dark' : ''}${s.snap?.open?.length ? ' · open: ' + s.snap.open.map((o) => kind(o)).join(', ') : ''}${s.snap?.note ? ' · ' + quote(s.snap.note, 120) : ''}`).join('\n'),
    fonts.length ? '\n## Fonts loaded\n' + fonts.map(([v, k]) => `- ${css.loaded(v)} · ${k}/${N}`).join('\n') : '',
    themeSection('Light', themes.light, lightSnaps),
    themeSection('Dark', themes.dark, darkSnaps),
    Object.keys(darkOnly).length ? '\n## Dark only (on dark screens and on no light screen; listed in full)\n' + Object.entries(darkOnly).map(([c, vs]) => `\n### ${CATS[c]}\n` + vs.map((v) => `- ${c === 'type' ? css.typeRow(v) : clean(v, 300)}`).join('\n')).join('\n') + '\n' : '',
    shell.length ? `\n## Persistent shell (on half the light screens or more: each needs a piece, or a coverage.md line citing its place, such as \"sidebar row 3\", and saying why not)\n` + shell.map((r, i) => `- ${places[i]} · ${kind(r.kind)} ${quote(r.label, 60)} · box ${r.box[0]},${r.box[1]} ${r.box[2]}×${r.box[3]} · ${r.screens}/${r.N} screens`).join('\n') + '\n' : '',
    icons.styles.length ? '\n## Icons (size · paint · stroke · colour · context; coloured styles always listed)\n' + icons.styles.filter((r, n) => n < 16 || coloured(r.value)).slice(0, 40).map((r) => `- ${clean(r.value)}  ×${r.weight} · ${r.screens}/${N} screens`).join('\n') + `\nSets: ${Object.entries(icons.sets).map(([k, v]) => `${clean(k, 40)} ${v}`).join(', ')} (glyphs are copied only from an allow-listed open set: each snap's icons.json says vendorable)\n` : '',
    // check S-P2-2: keys are page words, JSON-quoted; DX R-01: the colour per context; DX P2: the logo's place
    recurring.length ? '\n## Recurring icons (on 2 screens or more, or twice on one: each needs a glyph in the Icons piece; `node measure.mjs icons` fetches them)\n| key | size | paint | colour | by context | container | screens | source |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n' + recurring.map((r) => `| ${quote(r.key, 64).replace(/\|/g, '/')} | ${r.size ? r.size.join('×') : '?'} | ${r.look ? (r.look.solid ? 'solid' : `lines${r.stroke ? ' ' + r.stroke : r.look.line && r.size ? ' ' + Math.round(r.look.line * Math.max(...r.size)) / 100 : ''}`) : `${r.paint ?? '?'}${r.stroke ? ' ' + r.stroke : ''}`} | ${r.color ?? '?'} | ${Object.entries(r.contexts ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'} | ${r.container ? `${r.container.fill ?? 'no fill'} r${r.container.radius} ${r.container.box?.[2]}×${r.container.box?.[3]}` : '—'} | ${r.screens}/${N} | ${r.vendorable ? 'open set (page markup)' : r.set === 'octicons' && r.name ? 'Octicons by name' : r.set && r.name || r.meaning ? 'stand-in by name' : 'size only (F-01)'} |`).join('\n') + '\n' : '',
    Object.keys(logo).length ? '\n## Logo slot\n' + Object.entries(logo).map(([t, l]) => `- Logo slot (${t}): ${l.kind} · box ${l.slot.box?.[0]},${l.slot.box?.[1]} ${l.slot.box?.[2]}×${l.slot.box?.[3]} · colour ${l.slot.color ?? 'none measured'} · ${logoPlace(l.slot.box, logoRegions(l.snap, t)) ?? 'place unknown'} · ${dirShow(l.snap)} (reference only: the canvas draws a neutral mark here, never the logo)`).join('\n') + '\n' : '',
    layoutsMarkdown(layouts),
    components.length ? '\n## Components (each kind seen on a key screen needs a piece, or a coverage.md line saying why not)\n' + components.map((c) => `- ${c.kind} · ${c.count} on ${c.screens}/${c.N} screens${c.kind === 'table' ? ' · header cells ' + (c.headAlign ?? '?') : ''}${c.kind === 'bar' ? ` · ${c.height}px tall · ${c.segments} segments` : ''}${c.kind === 'code' ? ' · fill ' + (c.fill ?? 'none') + ' · radius ' + (c.radius ?? '0') : ''} · ${c.snaps.slice(0, 8).map(dirShow).join(', ')}`).join('\n') + '\n' : '',
    keyframes.length ? '\n## Keyframes used\n' + keyframes.slice(0, 20).map(([v, k]) => `- ${css.keyframes(v)} · ${k}/${N}`).join('\n') : '',
    stateNotes.length ? '\n## Control states (forced through DevTools)\n' + stateNotes.join('\n\n') : '',
  ].join('\n')
  // loop 4 U8: a website run adds its `site` key and a "Website" part; a product run's digest is unchanged (R-14)
  const sweeps = dirs.map((d) => read(d, 'sweep.json'))
  const site = isSiteRun(run, sweeps.map((sweep) => ({ sweep }))) ? siteOf(snaps.map((s, i) => ({ ...s, sweep: sweeps[i] })), run) : null
  writeFileSync(join(run, 'app-digest.md'), site ? md + '\n' + siteMarkdown(site) : md)
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: snaps.map((s) => ({ dir: s.dir, url: s.url, title: s.title, snap: s.snap })), fonts, vars, keyframes, ...agg, themes, themeOnly: { dark: darkOnly }, shell, icons, recurring, logo, layouts: layouts.map(({ light, dark, ...l }) => l), regions: rg.regions, bars: rg.bars, components, ...(site ? { site } : {}) }, null, 2))
  const sys = (c) => themes.light[c].filter((r) => r.screens / Math.max(1, themes.light.screens) >= 0.5).length
  console.log(`${join(run, 'app-digest.md')}\n${N} screens (${lightSnaps.length} light, ${darkSnaps.length} dark) · light system values (on ≥ half): ${sys('type')} type styles, ${sys('ink')} inks, ${sys('fill')} fills, ${sys('radius')} radii, ${sys('shadow')} shadows, ${sys('transitions')} transitions · ${Object.values(darkOnly).flat().length} dark-only values · ${shell.length} shell elements · ${stateNotes.length} control state sets`)
  if (site) console.log(`Website: ${new Set(site.pageTypes.map((p) => p.type)).size} page types, ${site.sections.length} section types, ${site.breakpoints.rows.length} breakpoint rows, ${Object.keys(site.fluid).length} fluid roles${site.unswept.length ? ` · ${site.unswept.length} snap${site.unswept.length === 1 ? '' : 's'} without --widths` : ''} (the "Website" part of app-digest.md)`)
  // check round 1: the next steps, so the hidden Chrome and its throwaway profile are not left behind
  if (site) console.log(`Next: close ${run}, then write the canvas per references/website.md`)
}
