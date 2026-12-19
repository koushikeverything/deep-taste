// @ts-check
// loop 4 U8 (R-01–R-11, R-14, W6, W7): the website part of the app digest. lib/merge.mjs calls siteOf when the
// run is a website run (session.json says site: true, or a snap carries sweep.json) and adds its result as the
// `site` key of app-digest.json and siteMarkdown's text as the "Website" part of app-digest.md. A product run
// never reaches this file, so its digest stays byte for byte what it was.
// Inputs: R/pages.json (E pages), R/consent.json (the banner measured before the decline), and each snap's
// sweep.json (lib/sweep.mjs). Every page string (URLs, patterns, authored CSS, families, labels) is cleaned to
// one line and capped here, and JSON-quoted in the Markdown under DATA_NOTE. Nothing of page/copy.js's text
// reaches this file: sweep.json holds voice() patterns only.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_NOTE, clean, quote } from './digest-format.mjs'
import { pageType } from './pages.mjs'
import { RICH, WIDTHS } from './sweep.mjs'

const HEX = /^#[0-9a-f]{6}( @\d{1,3}%)?$/i
/** a colour as printed: bare when it is #rrggbb, else quoted */
const colour = (/** @type {unknown} */ c) => (typeof c === 'string' && HEX.test(c) ? c : c == null ? 'none' : quote(c, 60))
const hexOrNull = (/** @type {unknown} */ c) => (typeof c === 'string' && HEX.test(c) ? c : null)
const n = (/** @type {unknown} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
const median = (/** @type {number[]} */ xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : Math.round(((s[s.length / 2 - 1] + s[s.length / 2]) / 2) * 100) / 100) : null
}
/** @template T @param {T[]} xs @returns {T | null} the commonest value (first seen wins a tie) */
const mode = (xs) => {
  /** @type {Map<string, { v: T, k: number }>} */
  const m = new Map()
  for (const v of xs) if (v !== null && v !== undefined) { const key = JSON.stringify(v); const e = m.get(key) ?? { v, k: 0 }; e.k++; m.set(key, e) }
  return [...m.values()].sort((a, b) => b.k - a.k)[0]?.v ?? null
}
/** @param {string[]} xs @returns {Record<string, number>} */
const tally = (xs) => xs.reduce((o, x) => ((o[x] = (o[x] ?? 0) + 1), o), /** @type {Record<string, number>} */ ({}))
const tallyText = (/** @type {Record<string, number>} */ t) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'
/** a section type or our own label: bare when plain, else quoted */
const word = (/** @type {unknown} */ s) => (/^[a-z][a-z0-9 +:-]{0,40}$/i.test(String(s ?? '')) ? String(s) : quote(s, 40))
const cell = (/** @type {string} */ s) => String(s).replace(/\|/g, '\\|')
const norm = (/** @type {unknown} */ u) => {
  try {
    const x = new URL(String(u))
    return (x.origin + x.pathname).replace(/\/+$/, '').toLowerCase()
  } catch {
    return String(u ?? '')
  }
}
const readJson = (/** @type {string} */ f) => {
  try {
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null
  } catch {
    return null
  }
}

/** a section's background in a few words, from page/sections.js's measures (no page text) @param {any} b */
const bgWords = (b) => (b ? [hexOrNull(b.color), b.gradient ? `${word(b.gradient)} gradient` : null, b.pattern ? word(b.pattern) : null, b.image ? 'image' : null, b.media ? word(b.media) : null].filter(Boolean).join(' + ') || 'none' : 'none')

/**
 * Is this a website run? session.json says so, or a snap carries a sweep.
 * @param {string} run @param {any[]} snaps each with `sweep` (sweep.json or null)
 */
export function isSiteRun(run, snaps) {
  return readJson(join(run, 'session.json'))?.site === true || snaps.some((s) => s.sweep)
}

/**
 * U8: the `site` key. snaps: merge's snaps (dir, url, title, …) each with `sweep` read from sweep.json.
 * @param {any[]} snaps @param {string} run
 */
export function siteOf(snaps, run) {
  const pages = readJson(join(run, 'pages.json'))
  const consentFile = readJson(join(run, 'consent.json'))
  const swept = snaps.filter((s) => s.sweep && Array.isArray(s.sweep.at))
  const at = (/** @type {any} */ s, /** @type {number} */ w) => s.sweep.at.find((/** @type {any} */ a) => a.width === w) ?? null
  const rich = (/** @type {any} */ s) => at(s, RICH)

  // ---- page types: the pages.json samples, each matched to its snap; then any snapped page no sample names ----
  const typeRows = []
  const used = new Set()
  for (const x of pages?.samples ?? []) {
    const snap = snaps.find((s) => !used.has(s.dir) && norm(s.url) === norm(x.url)) ?? null
    if (snap) used.add(snap.dir)
    typeRows.push({ type: clean(x.type, 30), pattern: clean(x.pattern, 120), sample: clean(x.url, 300), snap: snap?.dir ?? null })
  }
  for (const s of snaps) if (!used.has(s.dir) && s.url) typeRows.push({ type: pageType(String(s.url)), pattern: null, sample: clean(s.url, 300), snap: s.dir })
  const pageTypes = typeRows.map((r) => {
    const s = swept.find((x) => x.dir === r.snap)
    const a = s ? rich(s) : null
    return { ...r, template: a ? a.sections.map((/** @type {any} */ x) => ({ type: x.type, height: n(x.box?.[3]) })) : null }
  })

  // ---- sections by type (1440 measures; grid columns at each width, through each section's 1440 partner) ----
  /** @type {Map<string, any>} */
  const byType = new Map()
  for (const s of swept) {
    const a = rich(s)
    if (!a) continue
    a.sections.forEach((/** @type {any} */ x, /** @type {number} */ i) => {
      const t = byType.get(x.type) ?? { type: x.type, count: 0, pages: new Set(), padTop: [], padBottom: [], theme: [], background: [], bleed: [], contentWidth: [], gap: [], grid: Object.fromEntries(WIDTHS.map((w) => [w, []])), widths: Object.fromEntries(WIDTHS.map((w) => [w, []])), dividers: 0, reasons: [] }
      t.count++
      t.pages.add(s.dir)
      t.padTop.push(n(x.pad?.[0]))
      t.padBottom.push(n(x.pad?.[1]))
      t.theme.push(x.theme === 'dark' ? 'dark' : 'light')
      t.background.push(bgWords(x.background))
      t.bleed.push(word(x.bleed ?? 'unpainted'))
      t.contentWidth.push(n(x.contentWidth))
      if (x.grid) t.gap.push(n(x.grid.gap?.[1]))
      if (x.dividers && (x.dividers.top || x.dividers.bottom || x.dividers.rules)) t.dividers++
      if (x.type === 'other' && t.reasons.length < 6) t.reasons.push(clean(x.reason, 160))
      for (const w of WIDTHS) {
        const other = at(s, w)
        const m = other?.sections.find((/** @type {any} */ y) => (w === RICH ? y === x : y.match === i))
        if (m) t.grid[w].push(m.grid?.columns ?? 1)
        if (m && Number.isFinite(m.contentWidth)) t.widths[w].push(m.contentWidth)
      }
      byType.set(x.type, t)
    })
  }
  const sections = [...byType.values()]
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
    .map((t) => ({
      type: t.type,
      count: t.count,
      pages: t.pages.size,
      padding: [median(t.padTop), median(t.padBottom)],
      theme: tally(t.theme),
      background: mode(t.background),
      bleed: mode(t.bleed),
      contentWidth: median(t.contentWidth),
      // U9: the content width at each width, for M check's six-width pass (null where no partner was found)
      contentWidths: Object.fromEntries(WIDTHS.map((w) => [w, t.widths[w].length ? median(t.widths[w]) : null])),
      gap: median(t.gap),
      grid: Object.fromEntries(WIDTHS.map((w) => [w, t.grid[w].length ? Math.round(/** @type {number} */ (median(t.grid[w]))) : null])),
      dividers: t.dividers,
      ...(t.reasons.length ? { reasons: t.reasons } : {}),
    }))

  // ---- breakpoints: authored union, rows merged by width ----
  const authored = [...new Set(swept.flatMap((s) => s.sweep.breakpoints?.authored ?? []).filter((x) => Number.isFinite(x)))].sort((a, b) => a - b)
  /** @type {Map<number, { width: number, from: number, to: number, authored: boolean, changes: Map<string, number>, pages: Set<string> }>} */
  const rowsBy = new Map()
  for (const s of swept)
    for (const r of s.sweep.breakpoints?.rows ?? []) {
      const e = rowsBy.get(r.width) ?? { width: n(r.width), from: n(r.from), to: n(r.to), authored: (r.authored ?? []).length > 0, changes: new Map(), pages: new Set() }
      for (const c of r.changes ?? []) e.changes.set(clean(c, 200), (e.changes.get(clean(c, 200)) ?? 0) + 1)
      e.pages.add(s.dir)
      rowsBy.set(r.width, e)
    }
  const breakpoints = { authored, rows: [...rowsBy.values()].sort((a, b) => a.width - b.width).map((r) => ({ width: r.width, from: r.from, to: r.to, authored: r.authored, pages: r.pages.size, changes: [...r.changes].map(([text, k]) => ({ text, pages: k })) })) }

  // ---- fluid type: each role from the first page that has it ----
  /** @type {Record<string, any>} */
  const fluid = {}
  for (const s of swept)
    for (const [role, r] of Object.entries(s.sweep.fluid?.roles ?? {})) {
      if (fluid[role] || !r) continue
      const fs = /** @type {any} */ (r).authored?.['font-size'] ?? null
      fluid[role] = {
        snap: s.dir,
        authored: fs ? { value: clean(fs.value, 200), resolved: clean(fs.resolved, 200), origin: clean(fs.origin, 20), selector: clean(fs.selector, 120), media: (fs.media ?? []).slice(0, 4).map((/** @type {unknown} */ m) => clean(m, 120)) } : null,
        fit: /** @type {any} */ (r).fit ? { value: /** @type {any} */ (r).fit.value, description: /** @type {any} */ (r).fit.description, maxError: /** @type {any} */ (r).fit.maxError } : null,
        sizes: Object.fromEntries((/** @type {any} */ (r).sizes ?? []).map((/** @type {any} */ x) => [x.width, x.px])),
        lineHeight: rich(s)?.type?.[role]?.lineHeight ?? null,
        tracking: rich(s)?.type?.[role]?.tracking ?? null,
      }
    }

  // ---- hero, header, footer (1440) ----
  const heroOn = (/** @type {any} */ s) => rich(s)?.sections?.[0]?.type === 'hero' && rich(s).sections[0].hero
  const heroSnap = swept.find(heroOn)
  const hero = heroSnap ? { snap: heroSnap.dir, ...rich(heroSnap).sections[0].hero, pages: swept.filter(heroOn).length } : null
  const headSnap = swept.find((s) => rich(s)?.header)
  const navRow = breakpoints.rows.find((r) => r.changes.some((c) => /^nav: .*menu.* → links/.test(c.text)))
  const header = headSnap ? { snap: headSnap.dir, ...rich(headSnap).header, collapsesBelow: navRow ? navRow.width : null } : null
  const footSnap = swept.find((s) => rich(s)?.footer)
  const footer = footSnap ? { snap: footSnap.dir, ...rich(footSnap).footer } : null

  // ---- surfaces and effects ----
  const effects = swept.map((s) => s.sweep.rich?.effects).filter(Boolean)
  const surfaces = {
    sectionThemes: tally(swept.flatMap((s) => (rich(s)?.sections ?? []).map((/** @type {any} */ x) => (x.theme === 'dark' ? 'dark' : 'light')))),
    themeOrder: swept.map((s) => ({ snap: s.dir, order: (rich(s)?.sections ?? []).map((/** @type {any} */ x) => (x.theme === 'dark' ? 'dark' : 'light')) })),
    selection: effects.find((e) => e.selection)?.selection ?? null,
    scrollbar: effects[0]?.scrollbar ?? null,
    cursors: effects[0]?.cursors ?? null,
    glass: effects.reduce((k, e) => k + n(e.glass?.count), 0),
    glassSample: effects.flatMap((e) => e.glass?.items ?? []).slice(0, 3).map((g) => ({ blur: g.blur, fill: hexOrNull(g.fill) ?? clean(g.fill, 40), where: clean(g.where, 30) })),
    gradientBorders: effects.reduce((k, e) => k + n(e.gradientBorders?.count), 0),
    glow: effects.reduce((k, e) => k + n(e.glow?.count), 0),
    blend: effects.reduce((o, e) => { for (const [m, k] of Object.entries(e.blend ?? {})) o[clean(m, 30)] = (o[clean(m, 30)] ?? 0) + n(k); return o }, /** @type {Record<string, number>} */ ({})),
    art: tally(effects.flatMap((e) => (e.art ?? []).flatMap((/** @type {any} */ a) => a.kinds ?? []).map((/** @type {unknown} */ k) => clean(k, 20)))),
    textEffects: swept.map((s) => s.sweep.rich?.textEffects).filter(Boolean).reduce((o, e) => ({ gradientText: o.gradientText + n(e.gradientText), stroke: o.stroke + n(e.stroke), shadow: o.shadow + n(e.shadow), mixedFamilies: o.mixedFamilies + n(e.mixedFamilies), highlights: o.highlights + (e.highlights?.length ?? 0) }), { gradientText: 0, stroke: 0, shadow: 0, mixedFamilies: 0, highlights: 0 }),
  }

  // ---- imagery and media (style, never the assets) ----
  const medias = swept.map((s) => s.sweep.rich?.media).filter(Boolean)
  const items = medias.flatMap((m) => m.items ?? []).filter((i) => i.guess !== 'icon')
  const media = {
    counts: medias.reduce((o, m) => { for (const [k, v] of Object.entries(m.counts ?? {})) o[k] = (o[k] ?? 0) + n(v); return o }, /** @type {Record<string, number>} */ ({})),
    kinds: tally(items.map((i) => clean(i.guess, 20))),
    frames: tally(items.filter((i) => i.frame).map((i) => clean(i.frame, 20))),
    ratio: mode(items.map((i) => clean(i.aspect ?? i.ratio, 20))),
    fit: mode(items.map((i) => (i.fit ? clean(i.fit, 20) : null))),
    radius: mode(items.map((i) => n(i.radius))),
    treatments: { border: items.filter((i) => i.border).length, shadow: items.filter((i) => i.shadow).length, mask: items.filter((i) => i.mask).length, clip: items.filter((i) => i.clip).length, filter: items.filter((i) => i.filter).length },
    videos: medias.flatMap((m) => m.videos ?? []).slice(0, 8).map((v) => ({ poster: !!v.poster, controls: !!v.controls, autoplay: !!v.autoplay, loop: !!v.loop, muted: !!v.muted, play: clean(v.play, 20) })),
    overlays: medias.reduce((k, m) => k + n(m.overlays), 0),
    drawn: medias.flatMap((m) => m.drawn ?? []).slice(0, 8).map((d) => ({ kind: clean(d.kind, 20), share: n(d.share), engine: d.engine ? clean(d.engine, 40) : null })),
    libraries: [...new Set(medias.flatMap((m) => m.libraries ?? []).map((l) => clean(l, 30)))],
    logos: medias.find((m) => m.logos)?.logos ?? null,
    spots: medias.reduce((k, m) => k + n(m.spots), 0),
  }

  // ---- components (R-09): one entry per kind, from the first page that has it, with its page count ----
  const comps = swept.map((s) => ({ dir: s.dir, c: s.sweep.rich?.components })).filter((x) => x.c)
  /** how much an instance shows: its leaves that are set (a toggle found, an item open…); the fullest one is kept */
  const filled = (/** @type {unknown} */ v) => (v === null || v === undefined || v === false || v === 0 ? 0 : typeof v === 'object' ? Object.values(/** @type {object} */ (v)).reduce((k, x) => k + filled(x), 0) : 1)
  const best = (/** @type {{ dir: string, v: any }[]} */ found) => found.reduce((a, b) => (filled(b.v) > filled(a.v) ? b : a), found[0])
  const firstOf = (/** @type {string} */ k) => { const found = comps.filter((x) => x.c[k]).map((x) => ({ dir: x.dir, v: x.c[k] })); if (!found.length) return null; const f = best(found); return { snap: f.dir, pages: found.length, ...f.v } }
  const listOf = (/** @type {string} */ k) => comps.flatMap((x) => (x.c[k] ?? []).map((/** @type {any} */ v) => ({ snap: x.dir, ...v }))).slice(0, 12)
  const cardOf = (/** @type {string} */ k) => { const found = comps.filter((x) => x.c.cards?.[k]).map((x) => ({ dir: x.dir, v: x.c.cards[k] })); if (!found.length) return null; const f = best(found); return { snap: f.dir, pages: found.length, ...f.v } }
  const components = { pricing: firstOf('pricing'), faq: firstOf('faq'), tabs: listOf('tabs'), carousels: listOf('carousels'), forms: listOf('forms'), language: firstOf('language'), code: listOf('code'), changelog: firstOf('changelog'), cards: { blog: cardOf('blog'), product: cardOf('product') } }

  // ---- the cookie banner (measured before it was declined) ----
  const consent = consentFile?.banner ? { result: clean(consentFile.result, 80), ...consentFile.banner, buttons: (consentFile.banner.buttons ?? []).slice(0, 4).map((/** @type {any} */ b) => ({ ...b, label: clean(b.label, 60) })) } : null

  // ---- voice (patterns only) and quality ----
  const voiced = swept.filter((s) => s.sweep.rich?.voice).sort((a, b) => n(b.sweep.rich.voice.headings?.count) + n(b.sweep.rich.voice.body?.count) - (n(a.sweep.rich.voice.headings?.count) + n(a.sweep.rich.voice.body?.count)))
  const voice = voiced.length ? { snap: voiced[0].dir, pages: voiced.length, ...voiced[0].sweep.rich.voice } : null
  const qs = swept.map((s) => s.sweep.rich?.quality).filter(Boolean)
  /** @type {Map<string, any>} */
  const pairs = new Map()
  for (const q of qs) for (const r of q.contrast ?? []) { const k = `${r.role}|${r.fg}|${r.bg}`; const e = pairs.get(k); if (!e || r.ratio < e.ratio) pairs.set(k, { ...r, role: clean(r.role, 30), fg: hexOrNull(r.fg) ?? clean(r.fg, 30), bg: hexOrNull(r.bg) ?? clean(r.bg, 30) }) }
  const quality = qs.length
    ? {
        contrast: [...pairs.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 12),
        failing: [...new Set(qs.flatMap((q) => q.failing ?? []).map((r) => clean(r, 30)))],
        fontFiles: Math.max(...qs.map((q) => n(q.fontFiles))),
        fontFormats: qs.reduce((o, q) => { for (const [k, v] of Object.entries(q.fontFormats ?? {})) o[clean(k, 20)] = Math.max(o[clean(k, 20)] ?? 0, n(v)); return o }, /** @type {Record<string, number>} */ ({})),
        imageFormats: qs.reduce((o, q) => { for (const [k, v] of Object.entries(q.imageFormats ?? {})) o[clean(k, 20)] = (o[clean(k, 20)] ?? 0) + n(v); return o }, /** @type {Record<string, number>} */ ({})),
        modernImages: median(qs.map((q) => q.modernImages).filter((x) => typeof x === 'number')),
        drawn: { area: Math.max(...qs.map((q) => n(q.drawn?.area))), firstScreen: Math.max(...qs.map((q) => n(q.drawn?.firstScreen))) },
        focusRules: qs.some((q) => q.focusRules !== null) ? Math.max(...qs.map((q) => n(q.focusRules))) : null,
      }
    : null

  return {
    origin: pages?.origin ? clean(pages.origin, 200) : null,
    source: pages?.source ? clean(pages.source, 30) : null,
    widths: [...WIDTHS],
    swept: swept.map((s) => s.dir),
    unswept: snaps.filter((s) => !s.sweep).map((s) => s.dir),
    pageTypes,
    sections,
    breakpoints,
    fluid,
    hero,
    header,
    footer,
    surfaces,
    media,
    components,
    consent,
    voice,
    quality,
  }
}

/**
 * U8: the "Website" part of app-digest.md, from siteOf's result.
 * @param {ReturnType<typeof siteOf>} s @returns {string}
 */
export function siteMarkdown(s) {
  const W = s.widths
  const out = [
    `\n# Website · ${s.pageTypes.length} page${s.pageTypes.length === 1 ? '' : 's'}, ${new Set(s.pageTypes.map((p) => p.type)).size} page types, ${s.swept.length} swept at ${W.join(', ')}`,
    DATA_NOTE,
    s.unswept.length ? `Not swept (snapped without --widths): ${s.unswept.map((d) => quote(d, 60)).join(', ')}. Their sections, widths and fluid type are missing below.` : '',
  ]
  out.push('\n## Page types', `Template: the section types top to bottom at ${RICH}, with heights. Each page type needs a \`Layout · <page type>\` piece, or a coverage.md line.`, '| type | pattern | sample | snap | template at 1440 |', '| --- | --- | --- | --- | --- |')
  for (const p of s.pageTypes) out.push(`| ${word(p.type)} | ${p.pattern ? cell(quote(p.pattern, 120)) : '—'} | ${cell(quote(p.sample, 200))} | ${p.snap ? cell(quote(p.snap, 60)) : 'not snapped'} | ${p.template ? p.template.map((t) => `${word(t.type)} ${t.height}`).join(' · ') : 'no sweep'} |`)

  out.push('\n## Sections by type', `Measured at ${RICH}; grid is the median column count at each width (${W.join(' / ')}). Each type needs a \`data-section\` piece, or a coverage.md line.`, '| type | count | pages | padding top/bottom | theme | background | bleed | content width | gap | grid by width | dividers |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const t of s.sections) out.push(`| ${word(t.type)} | ${t.count} | ${t.pages} | ${t.padding[0] ?? '?'} / ${t.padding[1] ?? '?'} | ${tallyText(t.theme)} | ${t.background} | ${t.bleed} | ${t.contentWidth ?? '?'} | ${t.gap ?? '—'} | ${W.map((w) => t.grid[w] ?? '–').join(' / ')} | ${t.dividers} |`)
  if (s.sections.some((t) => Object.values(t.contentWidths ?? {}).some((x) => x !== null))) out.push(`Content width at each width (${W.join(' / ')}): ${s.sections.map((t) => `${word(t.type)} ${W.map((w) => t.contentWidths?.[w] ?? '–').join(' / ')}`).join(' · ')}`)
  const others = s.sections.find((t) => t.type === 'other')
  if (others?.reasons) out.push('\n### Other sections (F-07: each fits no type)', ...others.reasons.map((r) => `- ${r}`))

  out.push('\n## Breakpoints', `Authored (@media, through DevTools): ${s.breakpoints.authored.length ? s.breakpoints.authored.join(', ') : 'none read (F-03: changes below are from the measures alone)'}`)
  if (s.breakpoints.rows.length) {
    out.push('| at | seen between | authored | what changes (pages) |', '| --- | --- | --- | --- |')
    for (const r of s.breakpoints.rows) out.push(`| ${r.width} | ${r.from}–${r.to} | ${r.authored ? 'yes' : 'no'} | ${cell(r.changes.map((c) => `${c.text} (${c.pages})`).join('; '))} |`)
  } else out.push('Nothing measured changes between the widths.')

  const roles = Object.entries(s.fluid)
  if (roles.length) {
    out.push('\n## Fluid type', `authored: the font-size rule that wins at ${RICH}; fit: a clamp() reproducing the measured sizes within ±1px, or the steps when none does. Sizes in px at ${W.join(' / ')}.`, '| role | authored | fit | sizes | line height | tracking |', '| --- | --- | --- | --- | --- | --- |')
    for (const [role, r] of roles) out.push(`| ${word(role)} | ${r.authored ? cell(quote(r.authored.resolved || r.authored.value, 120)) + (r.authored.media.length ? ' @ ' + cell(r.authored.media.map((m) => quote(m, 60)).join(', ')) : '') : 'none read'} | ${r.fit ? cell(r.fit.value ?? r.fit.description) : '—'} | ${W.map((w) => r.sizes[w] ?? '–').join(' / ')} | ${r.lineHeight ?? '?'} | ${r.tracking ?? 0} |`)
  }

  if (s.hero) {
    const h = s.hero
    const cta = (/** @type {any} */ c) => (c ? `${word(c.kind)} ${c.height}px tall, radius ${c.radius}, fill ${colour(c.fill)}${c.border ? ', border ' + quote(c.border, 40) : ''}` : 'none')
    out.push('\n## Hero', `From ${quote(h.snap, 60)} (a hero on ${h.pages} page${h.pages === 1 ? '' : 's'}).`, `- Headline: ${h.headline.size}px / ${h.headline.lineHeight}, weight ${h.headline.weight}, tracking ${h.headline.tracking}px, ${h.headline.lines} line${h.headline.lines === 1 ? '' : 's'}, about ${h.headline.measure} characters a line, ${word(h.headline.align)}, ${h.headline.width}px wide`, `- Subheading: ${h.sub ? `${h.sub.size}px, ${h.sub.lines} line${h.sub.lines === 1 ? '' : 's'} of about ${h.sub.measure} characters, ${colour(h.sub.colour)}` : 'none'}`, `- Calls to action: ${h.ctas.count}; primary ${cta(h.ctas.primary)}; secondary ${cta(h.ctas.secondary)}`, `- Media: ${word(h.media)} · fills ${Math.round(h.firstScreen * 100)}% of the first screen`)
  }

  if (s.header || s.footer) {
    out.push('\n## Header and footer')
    const h = s.header
    if (h) out.push(`- Header: ${h.height}px tall, ${h.sticky ? 'sticky' : 'static'}, ${h.transparent ? 'transparent' : 'filled ' + colour(h.surface)}, ${word(h.theme)}, ${h.navItems} nav items, ${h.logo ? 'a logo' : 'no logo'}, CTA ${h.cta ? `${word(h.cta.kind)} ${h.cta.height}px radius ${h.cta.radius} fill ${colour(h.cta.fill)}` : 'none'}${h.collapsesBelow ? ` · the nav becomes a menu button below ${h.collapsesBelow}` : ''}`)
    if (h?.announcement) out.push(`- Announcement bar: ${h.announcement.height}px, ${colour(h.announcement.surface)} (${word(h.announcement.theme)})${h.announcement.link ? ', a link' : ''}${h.announcement.dismiss ? ', dismissable' : ''}`)
    const f = s.footer
    if (f) out.push(`- Footer: ${f.columns} link columns, ${f.links} links, ${word(f.theme ?? 'light')}${f.legal ? `, legal row ${f.legal.height}px tall, ${f.legal.bottom}px from the bottom` : ', no legal row found'}`)
  }

  const sf = s.surfaces
  out.push('\n## Surfaces and effects', `- Section themes: ${tallyText(sf.sectionThemes)}; per page: ${sf.themeOrder.map((t) => `${quote(t.snap, 40)} ${t.order.join(' ') || '—'}`).join(' · ')}`, `- Background art: ${tallyText(sf.art)} · blend modes: ${tallyText(sf.blend)}`, `- Glass: ${sf.glass}${sf.glassSample.length ? ' (' + sf.glassSample.map((g) => `blur ${g.blur}, ${colour(g.fill)}`).join('; ') + ')' : ''} · gradient borders: ${sf.gradientBorders} · glow: ${sf.glow}`, `- Selection: ${sf.selection ? `${colour(sf.selection.colour)} on ${colour(sf.selection.background)}` : 'browser default'} · scrollbar: ${sf.scrollbar ? `${sf.scrollbar.width ?? '?'} ${colour(sf.scrollbar.colour)}` : 'default'} · cursors: ${sf.cursors ? Object.entries(sf.cursors).map(([k, v]) => `${word(k)} ${typeof v === 'number' || typeof v === 'boolean' ? v : quote(v, 30)}`).join(', ') : 'none'}`, `- Text effects: gradient text ${sf.textEffects.gradientText}, outlined ${sf.textEffects.stroke}, shadow ${sf.textEffects.shadow}, highlighted words ${sf.textEffects.highlights}, mixed families ${sf.textEffects.mixedFamilies}`)

  const m = s.media
  out.push('\n## Imagery and media (style only; no asset is saved)', `- Kinds (a suggestion: confirm on the crops): ${tallyText(m.kinds)} · frames: ${tallyText(m.frames)}`, `- Treatment: commonest ratio ${m.ratio === null ? '?' : quote(m.ratio, 20)}, object-fit ${m.fit === null ? '?' : word(m.fit)}, radius ${m.radius ?? 0}px · with border ${m.treatments.border}, shadow ${m.treatments.shadow}, mask ${m.treatments.mask}, clip-path ${m.treatments.clip}, filter ${m.treatments.filter}`, `- Counts: ${tallyText(m.counts)}`, `- Video: ${m.videos.length ? m.videos.map((v) => `${word(v.play)}${v.autoplay ? ' autoplay' : ''}${v.muted ? ' muted' : ''}${v.loop ? ' loop' : ''}${v.controls ? ' controls' : ''}${v.poster ? ' poster' : ''}`).join('; ') : 'none'}${m.overlays ? ` · ${m.overlays} play button${m.overlays === 1 ? '' : 's'} over a still` : ''}`, `- Drawn (described, never captured): ${m.drawn.length ? m.drawn.map((d) => `${word(d.kind)} ${Math.round(d.share * 100)}% of the screen${d.engine ? ' ' + quote(d.engine, 30) : ''}`).join('; ') : 'none'}${m.libraries.length ? ' · libraries ' + m.libraries.map((l) => word(l)).join(', ') : ''}`, `- Logo wall: ${m.logos ? `${m.logos.count} logos, ${m.logos.height}px tall${m.logos.monochrome ? ', monochrome' : ''} (each a placeholder in the canvas)` : 'none'} · spot illustrations: ${m.spots}`)

  const c = s.components
  const lines = []
  if (c.pricing) lines.push(`- Pricing: ${c.pricing.plans} plan cards, radius ${c.pricing.cards?.[0]?.radius ?? '?'}, fill ${colour(c.pricing.cards?.[0]?.fill)}; highlighted plan ${c.pricing.highlighted ? `${c.pricing.highlighted.index + 1} by ${c.pricing.highlighted.how.map(word).join(', ')}` : 'none'}; toggle ${c.pricing.toggle ? `${word(c.pricing.toggle.kind)} ${c.pricing.toggle.options.map((o) => quote(o, 60)).join(' / ')}` : 'none'}`)
  if (c.faq) lines.push(`- FAQ: ${c.faq.count} items (${word(c.faq.kind)}), ${c.faq.open} open, ${c.faq.item.divider ? 'divided' : 'no dividers'}, gap ${c.faq.item.gap ?? '?'}px, marker ${word(c.faq.marker)}; open item fill ${colour(c.faq.openItem?.fill)}`)
  for (const t of c.tabs.slice(0, 4)) lines.push(`- Tabs: ${t.count} (${word(t.orientation)}) ${t.labels.map((l) => quote(l, 60)).join(', ')}; selected ink ${colour(t.selected.ink)} fill ${colour(t.selected.fill)}${t.selected.border ? ' border ' + quote(t.selected.border, 40) : ''} weight ${t.selected.weight}; rest ink ${colour(t.rest.ink)}`)
  for (const r of c.carousels.slice(0, 4)) lines.push(`- Carousel: ${word(r.how)}, ${r.items} items, ${r.visible} in view${r.snap ? ', snap ' + quote(r.snap, 30) : ''}; controls ${r.controls.prevNext ? 'previous/next' : 'none'}${r.controls.dots ? `, ${r.controls.dots} dots` : ''}`)
  for (const f of c.forms.slice(0, 6)) lines.push(`- Form (${word(f.kind)}, never submitted): ${f.fields.map((x) => `${word(x.type)} ${x.height}px r${x.radius}`).join(', ')}; button ${f.button ? `${quote(f.button.label, 60)} fill ${colour(f.button.fill)} r${f.button.radius} ${f.button.height}px` : 'none'}${f.inline ? '; inline' : ''}`)
  if (c.language) lines.push(`- Language switcher: ${word(c.language.kind)} in the ${word(c.language.place)}, ${c.language.options} options`)
  for (const k of c.code.slice(0, 4)) lines.push(`- Code: ${k.tabs ? `${k.tabs} tabs ${k.labels.map((l) => quote(l, 60)).join(', ')}` : 'no tabs'}; fill ${colour(k.fill)}, radius ${k.radius}, font ${quote(k.font, 80)}${k.copy ? ', a copy button' : ''}`)
  if (c.changelog) lines.push(`- Changelog: ${c.changelog.entries} dated entries, ${c.changelog.gap}px apart`)
  for (const [k, v] of Object.entries(c.cards)) if (v) lines.push(`- ${k === 'blog' ? 'Blog' : 'Product'} cards: ${v.count}, image ratio ${v.ratio ?? '?'}, radius ${v.radius} (image ${v.imageRadius ?? '?'}), ${v.border ? 'border ' + quote(v.border, 40) : 'no border'}${v.shadow ? ', shadow' : ''}; meta: ${Object.entries(v.meta).filter(([, x]) => x).map(([m, x]) => (typeof x === 'number' ? `${m} ${x}` : m)).join(', ') || 'none'}`)
  out.push('\n## Components (R-09; each needs a piece, or a coverage.md line)', ...(lines.length ? lines : ['None found.']))

  out.push('\n## Cookie banner (measured before it was declined; never accepted)')
  if (s.consent) {
    const b = /** @type {any} */ (s.consent)
    out.push(`- ${word(b.place)} (${word(b.position)}), box ${(b.box ?? []).join(',')}, fill ${quote(b.fill, 40)}, ink ${quote(b.ink, 40)}, radius ${quote(b.radius, 20)}${b.shadow ? ', shadow ' + quote(b.shadow, 80) : ''}, padding ${(b.padding ?? []).join(' ')}, type ${quote(b.font, 100)}`, ...(b.buttons ?? []).map((/** @type {any} */ x) => `- button ${quote(x.label, 60)}: fill ${quote(x.fill, 40)}, ink ${quote(x.ink, 40)}, radius ${quote(x.radius, 20)}, border ${quote(x.border, 60)}`))
  } else out.push('None measured.')

  if (s.voice) {
    const v = /** @type {any} */ (s.voice)
    const pc = (/** @type {number} */ x) => `${Math.round(n(x) * 100)}%`
    out.push('\n## Voice (patterns only: the canvas describes the voice and never carries the site\'s words)', `From ${quote(v.snap, 60)}.`, `- Headings: ${v.headings.count}, ${word(v.headings.case.main ?? 'none')} case, median ${v.headings.words.median} words, ending: period ${pc(v.headings.ending.period)}, question ${pc(v.headings.ending.question)}; you/your in ${pc(v.headings.secondPerson)}`, `- Body: median ${v.body.sentenceWords.median} words a sentence (p90 ${v.body.sentenceWords.p90}); you/your in ${pc(v.body.secondPerson)}, we/our in ${pc(v.body.firstPersonPlural)}`, `- Calls to action: ${v.ctas.count}, ${word(v.ctas.case.main ?? 'none')} case, median ${v.ctas.words.median} words, verb first ${pc(v.ctas.verbFirst)}, "free" ${pc(v.ctas.free)}, an arrow ${pc(v.ctas.arrow)}`, `- Eyebrows: ${v.eyebrows.count} (${pc(v.eyebrows.perHeading)} of headings), ${word(v.eyebrows.case.main ?? 'none')} case`, `- Numbers: in ${pc(v.numbers.blocks)} of blocks; percentages ${v.numbers.percent}, prices ${v.numbers.currency}, multipliers ${v.numbers.multiplier}, large numbers ${v.numbers.large}`)
  }

  if (s.quality) {
    const q = s.quality
    out.push('\n## Quality', `- Contrast (lowest first): ${q.contrast.slice(0, 6).map((r) => `${word(r.role)} ${colour(r.fg)} on ${colour(r.bg)} ${r.ratio} ${r.level}`).join('; ') || 'none read'}${q.failing.length ? ` · failing: ${q.failing.map(word).join(', ')}` : ''}`, `- Fonts: ${q.fontFiles} files (${tallyText(q.fontFormats)}) · images: ${tallyText(q.imageFormats)}${q.modernImages !== null ? `, ${Math.round(q.modernImages * 100)}% modern formats` : ''}`, `- Drawn: ${Math.round(q.drawn.area * 100)}% of the page, ${Math.round(q.drawn.firstScreen * 100)}% of the first screen · focus rules: ${q.focusRules ?? 'none readable'}`)
  }
  return out.filter((l) => l !== '').join('\n') + '\n'
}
