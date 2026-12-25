// @ts-check
// A-09: `M blueprint <taste/slug> --run <R>` writes the measured layout of a website run straight into the
// canvas folder as blueprint.md: per page type, at 1440 and on a phone, every section's space above, height,
// ground and columns, and what it holds (texts, pills, buttons, cards, media) with positions, sizes, weights
// and colours. The 1.4.0 benchmark lost these numbers between the run and the canvas, where an agent retyped
// them; here nothing is retyped. Measures and font names only: no text, picture, link or logo of the site is in it (W7).
// Each item has a key (home.3.2: page type, section, item). A canvas element drawn from it carries
// data-el="home.3.2", and `M check` holds the element to the item (elementChecks).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { deltaE, rgba } from './audit.mjs'
import { quote } from './digest-format.mjs'
import { faceTable, writeInside } from './fonts.mjs'
import { scrub } from './scrub.mjs'
import { gapBefore } from './site-digest.mjs'
import { headerMoves, motionPatterns, readMotionFile, sectionMoves } from './motion-digest.mjs'
import { SECTION_TYPES } from './sections.mjs'
import { PHONE_W, RICH } from './sweep.mjs'

const read = (/** @type {string} */ f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }
const num = (/** @type {unknown} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const WORD = /^[a-z][a-z0-9 -]{0,30}$/i
const word = (/** @type {unknown} */ s, none = '') => (WORD.test(String(s ?? '')) ? String(s) : none)
const HEX = /^#[0-9a-f]{6}( @\d{1,3}%)?$/i
const hex = (/** @type {unknown} */ c) => (HEX.test(String(c ?? '')) ? String(c) : null)

// closed lists: a page can name its own elements (<acme-price>) and patch what it reports, so no word of its choosing is printed
const KINDS = ['text', 'pill', 'button', 'card', 'media', 'rule', 'frame', 'icon', 'logo', 'menu'], CASES = ['none', 'uppercase', 'lowercase', 'capitalize'], LINES = ['none', 'underline', 'line-through', 'overline']
const ALIGNS = ['start', 'left', 'center', 'right', 'end', 'justify']
const TAGS = 'h1 h2 h3 h4 h5 h6 p a span div li label button strong em b i small sup sub time code pre blockquote cite q dt dd td th figcaption summary legend address mark img picture video canvas svg iframe object embed'.split(' ')
const one = (/** @type {string[]} */ list, /** @type {unknown} */ v, /** @type {string} */ none) => (list.includes(String(v)) ? String(v) : none)

/** @typedef {{ kind: string, tag: string, box: number[], n: number, size: number | null, lineHeight: number | null, weight: number | null, tracking: number, colour: string | null, align: string, transform: string, line: string, fill: string | null, border: { w: number, colour: string, all: boolean } | null, radius: number | null, columns: number | null, gap: number | null, step: number | null, font: string | null, face?: import('./wordmark.mjs').Mark, tile?: { box: number[], fill: string, radius: number } }} Item */
/** 1.4.5: the open faces near a drawn wordmark, as kept in sweep.json: names of our own table, numbers and a hex colour @param {any} f @returns {import('./wordmark.mjs').Mark | null} */
function faceOf(f) {
  if (!f || !Array.isArray(f.names) || num(f.size) === null || num(f.weight) === null) return null
  const table = faceTable(), names = f.names.filter((/** @type {unknown} */ n) => typeof n === 'string' && Object.hasOwn(table, n)).slice(0, 3)
  return names.length ? { names, weight: f.weight, serif: f.serif === true, contrast: /** @type {any} */ (one(['high', 'some', 'low'], f.contrast, 'some')), caps: f.caps === true, size: f.size, tracking: num(f.tracking) ?? 0, ink: hex(f.ink) } : null
}
/** An outline entry as kept in sweep.json, reduced to numbers, hex colours and plain words. @param {any} o @returns {Item | null} */
function itemOf(o) {
  if (!o || !Array.isArray(o.box) || o.box.length !== 4 || !o.box.every((/** @type {unknown} */ v) => num(v) !== null)) return null
  const border = o.border && hex(o.border.colour) && num(o.border.w) !== null ? { w: o.border.w, colour: o.border.colour, all: !!o.border.all } : null
  const boxed = (/** @type {any} */ b) => Array.isArray(b) && b.length === 4 && b.every((/** @type {unknown} */ v) => num(v) !== null)
  const tile = o.tile && hex(o.tile.fill) && boxed(o.tile.box) ? { box: o.tile.box, fill: o.tile.fill, radius: num(o.tile.radius) ?? 0 } : null
  const face = o.kind === 'logo' ? faceOf(o.face) : null
  return { ...(tile ? { tile } : {}), ...(face ? { face } : {}), kind: one(KINDS, o.kind, 'text'), tag: one(TAGS, o.tag, ''), box: o.box, n: num(o.n) ?? 1, size: num(o.size), lineHeight: num(o.lineHeight), weight: num(o.weight), tracking: num(o.tracking) ?? 0, colour: hex(o.colour), align: one(ALIGNS, o.align, ''), transform: one(CASES, o.transform, 'none'), line: one(LINES, o.line, 'none'), fill: hex(o.fill), border, radius: num(o.radius), columns: num(o.columns), gap: num(o.gap), step: num(o.step), font: /^[\w][\w-]*( [\w-]+){0,4}$/.test(String(o.font ?? '')) ? String(o.font) : null }
}

/** @typedef {{ type: string, at: number, before: number, height: number, repeat: number, surface: string | null, cover: string | null, theme: string, gradient?: string | null, contentWidth: number | null, grid: { columns: number, gap: number | null } | null, items: { key: string, item: Item }[] }} BpSection */
/** @typedef {{ height: number, surface: string | null, transparent: boolean, items: { key: string, item: Item }[] }} BpHeader */
/** @typedef {{ type: string, snap: string, alike?: string[], unwatched?: string | null, motion?: any, keyOf?: Map<any, string>, header: { height: number, surface: string | null, transparent: boolean, items: { key: string, item: Item }[] } | null, desktop: BpSection[], phone: BpSection[], phoneHeader?: BpHeader | null, menu?: { box: number[], surface: string | null, theme: string, items: { key: string, item: Item }[] } | null }} BpPage */

/**
 * The pages of a run with keyed items: the first snapped sample of each page type, then (1.4.2) every other one
 * whose sections run in another order (or, untyped, are laid out another way), as <type>-2, <type>-3 (three unlike pages can all be typed "other").
 * @param {string} run @returns {BpPage[]}
 */
export function blueprintPages(run) {
  const site = read(join(run, 'app-digest.json'))?.site
  if (!site) throw new Error(`No website part in ${join(run, 'app-digest.json')}: blueprint is for a website run (open --site, snap --widths, then \`node explore.mjs merge ${run}\`).`)
  /** @type {BpPage[]} */
  const out = []
  const root = join(run, 'snaps')
  /** @type {Map<string, string[]>} */
  const seen = new Map()
  /** 1.5.1: what each kept page is made of, to tell another page of its kind in the same order from one that only shares the order @type {{ order: string, kind: string, parts: Set<string>, page: BpPage }[]} */
  const kept = []
  const have = new Set(existsSync(root) ? readdirSync(root) : [])
  // loop 5: every recorded page, in the digest's order, so that both name a pattern the same
  const recorded = (Array.isArray(site.motion?.recorded) ? site.motion.recorded : []).map(String).filter((/** @type {string} */ d) => have.has(d)).map((/** @type {string} */ dir) => ({ dir, motion: readMotionFile(join(root, dir)) })).filter((/** @type {any} */ r) => r.motion)
  const { keyOf, patterns } = motionPatterns(recorded)
  if (site.motion && JSON.stringify(patterns.map((p) => [p.key, p.values])) !== JSON.stringify((site.motion.patterns ?? []).map((/** @type {any} */ p) => [p?.key, p?.values]))) throw new Error(`The motion recorded in this run is not what the digest holds (a page was recorded again?): run \`node explore.mjs merge ${run}\` first.`)
  for (const p of site.pageTypes ?? []) {
    const kind = /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(p.type)) ? String(p.type) : 'other'
    if (!p.snap || !have.has(p.snap) || out.length >= 16) continue
    const sw = scrub(read(join(root, p.snap, 'sweep.json'))?.at ?? null, { depth: 10, items: 200 })
    if (!Array.isArray(sw)) continue
    const order = (sw.find((/** @type {any} */ a) => a?.width === RICH)?.sections ?? []).map((/** @type {any} */ s) => (s?.type === 'other' ? `other ${num(s.contentWidth)} ${num(s.grid?.columns) ?? 1}` : s?.type)).join('|')
    const alikes = seen.get(kind) ?? []
    const parts = partsOf(sw)
    const twin = kept.find((k) => k.kind === kind && k.order === order && shareOf(k.parts, parts) >= 0.4)
    if (twin) { (twin.page.alike ??= []).push(String(p.snap)); continue }
    seen.set(kind, [...alikes, order])
    const type = alikes.length ? `${kind}-${alikes.length + 1}` : kind
    const at = (/** @type {number} */ w) => sw.find((/** @type {any} */ a) => a?.width === w && Array.isArray(a.sections))
    const sectionsAt = (/** @type {number} */ w, /** @type {string} */ mark) => {
      const a = at(w)
      if (!a) return []
      /** @type {BpSection[]} */
      const list = []
      a.sections.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
        const before = gapBefore(a, i), height = num(s.box?.[3]) ?? 0
        const last = list[list.length - 1]
        // rows of one shape (a list of posts) are one line with a count
        const items = (s.outline ?? []).map(itemOf).filter(Boolean)
        const alike = (/** @type {Item} */ a, /** @type {Item} */ b) => a.kind === b.kind && a.size === b.size && a.weight === b.weight && a.colour === b.colour && a.fill === b.fill && a.border?.colour === b.border?.colour && (Math.abs(a.box[0] - b.box[0]) <= 6 || /^(right|center|end)$/.test(a.align))
        if (last && last.type === s.type && Math.abs(last.height - height) <= 4 && before <= 1 && last.surface === hex(s.surface) && items.length === last.items.length && items.every((/** @type {Item} */ x, /** @type {number} */ k) => alike(last.items[k].item, x))) { last.repeat++; return }
        list.push({
          type: one([...SECTION_TYPES], s.type, 'other'), at: i + 1, before, height, repeat: 1, surface: hex(s.surface), cover: s.background?.image === true ? 'a picture' : one(['video', 'canvas', 'svg'], s.background?.media, '') || (one(['mesh', 'radial', 'conic', 'linear'], s.background?.gradient, '') && 'a gradient') || null, theme: s.theme === 'dark' ? 'dark' : 'light', gradient: gradientOf(s.background?.line), contentWidth: num(s.contentWidth),
          grid: s.grid && num(s.grid.columns) ? { columns: s.grid.columns, gap: num(s.grid.gap?.[1]) } : null,
          items: items.map((/** @type {Item} */ item, /** @type {number} */ k) => ({ key: `${type}${mark}.${i + 1}.${k + 1}`, item })),
        })
      })
      return list
    }
    const keyed = (/** @type {any} */ list, /** @type {string} */ at) => (Array.isArray(list) ? list : []).map(itemOf).filter(Boolean).map((/** @type {any} */ item, /** @type {number} */ k) => ({ key: `${type}${at}.${k + 1}`, item }))
    /** @returns {BpHeader | null} */
    const headAt = (/** @type {number} */ w, /** @type {string} */ mark) => { const h = at(w)?.header; return h ? { height: num(h.height) ?? 0, surface: hex(h.surface), transparent: h.transparent === true, items: keyed(h.outline, mark) } : null }
    const m = at(PHONE_W)?.menu, moves = recorded.find((r) => r.dir === p.snap)?.motion
    /** @type {BpPage} */
    const page = ({
      type, snap: String(p.snap), ...(moves ? { motion: moves, keyOf } : Array.isArray(site.unrecorded) && site.unrecorded.some((/** @type {any} */ u) => u?.snap === p.snap) ? { unwatched: String((site.unrecorded.find((/** @type {any} */ u) => u?.snap === p.snap) ?? {}).signs ?? '').replace(/[^\w ,]/g, '').slice(0, 120) } : {}), header: headAt(RICH, '.0'),
      desktop: sectionsAt(RICH, ''), phone: sectionsAt(PHONE_W, '@375'),
      // 1.4.3: the phone's own header, and its menu when the walk opened it
      phoneHeader: headAt(PHONE_W, '@375.0'),
      menu: m && Array.isArray(m.box) && m.box.length === 4 && m.box.every((/** @type {unknown} */ v) => num(v) !== null) ? { box: m.box, surface: hex(m.surface), theme: m.theme === 'dark' ? 'dark' : 'light', items: keyed(m.outline, '@375.menu') } : null,
    })
    out.push(page)
    kept.push({ order, kind, parts, page })
  }
  // 1.4.5: the wordmark is read at 1440; the phone's is the same drawing, at its own size there
  for (const p of out) {
    const d = p.header?.items.find((x) => x.item.kind === 'logo')?.item, m = p.phoneHeader?.items.find((x) => x.item.kind === 'logo')?.item
    if (!d?.face || !m || m.face || Math.abs(m.box[2] / m.box[3] / (d.box[2] / d.box[3]) - 1) > 0.15) continue
    m.face = { ...d.face, size: Math.round(((d.face.size * m.box[3]) / d.box[3]) * 10) / 10 }
  }
  return out
}

/** 1.5.1: what a page holds at 1440: per section, the kinds of thing in it with their sizes and fills @param {any[]} sw */
const partsOf = (sw) => new Set((sw.find((a) => a?.width === RICH)?.sections ?? []).flatMap((/** @type {any} */ s, /** @type {number} */ i) => (s?.outline ?? []).map((/** @type {any} */ o) => [i, o?.kind, num(o?.size), o?.fill ?? '', num(o?.columns)].join('|'))))
/** how much of two pages is the same, 0 to 1 @param {Set<string>} a @param {Set<string>} b */
const shareOf = (a, b) => { const both = [...a].filter((x) => b.has(x)).length, all = a.size + b.size - both; return all ? both / all : 1 }

/** 1.5.1: how a page opens: the sections that begin on its first screen, with their keyed items @param {BpPage} p @returns {BpSection[]} */
export function openingOf(p) {
  const out = []
  let y = p.header?.height ?? 0
  for (const s of p.desktop) { y += s.before; if (y > 700 && out.length) break; out.push(s); y += s.height * s.repeat; if (y >= 900) break }
  return out
}
/** 1.5.1: each kind of page opens in its own way: one that no piece draws from is pointed at @param {BpPage[]} pages @param {{ els?: any[] }[]} pieces @param {string} [coverage] */
export function openingChecks(pages, pieces, coverage = '') {
  const drawn = new Set(pieces.flatMap((p) => (p.els ?? []).map((e) => String(e.key))))
  const left = pages.filter((p) => !(/-\d+$/.test(p.type) && !/^other-/.test(p.type))).filter((p) => {
    const keys = openingOf(p).flatMap((s) => s.items.map((i) => i.key))
    return keys.length && !keys.some((k) => drawn.has(k)) && !new RegExp(`^\\s*(?:[-*]\\s*)?(?:opening|page-type)\\s+${p.type}\\s*·\\s*skipped:\\s*\\S`, 'im').test(coverage)
  }).map((p) => p.type)
  return left.length ? [`How ${left.length > 1 ? 'these pages open' : 'this page opens'} is drawn in no piece: ${left.join(', ')}. Draw each one's first screen as an “Opening · <page type>” piece, with its keys from blueprint.md, or add “opening <page type> · skipped: <why>” to coverage.md.`] : []
}

/** every keyed item of the pages @param {BpPage[]} pages @returns {Map<string, Item>} */
export const blueprintItems = (pages) => new Map(pages.flatMap((p) => [...(p.header?.items ?? []), ...p.desktop.flatMap((s) => s.items), ...p.phone.flatMap((s) => s.items), ...(p.phoneHeader?.items ?? []), ...(p.menu?.items ?? [])]).map((x) => [x.key, x.item]))

/** 1.4.4: a band's plain gradient as CSS, from numbers and hex colours only @param {any} l @returns {string | null} */
const gradientOf = (l) => {
  if (!l || num(l.angle) === null || !Array.isArray(l.stops) || l.stops.length < 2 || l.stops.length > 5) return null
  const at = l.stops.map((/** @type {any} */ x) => (Array.isArray(x) && /^#[0-9a-f]{6}$/i.test(String(x[0])) ? `${x[0]}${num(x[1]) !== null ? ` ${x[1]}%` : ''}` : null))
  return at.includes(null) ? null : `linear-gradient(${l.angle}deg, ${at.join(', ')})`
}

/** One item as a line of measures. @param {string} key @param {Item} i @param {string[]} fonts */
function line(key, i, fonts) {
  const [x, y, w, h] = i.box
  const bits = [`x ${x}, y ${y}, ${w}×${h}`]
  if (i.size !== null) bits.push(`${i.size}px${i.lineHeight !== null ? `/${i.lineHeight}` : ''} weight ${i.weight ?? '?'}${i.font && fonts.length > 1 && fonts.includes(i.font) ? ` F${fonts.indexOf(i.font) + 1}` : ''}${i.tracking ? ` tracking ${i.tracking}em` : ''}`, `ink ${i.colour ?? '?'}`)
  if (i.transform !== 'none') bits.push(i.transform)
  if (i.line !== 'none') bits.push(i.line)
  if (i.align === 'center' || i.align === 'right' || i.align === 'end') bits.push(i.align)
  if (i.kind === 'button' || i.kind === 'pill' || i.kind === 'card') bits.push(i.fill ? `fill ${i.fill}` : 'no fill', i.border ? `border ${i.border.w}px ${i.border.colour}${i.border.all ? '' : ' (rule, not all sides)'}` : 'no border')
  if (i.kind === 'rule' || i.kind === 'frame' || i.kind === 'icon') bits.push(i.fill ?? 'colour not read')
  if (i.kind === 'logo' && i.face) {
    const f = i.face
    bits.push(`a wordmark: set your own name, or an invented one, in ${f.names[0]} ${f.weight}, about ${f.size}px${f.tracking ? `, letter-spacing ${f.tracking}em` : ''}${f.caps ? ', in capitals' : ''}${f.ink ? `, ink ${f.ink}` : ''} (${f.serif ? 'serif' : 'sans'}, ${f.contrast} contrast between thick and thin; also near: ${f.names.slice(1).join(', ') || 'none'})`, 'never the logo or its name')
  } else if (i.kind === 'logo') bits.push('the logo\'s slot: a neutral mark of this size, never the logo')
  if (i.kind === 'menu') bits.push(`the menu button${i.fill ? `, drawn in ${i.fill}` : ''}`)
  if (i.kind === 'frame' && i.border) bits.push(`${i.border.w}px line on all four sides`)
  if (i.tile) bits.push(`on a tile of ${i.tile.fill}, x ${i.tile.box[0]}, y ${i.tile.box[1]}, ${i.tile.box[2]}×${i.tile.box[3]}${i.tile.radius ? `, radius ${i.tile.radius}` : ''}`)
  if (i.radius) bits.push(i.radius >= 999 ? 'fully round' : `radius ${i.radius}`)
  if (i.kind === 'card' && i.columns) bits.push(`${i.columns} in a row${i.gap !== null ? `, ${i.gap}px apart` : ''}`)
  return `- \`${key}\` ${i.kind}${i.tag && i.kind !== 'card' ? ` ${i.tag}` : ''}${i.n > 1 ? ` ×${i.n}${i.step ? ` every ${i.step}` : ''}` : ''}: ${bits.join(' · ')}`
}

/** blueprint.md. @param {BpPage[]} pages @param {string} origin */
export function blueprintMarkdown(pages, origin) {
  const out = [
    '# Blueprint: the measured layout',
    '',
    `Written by \`M blueprint\` from ${origin ? quote(origin, 120) : 'a website run'}; do not edit. Measures only, no words or pictures of the site.`,
    '',
    '**Build from these numbers.** They are the site\'s own; where a piece in the canvas differs, these win.',
    '',
    '- **Space above** is the empty space between a section and the one before it. It is the page\'s rhythm: keep it, on new pages too.',
    '- **x** is from the page\'s left edge, **y** from the section\'s top. Items that share an x share a column line: put new content on the same lines.',
    `- Desktop is ${RICH} wide, phone ${PHONE_W}. Sizes on the phone are measured, not scaled.`,
    '- ×n: how many items have that look; the box is the first one\'s, and "every N" the step down to the next. A text\'s x and width are its words\' own, not its column\'s. No fill, or no border, means exactly that.',
    '- **rule** is a dividing line, **frame** a line drawn over a box\'s edge, **icon** a small drawn sign: draw them, a page without its lines reads as another site.',
    '- **logo** and **menu** in a header are the logo\'s slot and the menu button. **Phone menu, open** is the panel that button opens.',
    '- `other-2`, `other-3`: further pages whose type the address does not tell; each has a layout of its own.',
    '- For a page the site does not have, take the nearest section here, and keep its space above, column lines, sizes, fills and borders.',
  ]
  const uses = new Map()
  for (const i of blueprintItems(pages).values()) if (i.font) uses.set(i.font, (uses.get(i.font) ?? 0) + i.n)
  const fonts = [...uses].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f]) => f)
  if (fonts.length) out.push(`- Fonts, as the site names them (use the canvas's Fonts piece and Swaps for the file to load): ${fonts.map((f, i) => `F${i + 1} ${quote(f, 40)}`).join(' · ')}`)
  // loop 5 (R-13): what moves in each section, by the names the digest gives its patterns
  const keyOf = pages.find((p) => p.keyOf)?.keyOf ?? new Map()
  if (pages.some((p) => p.motion)) out.push('- **moves** lines say what a section does, with its motion\'s name in brackets where the canvas has tokens for it (`--taste-time-<name>` and so on; `motion.js` plays load, reveal, marquee, parallax and count; the rest is CSS, see motion.md).')
  const list = (/** @type {BpSection[]} */ secs, /** @type {any} */ motion = null) => {
    secs.forEach((s, i) => {
      out.push('', `**${s.at}${s.repeat > 1 ? `–${s.at + s.repeat - 1}` : ''}. ${s.type}${s.repeat > 1 ? ` ×${s.repeat} alike` : ''}** · space above ${s.before}${!i && s.before > 200 ? ' (a drawn scene or a picture outside the sections fills it: see the shot)' : ''} · height ${s.height} · ${s.theme}${s.gradient ? ` ground ${s.gradient}` : s.cover ? ` · ${s.cover} covers the ground: read its colour from the shot${s.surface ? `; ${s.surface} is beneath` : ''}` : s.surface ? ` ground ${s.surface}` : ''}${s.contentWidth ? ` · content ${s.contentWidth} wide` : ''}${s.grid ? ` · ${s.grid.columns} columns${s.grid.gap !== null && s.grid.gap >= 0 ? `, gap ${s.grid.gap}` : ''}` : ''}`)
      out.push(...s.items.map((x) => line(x.key, x.item, fonts)))
      if (motion) out.push(...sectionMoves(motion, s.at, s.at + s.repeat - 1, keyOf).map((l) => `- moves: ${l}`))
    })
  }
  for (const p of pages) {
    const no = p.snap.match(/^0*(\d{1,3})-/)?.[1]
    out.push('', `## ${p.type} · desktop ${RICH}${no ? ` (snap ${no} of the walk)` : ''}`)
    const head = (/** @type {BpHeader | null | undefined} */ h) => { if (h) out.push('', `**Header** · ${h.height} tall${h.surface ? ` · on ${h.surface}${h.transparent ? ' (no fill of its own)' : ''}` : ''}`, ...h.items.map((x) => line(x.key, x.item, fonts))) }
    head(p.header)
    if (p.alike?.length) out.push('', `Laid out the same, and not written out: snap ${p.alike.map((x) => x.match(/^0*(\d{1,3})-/)?.[1] ?? '?').join(', ')}.`)
    const opens = openingOf(p)
    if (opens.length) out.push('', `**Opening** · the first screen is ${opens.map((s) => `${s.type} (${s.at})`).join(', then ')}: draw it as this page type's own piece; see the top of widths/${RICH}.png and widths/${PHONE_W}-top.png in the snap's folder`)
    if (typeof p.unwatched === 'string') out.push('', `**Not recorded** · how this page moves is not known${p.unwatched ? `; it showed ${p.unwatched}` : ''}. That is not the same as standing still.`)
    if (p.motion) { const l = [...headerMoves(p.motion), ...sectionMoves(p.motion, 0, 0, keyOf)]; if (l.length) out.push('', '**The page itself**', ...l.map((x) => `- moves: ${x}`)) }
    list(p.desktop, p.motion)
    if (p.phone.length) {
      out.push('', `## ${p.type} · phone ${PHONE_W}`)
      if (p.phoneHeader) head(p.phoneHeader)
      else out.push('', '**Header** · none was found at this width: read it from the shot')
      list(p.phone)
      if (p.menu) out.push('', `**Phone menu, open** · x ${p.menu.box[0]}, y ${p.menu.box[1]}, ${p.menu.box[2]}×${p.menu.box[3]} of a ${PHONE_W}×812 screen · ${p.menu.theme}${p.menu.surface ? ` ground ${p.menu.surface}` : ''}`, ...p.menu.items.map((x) => line(x.key, x.item, fonts)))
    }
  }
  return out.join('\n') + '\n'
}

/**
 * Holds a canvas's [data-el] elements (page/check.js's pass at 1440) to the measured items. Problems: another
 * size (1px), weight (more than 60), ink, underline, fill, border or radius; a key the blueprint does not have.
 * A canvas with section pieces and no data-el at all is a problem too: nothing in it can be held to the site.
 * A phone key (home@375.…) is held at 375, every other at 1440.
 * @param {{ id: string, els?: any[], sections?: any[] }[]} pieces the pass at 1440 @param {Map<string, Item>} items
 * @param {{ id: string, els?: any[] }[]} [phone] the pass at 375
 * @param {[number, number][]} [swapped] 1.4.3: the weights the Swaps line sets for a stand-in face, each with the site's
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function elementChecks(pieces, items, phone = pieces, swapped = []) {
  /** @type {string[]} */
  const problems = [], warnings = []
  const same = (/** @type {string | null} */ want, /** @type {string | null} */ got, o = 1) => {
    const [a, b] = [want, got].map((c) => (c ? rgba(c) : null))
    if (got && !b) return true // a colour form this cannot read is not called wrong
    if (b) b[3] *= o
    const none = (/** @type {number[] | null} */ c) => !c || c[3] < 0.03
    if (none(a) || none(b)) return none(a) && none(b)
    return deltaE(a, b) <= 3 && Math.abs(/** @type {any} */ (a)[3] - /** @type {any} */ (b)[3]) <= 0.06
  }
  let held = 0
  const isPhone = (/** @type {any} */ e) => String(e.key).includes('@375')
  for (const p of [...pieces.map((x) => ({ id: x.id, els: (x.els ?? []).filter((e) => !isPhone(e)) })), ...phone.map((x) => ({ id: x.id, els: (x.els ?? []).filter(isPhone) }))]) {
    for (const e of p.els) {
      const it = items.get(e.key)
      if (!it) { problems.push(`${p.id}: data-el="${word(String(e.key).replace(/[.@]/g, '-'), '?')}" is not a key in blueprint.md: copy the key of the item it draws, or take the attribute off.`); continue }
      held++
      /** @type {string[]} */
      const off = []
      if (it.size !== null) {
        if (Math.abs(e.size - it.size) > 1) off.push(`${e.size}px, measured ${it.size}`)
        if (it.weight !== null && Math.abs(e.weight - it.weight) > 60 && !swapped.some(([to, site]) => to === e.weight && site === it.weight)) off.push(`weight ${e.weight}, measured ${it.weight}`)
        if (it.colour && !same(it.colour, e.colour, e.inkAt)) off.push(`ink ${e.colour}, measured ${it.colour}`)
        if ((it.line === 'underline') !== (e.line === 'underline')) off.push(it.line === 'underline' ? 'no underline, measured underlined' : 'underlined, measured with none')
      }
      if (it.kind === 'button' || it.kind === 'pill' || it.kind === 'card') {
        if (!same(it.fill, e.fill, e.at)) off.push(`fill ${e.fill ?? 'none'}, measured ${it.fill ?? 'none'}`)
        const want = it.border
        if (!want !== !e.border) off.push(want ? `no border, measured ${want.w}px ${want.colour}` : 'a border, measured none')
        else if (want && want.all !== e.border.all) off.push(want.all ? 'a border on some sides, measured on all four' : 'a border on all four sides, measured a rule on some')
        else if (want && !same(want.colour, e.border.colour, e.at)) off.push(`border ${e.border.colour}, measured ${want.colour}`)
        if (it.radius !== null && Math.min(it.radius, it.box[3] / 2) - Math.min(e.radius, e.h / 2) > 3) off.push(`radius ${e.radius}, measured ${it.radius}`)
        else if (it.radius !== null && Math.min(e.radius, e.h / 2) - Math.min(it.radius, it.box[3] / 2) > 3) off.push(`radius ${e.radius}, measured ${it.radius}`)
      }
      if (off.length) problems.push(`${p.id}: ${e.key} is drawn at ${off.join('; ')}.`)
    }
  }
  const secs = pieces.filter((p) => p.sections?.length)
  if (items.size && secs.length && !held) problems.push('No piece carries data-el, so nothing drawn can be held to the site: put data-el="<key from blueprint.md>" on the headings, buttons, pills and cards of the section pieces.')
  else for (const p of secs) if (items.size && !(p.els ?? []).some((e) => items.has(e.key))) warnings.push(`${p.id}: a section piece with no data-el: mark its heading, buttons and cards with their blueprint.md keys.`)
  return { problems, warnings }
}

/** The command. @param {string} dir the canvas folder @param {string} run */
export function blueprint(dir, run) {
  if (!existsSync(dir)) throw new Error(`No folder ${dir}: blueprint writes blueprint.md into the canvas folder (taste/<slug>); make it first.`)
  const pages = blueprintPages(run)
  const items = blueprintItems(pages)
  if (!pages.length) throw new Error('No page of this run was snapped with --widths, so there is nothing to write. Snap the pages with --widths, merge, and run this again.')
  if (!items.size) throw new Error('These sweeps are from an older deep-taste and hold no outlines. Snap the pages again with --widths, merge, and run this again.')
  const f = writeInside(dir, 'blueprint.md', blueprintMarkdown(pages, String(read(join(run, 'app-digest.json'))?.site?.origin ?? '')))
  console.log(`${f}: ${pages.map((p) => p.type).join(', ')} · ${items.size} measured items.`)
  console.log(`Add this line to the canvas header, under Source: in ${basename(dir)}/index.html:\nBlueprint: blueprint.md · measured layout of each page type; build from it`)
  console.log('Then draw the section pieces from it, each heading, button, pill and card with data-el="<its key>".')
}
