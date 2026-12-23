// @ts-check
// Icon artwork for the canvas (R-01) and the logo reference (R-02): `node measure.mjs icons <taste/slug> --run <R>`.
//
// For each recurring icon in <R>/app-digest.json (merge's `recurring`), in this order:
//   1. the page's own markup, when the icon is from an allow-listed open set (vendorable);
//   2. an Octicons icon by name, from @primer/octicons build/data.json;
//   3. a Lucide stand-in chosen by the icon's meaning words: the words joined by "-" as a name, else a
//      single word that is a name (the last word first: "sidebar calendar" is a calendar), else the
//      tags.json entry sharing the most words, ties to the earlier tag, then the shorter name;
//   4. none (F-01): the canvas draws a box of the measured size and paint.
// Writes <taste>/icons/<key>.svg (fill and stroke set to currentColor, so a piece colours it),
// <taste>/icons/icons.json, <taste>/logo.svg (reference only, never drawn into a piece) and
// <taste>/.gitignore (logo.svg, source.*). tags.json, data.json and each Lucide file are cached in the
// run folder (icon-cache/), so a second run makes no request. Offline or refused: a warning, every
// stand-in is none, exit 0 (F-02).
//
// Verified live 2026-12-18 (cdn.jsdelivr.net): octicons@19.44.0/build/data.json (1.0 MB, MIT) is
// { <name>: { name, keywords, heights: { "16": { width, path: "<path d=…/>" }, "24": … } } };
// lucide-static@1.94.0/tags.json (620 KB, ISC) is { <name>: [tag, …] }; icons/<name>.svg is a 24×24
// stroked SVG.
//
// P1 (allowedIconUrl, getIcon): exactly four kinds of file, GET, 2 MB a file, each redirect hop held to
// the same list: octicons build/data.json, lucide tags.json and lucide icons/<name>.svg. data.json and
// tags.json are sha256-pinned (PINS): a cached or fetched copy with another hash is refused (the cache
// entry deleted and fetched once more). DEEP_TASTE_ICONS_BASE (tests only) moves both folders to
// http://127.0.0.1:<port>, and only there is the pin not checked, so the fixture server can serve
// small stand-ins.
// P2 (cleanSvg): every SVG written is rebuilt from an allow-list of elements and attributes, each value
// held to its grammar. P3 (iconsDir, writeInside, canvasFolder): files are written only inside
// <taste>/icons/, <taste>/logo.svg and <taste>/.gitignore (and the run's icon-cache/), never through a
// symlink, with [a-z0-9-] names; a missing canvas folder is created only inside the working folder. The
// .gitignore naming logo.svg is written before logo.svg, or the logo is not written. P5 (lookupWords,
// matchLucide): an icon's meaning is page text, used only as [a-z] lookup words, never as a path or as
// canvas text; a name is used only when it is [a-z0-9-]{1,60}. Every page string printed is JSON-quoted,
// under DATA_NOTE.
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DATA_NOTE, quote } from './digest-format.mjs'

export const VERSIONS = { octicons: '19.44.0', lucide: '1.94.0' }
const MAX = 2 * 1024 * 1024
const LICENCES = { octicons: 'MIT', lucide: 'ISC', heroicons: 'MIT', phosphor: 'MIT', tabler: 'MIT', feather: 'MIT', 'material-symbols': 'Apache-2.0', 'material-icons': 'Apache-2.0' }

/** P1: the two package folders, or the test fixture's. Throws when the override is anything but http://127.0.0.1:<port>. */
export function iconBases() {
  const o = process.env.DEEP_TASTE_ICONS_BASE
  const tail = { octicons: `npm/@primer/octicons@${VERSIONS.octicons}/`, lucide: `npm/lucide-static@${VERSIONS.lucide}/` }
  if (o === undefined || o === '') return { octicons: 'https://cdn.jsdelivr.net/' + tail.octicons, lucide: 'https://cdn.jsdelivr.net/' + tail.lucide }
  let u = null
  try { u = new URL(o) } catch {}
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(o) || !u || u.hostname !== '127.0.0.1' || u.username || u.password) throw new Error(`DEEP_TASTE_ICONS_BASE=${o} refused: it is for tests only and must be http://127.0.0.1:<port>. Unset it to use jsdelivr.`)
  const b = o.replace(/\/$/, '') + '/'
  return { octicons: b + tail.octicons, lucide: b + tail.lucide }
}

/**
 * P1 (Security P3-1): one of exactly these, and nothing else in those folders: octicons
 * build/data.json, lucide tags.json, lucide icons/<[a-z0-9-]{1,60}>.svg. Same origin, no credentials,
 * no query or fragment, no escapes.
 * @param {string | URL} url @param {{ octicons: string, lucide: string }} b
 */
export function allowedIconUrl(url, b) {
  let u
  try { u = new URL(String(url)) } catch { return false }
  if (u.username || u.password || u.search || u.hash || /[%\\]/.test(u.pathname)) return false
  const oct = new URL(b.octicons), luc = new URL(b.lucide)
  if (u.origin === oct.origin && u.pathname === oct.pathname + 'build/data.json') return true
  if (u.origin !== luc.origin || !u.pathname.startsWith(luc.pathname)) return false
  const rest = u.pathname.slice(luc.pathname.length)
  return rest === 'tags.json' || /^icons\/[a-z0-9-]{1,60}\.svg$/.test(rest)
}

/**
 * P1 (Security P3-2): the sha256 of the two index files at the pinned versions, computed from
 * cdn.jsdelivr.net on 2026-12-18 (data.json 1,047,117 bytes; tags.json 620,187 bytes).
 */
export const PINS = {
  [`octicons-${VERSIONS.octicons}-data.json`]: '9a65368df88796727a7270320ecc4bdba993322182fb5ac520615d3422753725',
  [`lucide-${VERSIONS.lucide}-tags.json`]: 'bb88bcdfbbf6c162da5293216f4c2dd2c4f4c03a32e5fa37edf1066c4a7bbc1e',
}
/** @param {Buffer} buf */
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

/** P5: an icon name as a key or a lookup: lowercase [a-z0-9-]{1,60} ("_" as "-"), else null. @param {unknown} n */
export const iconName = (n) => { const v = typeof n === 'string' ? n.toLowerCase().replace(/_/g, '-') : ''; return /^[a-z0-9-]{1,60}$/.test(v) ? v : null }

/** A logo src as kept: a data: URL only as its prefix (40 characters at most) before the comma. @param {string} v */
export const srcRef = (v) => (/^data:/i.test(v) ? v.slice(0, Math.min(40, v.indexOf(',') > 0 ? v.indexOf(',') : 40)) + ',…' : v.slice(0, 500))

/**
 * P1: GET within the bounds: allowed URL, redirects followed only inside the allowed folders (at most
 * 3), 2 MB.
 * @param {string} url @param {{ octicons: string, lucide: string }} b
 * @returns {Promise<{ status: number, body: Buffer }>}
 */
export async function getIcon(url, b) {
  let at = url
  for (let hop = 0; hop < 4; hop++) {
    if (!allowedIconUrl(at, b)) throw new Error(`Refused ${at}: icons come only from ${b.octicons} and ${b.lucide}.`)
    const res = await fetch(at, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(30_000), headers: { accept: '*/*' } })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      const next = loc ? new URL(loc, at).href : ''
      if (!next || !allowedIconUrl(next, b)) throw new Error(`Refused a redirect from ${at} to ${next || '(nowhere)'}: icons come only from ${b.octicons} and ${b.lucide}.`)
      at = next
      continue
    }
    if (+(res.headers.get('content-length') ?? 0) > MAX) throw new Error(`${at} is larger than 2 MB; not downloaded.`)
    const chunks = []
    let size = 0
    if (res.body) {
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX) { await reader.cancel(); throw new Error(`${at} is larger than 2 MB; not downloaded.`) }
        chunks.push(Buffer.from(value))
      }
    }
    return { status: res.status, body: Buffer.concat(chunks) }
  }
  throw new Error(`Too many redirects from ${url}.`)
}

// P2: the allow-list (as page/icons.js, without <use>: a written file has no sprite to point into)
const ELS = new Set(['svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'])
const SHAPES = /<(path|circle|rect|line|polyline|polygon|ellipse)[\s/>]/
const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?'
const numRe = new RegExp(`^${NUM}(?:px|%)?$`)
const listRe = new RegExp(`^(?:${NUM})(?:[\\s,]+${NUM})*$`)
const viewBoxRe = new RegExp(`^${NUM}(?:[\\s,]+${NUM}){3}$`)
const transformRe = new RegExp(`^(?:\\s*(?:matrix|translate|scale|rotate|skewX|skewY)\\s*\\(\\s*${NUM}(?:[\\s,]+${NUM})*\\s*\\)\\s*,?)+$`)
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\- ]*$/
const NUMERIC = new Set(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity'])
const ENUMS = { 'stroke-linecap': /^(butt|round|square)$/, 'stroke-linejoin': /^(miter|round|bevel|arcs|miter-clip)$/, 'fill-rule': /^(nonzero|evenodd)$/, 'clip-rule': /^(nonzero|evenodd)$/ }
const ATTRS = new Set(['d', 'points', 'viewBox', 'transform', 'fill', 'stroke', ...NUMERIC, ...Object.keys(ENUMS)])
const decode = (v) => v.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, e) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" })[e])

/** P2: the value to keep, or null to drop the attribute. @param {string} name @param {string} raw */
function cleanAttr(name, raw) {
  const v = decode(String(raw)).replace(/\s+/g, ' ').trim()
  if (v.length > 8000) return null
  if (name === 'd') return PATH.test(v) ? v : null
  if (NUMERIC.has(name)) return numRe.test(v) ? v : null
  if (name === 'points') return listRe.test(v) ? v : null
  if (name === 'viewBox') return viewBoxRe.test(v) ? v : null
  if (name === 'transform') return transformRe.test(v) ? v : null
  if (name === 'fill' || name === 'stroke') return v === 'none' ? 'none' : /^currentcolor$/i.test(v) ? 'currentColor' : /^#[0-9a-f]{3,8}$/i.test(v) ? v : null
  if (ENUMS[name]) return ENUMS[name].test(v) ? v : null
  return null
}

/**
 * P2: an SVG rebuilt from the allow-list: elements svg g path circle rect line polyline polygon
 * ellipse; geometry and paint attributes only, each held to its grammar. Anything else (script, style,
 * foreignObject, use, image, text, an href, url(), on*) is dropped with its content. Returns null when
 * the root is not <svg> or no shape survives.
 * @param {string} markup
 * @param {{ current?: boolean, width?: number, height?: number }} [opts] current: every painted fill
 *   and stroke becomes currentColor (and an unpainted root gets fill="currentColor"); width/height set
 *   the root's size
 */
export function cleanSvg(markup, opts = {}) {
  const src = String(markup ?? '')
  if (!src || src.length > MAX) return null
  const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>/g
  const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g
  let out = ''
  /** @type {string[]} */
  const open = []
  let skip = 0, rootDone = false, count = 0
  for (const m of src.matchAll(TOKEN)) {
    if (!m[2]) continue // a comment, CDATA, doctype or processing instruction
    const [, close, rawTag, rawAttrs, self] = m
    const tag = rawTag.toLowerCase()
    if (skip) {
      if (close) skip--
      else if (!self) skip++
      continue
    }
    if (rootDone) break
    if (close) {
      if (open[open.length - 1] === tag) { out += `</${open.pop()}>`; if (!open.length) rootDone = true }
      continue
    }
    if (!ELS.has(tag) || (!open.length && tag !== 'svg') || ++count > 4000) {
      if (!open.length) return null
      if (!self) skip = 1
      continue
    }
    /** @type {Map<string, string>} */
    const kept = new Map()
    for (const a of (rawAttrs || '').matchAll(ATTR)) {
      const name = a[1]
      if (!ATTRS.has(name) || kept.has(name)) continue
      const v = cleanAttr(name, a[2] ?? a[3] ?? a[4] ?? '')
      if (v !== null) kept.set(name, v)
    }
    if (opts.current) for (const k of ['fill', 'stroke']) if (kept.has(k) && kept.get(k) !== 'none') kept.set(k, 'currentColor')
    const root = !open.length
    if (root) {
      if (opts.current && !kept.has('fill')) kept.set('fill', 'currentColor')
      if (opts.width && opts.height) { kept.set('width', String(opts.width)); kept.set('height', String(opts.height)) }
    }
    const attrs = (root ? ' xmlns="http://www.w3.org/2000/svg"' : '') + [...kept].map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`).join('')
    if (self) { out += `<${tag}${attrs}/>`; if (root) rootDone = true }
    else { out += `<${tag}${attrs}>`; open.push(tag) }
  }
  while (open.length) out += `</${open.pop()}>`
  out = out.replace(/<([a-z]+)([^<>]*)><\/\1>/g, '<$1$2/>') // an empty element as one tag
  return out.startsWith('<svg') && SHAPES.test(out) ? out : null
}

/** P5: page text as lookup words: lowercase [a-z]{2,20}, at most 4, nothing else. @param {unknown} s */
export const lookupWords = (s) => [...new Set(String(s ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => /^[a-z]{2,20}$/.test(w)))].slice(0, 4)

/** 1.4.2: the figures page/icons.js reads off an icon's shapes, each the Lucide name of the same figure. */
export const DRAWN = new Set(['chevron-right', 'chevron-left', 'chevron-down', 'chevron-up', 'arrow-right', 'arrow-left', 'arrow-down', 'arrow-up', 'arrow-up-right', 'arrow-down-right', 'x', 'plus', 'minus', 'check', 'menu'])
/**
 * 1.4.3: page/icons.js's look, held to its shape: numbers in range, words from the closed list; else null.
 * @param {any} l @returns {{ solid: boolean, line: number | null, fill: number, even: boolean, top: 'point' | 'dip' | 'flat' | null, grid?: string } | null}
 */
export const iconLook = (l) => {
  if (!l || typeof l !== 'object' || typeof l.solid !== 'boolean' || !Number.isFinite(l.fill) || l.fill < 1 || l.fill > 100) return null
  return { solid: l.solid, line: Number.isFinite(l.line) && l.line > 0 && l.line <= 30 ? l.line : null, fill: Math.round(l.fill), even: l.even === true, top: ['point', 'dip', 'flat'].includes(l.top) ? l.top : null, ...(/^\d{64}$/.test(String(l.grid)) ? { grid: String(l.grid) } : {}) }
}
// 1.4.3 (A-09): one word, two pictures: the drawing's own symmetry and top say which
const SAID_BY_TOP = /** @type {Record<string, string>} */ ({ point: 'star', dip: 'heart', flat: 'bookmark' })
const LIKED = new Set('favorite favorites favourite favourites wishlist wish like liked likes save saved'.split(' '))
const LOGIN = new Set('login signin account profile'.split(' '))
// Lucide figures that are still themselves when filled
export const FILLS = new Set(['star', 'heart', 'bookmark', 'user', 'play', 'pause', 'circle', 'square', 'bell'])
// 1.4.2 (A-09): a company's mark has no stand-in: a near word ("tube" for YouTube) or a fruit would be wrong
const BRANDS = new Set('youtube tiktok facebook instagram twitter linkedin pinterest snapchat whatsapp telegram discord reddit bluesky mastodon tumblr vimeo twitch dribbble behance github gitlab bitbucket figma spotify soundcloud google microsoft amazon android paypal mastercard amex klarna wechat weibo'.split(' '))
// names that are words too: a mark only when nothing else is said ("Medium", "Follow us on Medium"), not "medium priority"
const ALSO_WORDS = new Set('medium threads notion stripe slack apple visa messenger'.split(' '))
const AROUND = new Set('follow share join continue sign log in on up us with login pay buy download from the our via at app store official page profile account com'.split(' '))
const isBrand = (/** @type {string[]} */ w) => w.some((x) => BRANDS.has(x)) || w.some((x, i) => BRANDS.has(x + (w[i + 1] ?? ''))) || (w.some((x) => ALSO_WORDS.has(x)) && w.every((x) => ALSO_WORDS.has(x) || AROUND.has(x)))
// what a control does decides its icon, whatever it does it to ("account settings", "search the site for products"):
// the first of these found in the label, the Lucide names to try in turn
const DOES = /** @type {[string, string[]][]} */ ([['close', ['x']], ['dismiss', ['x']], ['previous', ['chevron-left']], ['prev', ['chevron-left']], ['next', ['chevron-right']], ['login', ['log-in']], ['signin', ['log-in']], ['logout', ['log-out']], ['signout', ['log-out']], ['settings', ['settings']], ['search', ['search']], ['upload', ['upload']], ['download', ['download']], ['delete', ['trash-2', 'trash', 'delete']], ['share', ['share-2', 'share']], ['saved', ['bookmark']]])
// what a control's noun is usually drawn as, where Lucide has no icon of that name
const DRAWN_AS = /** @type {Record<string, string>} */ ({ cart: 'shopping-cart', basket: 'shopping-basket', newsletter: 'mail', email: 'mail', account: 'user', profile: 'user', comment: 'message-circle', page: 'file', document: 'file-text' })
// things kept for later, not written to a disk
const KEPT = new Set('article articles story stories post posts job jobs item product recipe listing link later favourites favorites'.split(' '))

// words that say what a control does, not what its icon shows: left out of the match when others remain
const FILLER = new Set(['open', 'show', 'hide', 'toggle', 'view', 'go', 'see', 'the', 'to', 'of', 'and', 'for', 'your', 'my', 'button', 'link', 'click', 'navigate', 'all', 'about', 'what', 'where', 'are', 'is', 'in', 'on', 'with', 'from', 'keyboard', 'shortcut', 'quick', 'select', 'choose', 'pick'])
/** a word and its singular ("goals" → goal, "entries" → entry) @param {string} w */
const forms = (w) => [w, ...(/ies$/.test(w) ? [w.slice(0, -3) + 'y'] : /[^s]s$/.test(w) ? [w.slice(0, -1)] : [])]

/**
 * R-01 / P5: the Lucide icon for some lookup words (each also tried singular): the words joined by "-"
 * when that is a name; else a single word that is a name, the last word first; else the name whose
 * tags (and name parts) share the most words, ties to the earlier tags (a tag listed first is what the
 * icon shows), then to the shorter name, then by name. Null when nothing shares a word.
 * 1.4.3: look, when known, settles the words that are drawn two ways: a mirrored "log in" is a person, a mirrored
 * cart a bag, and a favourite goes by its top.
 * @param {string[]} words @param {Record<string, unknown>} tags tags.json @param {ReturnType<typeof iconLook>} [look]
 */
export function matchLucide(words, tags, look = null) {
  let w = words.filter((x) => /^[a-z]{2,20}$/.test(x))
  if (w.some((x) => !FILLER.has(x))) w = w.filter((x) => !FILLER.has(x))
  if (!w.length || !tags || typeof tags !== 'object') return null
  if (isBrand(words)) return null
  const has = (n) => Object.hasOwn(tags, n) && /^[a-z0-9-]{1,60}$/.test(n)
  if (look?.even) {
    const joined = w.map((x, i) => x + (w[i + 1] ?? ''))
    const pick = look.top && w.some((x) => LIKED.has(x)) ? SAID_BY_TOP[look.top] : [...w, ...joined].some((x) => LOGIN.has(x)) ? 'user' : w.includes('cart') ? 'shopping-bag' : null
    if (pick && has(pick)) return pick
  }
  for (const last of forms(w[w.length - 1])) if (has([...w.slice(0, -1), last].join('-'))) return [...w.slice(0, -1), last].join('-')
  for (const [word, names] of DOES) if (w.includes(word)) for (const n of names) if (has(n)) return n
  if (w.includes('save') && w.length > 1) { const n = w.some((x) => KEPT.has(x)) ? 'bookmark' : 'save'; if (has(n)) return n }
  const noun = (/** @type {string} */ x) => { for (const f of forms(x)) { if (Object.hasOwn(DRAWN_AS, f) && has(DRAWN_AS[f])) return DRAWN_AS[f] } return null }
  if (w.includes('add')) {
    for (const x of w) for (const n of [noun(x), ...forms(x)]) if (n && n !== 'add' && has(n + '-plus')) return n + '-plus'
    if (has('plus')) return 'plus'
  }
  // the thing itself, the last word first; one word of a long label, unless it is the last, says too little to choose by
  for (const x of [...w].reverse()) { const n = noun(x); if (n) return n }
  for (const x of w.length <= 2 ? [...w].reverse() : w.slice(-1)) for (const f of forms(x)) if (has(f)) return f
  let best = null, score = 0, pos = Infinity
  for (const [name, list] of Object.entries(tags)) {
    if (!/^[a-z0-9-]{1,60}$/.test(name)) continue
    const tagWords = (Array.isArray(list) ? list : []).slice(0, 40).map((t) => String(t).toLowerCase().split(/[^a-z]+/))
    let sc = 0, ps = 0
    for (const x of w) {
      const fs = forms(x)
      if (name.split('-').some((p) => fs.includes(p))) { sc++; continue }
      const at = tagWords.findIndex((t, i) => i < 8 && t.filter(Boolean).length === 1 && fs.includes(t.filter(Boolean)[0])) // the tag is the word itself, among the first
      if (at >= 0) { sc++; ps += at + 1 }
    }
    if (!sc) continue
    if (sc > score || (sc === score && (ps < pos || (ps === pos && best && (name.length < best.length || (name.length === best.length && name < best)))))) { best = name; score = sc; pos = ps }
  }
  return score * 2 > w.length ? best : null // most of what the label says, not one word of it
}

/**
 * The Octicons SVG for a name, at the height nearest the measured size, from data.json.
 * @param {any} data @param {string} name @param {number} size
 */
export function octiconSvg(data, name, size) {
  const n = String(name).replace(/-(12|16|24|48)$/, '')
  const e = /^[a-z0-9-]{1,60}$/.test(n) && data && Object.hasOwn(data, n) ? data[n] : null
  const hs = e?.heights && typeof e.heights === 'object' ? Object.keys(e.heights).filter((h) => /^\d{1,3}$/.test(h)) : []
  if (!hs.length) return null
  const h = hs.sort((a, b) => Math.abs(+a - size) - Math.abs(+b - size) || +a - +b)[0]
  const { width, path } = e.heights[h]
  if (!Number.isFinite(+width) || typeof path !== 'string') return null
  return { name: n, markup: `<svg viewBox="0 0 ${+width} ${+h}" width="${+width}" height="${+h}" fill="currentColor">${path}</svg>` }
}

/** P3: <dir>/<sub>, created if missing, refused if it is a symlink or leads outside dir. @param {string} dir @param {string} sub */
function folderInside(dir, sub) {
  const p = join(dir, sub)
  const st = lstatSync(p, { throwIfNoEntry: false })
  if (st?.isSymbolicLink()) throw new Error(`${p} is a symbolic link; refusing to write through it. Make it a plain folder.`)
  if (st && !st.isDirectory()) throw new Error(`${p} exists and is not a folder; refusing to write there.`)
  if (!st) mkdirSync(p)
  if (realpathSync(p) !== join(realpathSync(dir), sub)) throw new Error(`${p} leads outside ${dir}; refusing to write there.`)
  return p
}
/** P3: <taste>/icons. @param {string} taste */
export const iconsDir = (taste) => folderInside(taste, 'icons')

/** P3: writes name straight inside dir: [a-z0-9-] names (.svg, .json; a cache name may carry a version's dots) or .gitignore; never through a symlink. @param {string} dir @param {string} name @param {Buffer | string} data */
export function writeInside(dir, name, data) {
  const p = resolve(dir, name)
  if (!/^(?:[a-z0-9][a-z0-9.-]{0,120}\.(?:svg|json)|\.gitignore)$/.test(name) || name.includes('..') || dirname(p) !== resolve(dir) || basename(p) !== name) throw new Error(`Refused to write ${name}: icon files go straight into ${dir}.`)
  if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${join(dir, name)} is a symbolic link; refusing to write through it.`)
  if (Buffer.byteLength(data) > MAX) throw new Error(`${name} is larger than 2 MB; not written.`)
  writeFileSync(p, data)
  return p
}

/**
 * P3 (DX P1-1): the canvas folder. An existing plain folder is used as it is. A missing one is created
 * (mkdir -p) only inside the working folder, one level at a time, never through a symlink or a file.
 * Returns whether it was created.
 * @param {string} taste as the user gave it
 */
export function canvasFolder(taste) {
  const st = lstatSync(taste, { throwIfNoEntry: false })
  if (st?.isSymbolicLink()) throw new Error(`${taste} is a symbolic link; refusing to write through it. Make it a plain folder.`)
  if (st && !st.isDirectory()) throw new Error(`${taste} exists and is not a folder: pass taste/<slug>.`)
  if (st) return false
  const cwd = process.cwd()
  const rel = relative(cwd, resolve(taste))
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error(`No canvas folder at ${taste}, and it is outside the working folder, so it is not created: run from the folder that holds taste/, or create it first.`)
  let at = cwd
  for (const part of rel.split(sep)) {
    at = join(at, part)
    const s = lstatSync(at, { throwIfNoEntry: false })
    if (s?.isSymbolicLink()) throw new Error(`${relative(cwd, at)} is a symbolic link; refusing to create the canvas folder through it.`)
    if (s && !s.isDirectory()) throw new Error(`${relative(cwd, at)} exists and is not a folder; refusing to create the canvas folder there.`)
    if (!s) mkdirSync(at)
  }
  const real = realpathSync(at), home = realpathSync(cwd)
  if (!real.startsWith(home + sep)) throw new Error(`${taste} leads outside the working folder; refusing to write there.`)
  return true
}

/**
 * 1.4.3: a Lucide stand-in (24 units, lines of 2) drawn as the site draws: its line weight, within what the shapes bear, and filled when
 * the site's is solid and the figure still reads filled.
 * @param {string | null} svg from cleanSvg @param {string} name @param {ReturnType<typeof iconLook>} look
 */
export function drawnLike(svg, name, look) {
  if (!svg || !look) return svg
  if (look.solid) return FILLS.has(name) ? svg.replace(/^(<svg\b[^>]*?) fill="none"/, '$1 fill="currentColor"') : svg
  const w = look.line ? Math.round(Math.min(3, Math.max(1, look.line * 0.24)) * 4) / 4 : 2
  return svg.replace(/^(<svg\b[^>]*?) stroke-width="[\d.]+"/, `$1 stroke-width="${w}"`)
}

/** @typedef {Record<string, { line?: { fill: number, grid: string, at?: number[] }, solid?: string }>} GlyphTable */
/** @type {GlyphTable | undefined} */
let glyphs8
/** how common Lucide figures are drawn (test/make-glyphtable.mjs) @returns {GlyphTable} */
const glyphTable = () => (glyphs8 ??= JSON.parse(readFileSync(new URL('./glyphtable.json', import.meta.url), 'utf8')))
/** figures that mean the same: which one a site draws is told by its shape */
const ALIKE = [
  'shopping-bag handbag shopping-cart shopping-basket', 'user user-round circle-user circle-user-round', 'message-circle message-square message-circle-more',
  'circle-question-mark message-circle-question-mark info', 'globe earth languages', 'mail mail-open', 'settings sliders-horizontal sliders-vertical', 'funnel list-filter sliders-horizontal sliders-vertical',
  'menu text-align-justify equal text-align-start', 'play circle-play', 'phone smartphone', 'store building house', 'share share-2', 'file file-text', 'tag tags percent', 'layout-grid grid-2x2 grid-3x3', 'book book-open',
].map((s) => s.split(' '))
const BUYING = ALIKE[0]
/**
 * 1.4.4 (A-09): of these figures, the one drawn most like the site's icon, by the ink in each of 8 × 8 squares: how far off it is
 * (0 alike, 1 nothing in common), else null. Pure.
 * @param {{ grid?: string, solid?: boolean } | null} look @param {string[]} names @param {GlyphTable} [table]
 * @returns {{ name: string, off: number } | null}
 */
export function nearestGlyph(look, names, table = glyphTable()) {
  if (!look?.grid) return null
  const a = [...look.grid].map(Number)
  let best = null
  for (const name of names) {
    const t = Object.hasOwn(table, name) ? table[name] : null, grid = (look.solid && t?.solid) || t?.line?.grid
    if (!grid) continue
    // a line one square aside is the same line: each square is held to the nearest of its neighbours too, at a cost
    const b = [...grid].map(Number)
    const miss = (/** @type {number[]} */ p, /** @type {number[]} */ q) => p.reduce((sum, v, i) => {
      let least = Math.abs(v - q[i])
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = (i % 8) + dx, y = (i >> 3) + dy; if (x >= 0 && x < 8 && y >= 0 && y < 8) least = Math.min(least, Math.abs(v - q[y * 8 + x]) + 1) }
      return sum + least
    }, 0)
    const all = a.reduce((x, y) => x + y, 0) + b.reduce((x, y) => x + y, 0), off = all ? (miss(a, b) + miss(b, a)) / all : 1
    if (!best || off < best.off) best = { name, off }
  }
  return best
}
/** nearer than this, and clearly nearer than the next figure, a nameless icon is that figure */
const SURE = 0.2

/**
 * 1.4.4: the figure a label led to, held to the drawing: of figures that mean the same, the one drawn like it; a "quick add" that draws a
 * bag, not a plus, is the bag. An icon with no words about it is named only when one figure fits it closely.
 * @param {string | null} pick from matchLucide @param {ReturnType<typeof iconLook>} look @param {string | null} drawn @param {(n: string) => boolean} has @param {GlyphTable} [table]
 */
export function heldToShape(pick, look, drawn, has, table = glyphTable()) {
  if (!look?.grid || drawn || (look.solid && pick)) return pick // a figure in lines says little about a solid one
  // the label names a simple figure (a plus, a cross) that page/icons.js would have read, had it been drawn
  if (pick === 'plus') { const n = nearestGlyph(look, [pick, 'circle-plus', ...BUYING].filter(has), table); return n && n.name !== pick && n.off < 0.45 ? n.name : pick }
  const group = pick ? ALIKE.find((g) => g.includes(pick)) : null
  if (group) return nearestGlyph(look, group.filter(has), table)?.name ?? pick
  if (pick) return pick
  const known = Object.keys(table).filter((n) => has(n) && (!look.solid || !!table[n].solid || n.startsWith('ellipsis')))
  const first = nearestGlyph(look, known, table)
  if (!first || first.off > (look.solid ? SURE / 2 : SURE)) return null
  const next = nearestGlyph(look, known.filter((n) => n !== first.name && !ALIKE.some((g) => g.includes(n) && g.includes(first.name))), table)
  return !next || next.off - first.off > 0.05 ? first.name : null
}

/**
 * 1.4.4: a file for an icon that has no stand-in (a company's mark, an unknown sign): a plain rounded shape of the measured size, solid
 * or in lines as the site draws it, so a row of solid marks stays a row of solid marks. Never the site's drawing.
 * @param {[number, number]} size @param {NonNullable<ReturnType<typeof iconLook>>} look
 */
export function neutralMark(size, look) {
  const [w, h] = size, long = Math.max(4, (Math.max(w, h) * look.fill) / 100), side = Math.min(long, w, h), r = (/** @type {number} */ v) => Math.round(v * 100) / 100
  const line = look.solid ? 0 : Math.min(side / 4, Math.max(1, ((look.line ?? 8) * Math.max(w, h)) / 100))
  const box = `x="${r((w - side + line) / 2)}" y="${r((h - side + line) / 2)}" width="${r(side - line)}" height="${r(side - line)}" rx="${r(side * 0.28)}"`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${look.solid ? 'fill="currentColor"' : `fill="none" stroke="currentColor" stroke-width="${r(line)}"`}><rect ${box}/></svg>\n`
}

/**
 * 1.4.4: a 24-unit Lucide file framed so that its figure fills as much of the icon's box as the site's does, its lines as heavy: at
 * their own size, chevrons came out a third of the site's.
 * @param {string | null} svg @param {string} name @param {ReturnType<typeof iconLook>} look @param {[number, number]} size @param {GlyphTable} [table]
 */
export function sizedLike(svg, name, look, size, table = glyphTable()) {
  const own = Object.hasOwn(table, name) ? table[name].line?.fill : null
  if (!svg || !look || !own || !/ viewBox="0 0 24 24"/.test(svg)) return svg
  const long = Math.max(...size), short = Math.min(...size)
  const [x0, y0, x1, y1] = table[name].line?.at ?? [1, 1, 23, 23], share = look.line && !look.solid ? Math.min(1 / 6, look.line / 100) : 0
  // never so near that a side of it is cut: a wide envelope in a low box, a tall figure in a narrow one, each with its line
  const room = (/** @type {number} */ g, /** @type {number} */ side) => (share ? (g * short) / side / Math.max(0.5, 1 - (share * long) / side) : ((g + 2) * short) / side)
  const units = Math.max((24 * (own / 100) * short) / ((look.fill / 100) * long), room(x1 - x0, size[0]), room(y1 - y0, size[1]))
  const v = Math.round(Math.min(60, Math.max(10, units)) * 100) / 100
  if (Math.abs(v / 24 - 1) < 0.08 && long / short < 1.05) return svg
  const from = (/** @type {number} */ a, /** @type {number} */ b) => Math.round(((a + b) / 2 - v / 2) * 100) / 100
  const out = svg.replace(' viewBox="0 0 24 24"', ` viewBox="${from(x0, x1)} ${from(y0, y1)} ${v} ${v}"`)
  if (!look.line || look.solid) return out
  const w = Math.round(Math.min(v / 6, Math.max(v / 32, (look.line / 100) * long * (v / short))) * 100) / 100
  return out.replace(/^(<svg\b[^>]*?) stroke-width="[\d.]+"/, `$1 stroke-width="${w}"`)
}

/** P3: a key as a file name: [a-z0-9-], 60 at most. @param {string} key */
export const keySlug = (key) => String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'icon'

const HEXC = /^#[0-9a-f]{6}(?: @\d+%)?$/i
/** R-01: per context, the colour measured there ({ tab: '#7b68ee', nav: '#6b6f76' }); [a-z] context names, hex colours, 8 at most. @param {unknown} c */
export const contextsOf = (c) => (c && typeof c === 'object' && !Array.isArray(c) ? Object.fromEntries(Object.entries(c).filter(([k, v]) => /^[a-z]{1,20}$/.test(k) && typeof v === 'string' && HEXC.test(v)).slice(0, 8)) : {})

/**
 * `node measure.mjs icons <taste/slug> --run <R>`.
 * @param {string} target the canvas folder (or its index.html), as the user typed it
 * @param {{ run?: string }} [opts] the run folder, as the user typed it
 */
export async function glyphs(target, opts = {}) {
  const b = iconBases() // P1: a bad DEEP_TASTE_ICONS_BASE is refused first, before anything is read
  const pinned = !process.env.DEEP_TASTE_ICONS_BASE // P1: the hashes hold for the real files only
  const taste = existsSync(target) && lstatSync(target).isFile() ? dirname(target) : target
  const runShown = opts.run ?? '<R>'
  const digestFile = opts.run ? join(opts.run, 'app-digest.json') : join(taste, 'app-digest.json')
  if (!existsSync(digestFile)) throw new Error(`No app-digest.json in ${opts.run ?? taste}. Run \`node explore.mjs merge ${runShown}\` first, then \`node measure.mjs icons ${taste} --run ${runShown}\`.`)
  const digest = JSON.parse(readFileSync(digestFile, 'utf8'))
  if (!Array.isArray(digest.recurring)) throw new Error(`${digestFile} has no recurring icons: it is from before deep-taste 1.3. Run \`node explore.mjs merge ${runShown}\` again.`)
  const run = dirname(digestFile)
  const created = canvasFolder(taste) // DX P1-1: made here when the canvas is not copied yet
  const dir = iconsDir(taste) // P3: refused (a symlink, outside the canvas) before any request
  const cacheInTaste = resolve(run) === resolve(taste)
  /** @type {string | null} */
  let cache = null
  const cached = (name) => { cache ??= folderInside(run, 'icon-cache'); return join(cache, name) }
  /** lines printed before the per-icon lines */
  const notes = []
  if (created) notes.push(`Created ${taste} (the canvas folder) for the icon files.`)

  /** @type {string | null} */
  let offline = null
  /** A file from a package, from the cache when there, else fetched (and cached); null when offline or missing. A pinned file (P1) with another hash is refused. @param {'octicons' | 'lucide'} pkg @param {string} path @param {string} cacheName */
  const fetchPkg = async (pkg, path, cacheName) => {
    const pin = pinned && Object.hasOwn(PINS, cacheName) ? PINS[cacheName] : null
    const f = cached(cacheName)
    if (existsSync(f) && !lstatSync(f).isSymbolicLink()) {
      const buf = readFileSync(f)
      if (!pin || sha256(buf) === pin) return buf
      rmSync(f) // P1: a cached copy that is not the pinned file is dropped, and fetched once more
      notes.push(`⚠ icon-cache/${cacheName} did not match its pinned sha256: deleted, and fetched again.`)
    }
    if (offline) return null
    try {
      const r = await getIcon(b[pkg] + path, b)
      if (r.status === 404) return null
      if (r.status !== 200) throw new Error(`${b[pkg] + path} answered ${r.status}`)
      if (pin && sha256(r.body) !== pin) throw new Error(`${b[pkg] + path} does not match its pinned sha256; refused`)
      writeInside(/** @type {string} */ (cache), cacheName, r.body)
      return r.body
    } catch (e) {
      if (/symbolic link|leads outside|Refused to write/.test(e.message)) throw e
      offline = e.message
      return null
    }
  }
  /** @type {any} */
  let octData, lucideTags
  const octicons = async () => {
    if (octData === undefined) { const buf = await fetchPkg('octicons', 'build/data.json', `octicons-${VERSIONS.octicons}-data.json`); try { octData = buf ? JSON.parse(buf.toString('utf8')) : null } catch { octData = null } }
    return octData
  }
  const lucide = async () => {
    if (lucideTags === undefined) { const buf = await fetchPkg('lucide', 'tags.json', `lucide-${VERSIONS.lucide}-tags.json`); try { lucideTags = buf ? JSON.parse(buf.toString('utf8')) : null } catch { lucideTags = null } }
    return lucideTags
  }
  /** a snap's icons.json, read only from <run>/snaps/<dir> @param {unknown} dir */
  const snapIcons = (dir) => {
    if (typeof dir !== 'string' || !/^[\w.-]{1,120}$/.test(dir) || dir.startsWith('.')) return null
    const f = join(run, 'snaps', dir, 'icons.json')
    try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null } catch { return null }
  }

  const resolved = []
  for (const r of digest.recurring.slice(0, 60)) {
    if (!r || typeof r !== 'object') continue
    const key = String(r.key ?? '')
    const size = Array.isArray(r.size) ? [r.size[0], r.size[1]].map((v) => (Number.isFinite(+v) && +v >= 1 && +v <= 512 ? Math.round(+v * 10) / 10 : 16)) : [16, 16]
    const set = typeof r.set === 'string' && /^[a-z-]{1,40}$/.test(r.set) ? r.set : null
    const name = iconName(r.name) // P5 (Security P2-2): a name that is not [a-z0-9-]{1,60} is dropped
    /** @type {{ svg: string | null, source: string, licence: string | null, standInFor: string | null, glyph: string | null }} */
    let got = { svg: null, source: 'none', licence: null, standInFor: null, glyph: null }
    // 1. the page's own markup, for an open set
    if (r.vendorable === true && set && Object.hasOwn(LICENCES, set) && Number.isInteger(r.svg)) {
      const m = snapIcons(r.snap)?.svgs?.[r.svg]?.markup
      const svg = typeof m === 'string' ? cleanSvg(m, { current: true, width: size[0], height: size[1] }) : null
      if (svg) got = { svg, source: 'page', licence: LICENCES[set], standInFor: null, glyph: name }
    }
    // 2. Octicons by name
    if (!got.svg && set === 'octicons' && name) {
      const o = octiconSvg(await octicons(), name, Math.max(...size))
      const svg = o ? cleanSvg(o.markup, { current: true, width: size[0], height: size[1] }) : null
      if (o && svg) got = { svg, source: 'octicons', licence: 'MIT', standInFor: null, glyph: o.name }
    }
    // 3. a Lucide stand-in by meaning words (or the name's words)
    const words = lookupWords(typeof r.meaning === 'string' && r.meaning ? r.meaning : name ? name.replace(/[-_]/g, ' ') : '')
    const look = iconLook(r.look)
    const drawn = DRAWN.has(r.drawn) ? String(r.drawn) : null // 1.4.2: the figure itself, before any word about it
    if (!got.svg && (drawn || words.length || look?.grid) && !offline) {
      const tags = await lucide()
      const said = tags ? (drawn && Object.hasOwn(tags, drawn) ? drawn : matchLucide(words, tags, look)) : null
      const pick = tags && !isBrand(words) ? heldToShape(said, look, drawn, (n) => Object.hasOwn(tags, n)) : said
      const buf = pick ? await fetchPkg('lucide', `icons/${pick}.svg`, `lucide-${VERSIONS.lucide}-${pick}.svg`) : null
      const svg = pick && buf ? sizedLike(drawnLike(cleanSvg(buf.toString('utf8'), { current: true, width: size[0], height: size[1] }), pick, look), pick, look, /** @type {[number, number]} */ (size)) : null
      if (pick && svg) got = { svg, source: 'lucide', licence: 'ISC', standInFor: set === 'lucide' && name === pick ? null : set && name ? `${set}:${name}` : drawn ? `a drawn ${drawn}` : words.join(' ') || 'an unnamed icon', glyph: pick }
    }
    // what it would have been with the sets reachable (F-02 counts these when offline)
    const want = set === 'octicons' && name ? 'octicons' : drawn || words.length ? 'lucide' : null
    resolved.push({ r, key, size, set, got, want })
  }
  // F-02: offline or refused: every stand-in is none, so the canvas never mixes fetched and missing glyphs silently
  let lostOct = 0, lostLuc = 0
  if (offline) for (const x of resolved) {
    if (x.got.source === 'page') continue
    if (x.want === 'octicons') lostOct++
    else if (x.want === 'lucide') lostLuc++
    x.got = { svg: null, source: 'none', licence: null, standInFor: null, glyph: null }
  }

  const lines = []
  const rows = []
  const used = new Set()
  for (let { r, key, size, got } of resolved) {
    let slug = keySlug(key), n = 2
    while (used.has(slug)) slug = `${keySlug(key).slice(0, 56)}-${n++}`
    used.add(slug)
    let file = null
    const look = iconLook(r.look)
    // 1.4.4: no stand-in: a plain mark of its size, solid or in lines, to draw it by (not offline: those are fetched later)
    if (!got.svg && look && !offline) got = { svg: neutralMark(/** @type {[number, number]} */ (size), look), source: 'neutral', licence: 'deep-taste', standInFor: null, glyph: null }
    if (got.svg) { writeInside(dir, `${slug}.svg`, got.svg); file = `icons/${slug}.svg` }
    const container = r.container && typeof r.container === 'object' ? { fill: typeof r.container.fill === 'string' && HEXC.test(r.container.fill) ? r.container.fill : null, radius: Number.isFinite(+r.container.radius) ? +r.container.radius : 0, box: Array.isArray(r.container.box) ? r.container.box.slice(0, 4).map((v) => (Number.isFinite(+v) ? +v : 0)) : null } : null
    const contexts = contextsOf(r.contexts)
    const row = {
      key: key.toLowerCase().replace(/[^a-z0-9:. -]+/g, '-').slice(0, 64),
      file, source: got.source,
      licence: got.source === 'neutral' ? 'deep-taste (a plain mark, drawn by M icons)' : got.licence ? `${got.licence}${got.source === 'octicons' ? ` (@primer/octicons ${VERSIONS.octicons})` : got.source === 'lucide' ? ` (lucide-static ${VERSIONS.lucide})` : ''}` : null,
      standInFor: got.standInFor, glyph: got.glyph,
      style: typeof r.style === 'string' ? r.style.slice(0, 80) : null, size, paint: typeof r.paint === 'string' && /^(fill|stroke|fill\+stroke)$/.test(r.paint) ? r.paint : null,
      color: typeof r.color === 'string' && HEXC.test(r.color) ? r.color : null, stroke: Number.isFinite(+r.stroke) && r.stroke !== null ? +r.stroke : null,
      ...(Object.keys(contexts).length ? { contexts } : {}),
      ...(look ? { look: { ...look, grid: undefined } } : {}),
      container, screens: Number.isFinite(+r.screens) ? +r.screens : 0,
    }
    rows.push(row)
    const byContext = Object.keys(contexts).length ? ` · by context ${Object.entries(contexts).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''
    lines.push(`${quote(row.key, 64)}: ${file && got.source === 'neutral' ? `${file} (a neutral ${look?.solid ? 'solid mark' : 'mark in lines'} of its size: no stand-in for it, draw it as the file does)` : file ? `${file} (${got.source === 'page' ? 'the page\'s own markup' : got.source === 'octicons' ? `Octicons ${got.glyph}` : `Lucide ${got.glyph}, stand-in for ${quote(got.standInFor, 80)}`}; ${got.licence})` : look ? `none: draw a neutral ${look.solid ? 'solid mark' : `mark in lines of ${Math.round((look.line ?? 8) * Math.max(...size)) / 100}px`}, ${look.fill}% of its ${size.join('×')} box long (F-01: size only)` : 'none: draw a box of the measured size and paint (F-01: size only)'}${file && got.source === 'lucide' && look?.solid && !FILLS.has(String(got.glyph)) ? ' · the site draws it solid' : ''}${container ? ` · in a ${container.box ? `${container.box[2]}×${container.box[3]} ` : ''}box, ${container.fill ? `filled ${container.fill}` : 'no fill'}, ${container.box && container.radius * 2 >= Math.min(container.box[2], container.box[3]) ? 'fully round' : `radius ${container.radius}`}` : ''}${byContext}`)
  }

  // R-02: the logo, a reference beside the canvas: never drawn into a piece
  const slots = digest.logo && typeof digest.logo === 'object' ? digest.logo : {}
  const pickLogo = slots.light ?? slots.dark ?? null
  const logoSvg = pickLogo && typeof pickLogo === 'object' && pickLogo.kind === 'svg' ? ((m) => (typeof m === 'string' ? cleanSvg(m) : null))(snapIcons(pickLogo.snap)?.logo?.logoSvg) : null

  // P3 (Security P3-3): the .gitignore beside the canvas first (logo.svg, source.*, and the cache when it
  // sits in the canvas folder); logo.svg is written only once it is ignored
  const gi = join(taste, '.gitignore')
  let ignored = true
  try {
    const before = existsSync(gi) && !lstatSync(gi).isSymbolicLink() ? readFileSync(gi, 'utf8') : ''
    const have = new Set(before.split(/\r?\n/).map((l) => l.trim()))
    const add = ['logo.svg', 'source.*', ...(cacheInTaste && cache ? ['icon-cache/'] : [])].filter((l) => !have.has(l))
    if (add.length) writeInside(taste, '.gitignore', (before && !before.endsWith('\n') ? before + '\n' : before) + add.join('\n') + '\n')
  } catch (e) {
    ignored = false
    notes.push(`⚠ ${gi} could not be written (${e.message})${logoSvg ? ', so logo.svg was not written: it is written only once .gitignore lists it' : ''}. Make .gitignore a plain file and run \`node measure.mjs icons ${taste} --run ${runShown}\` again.`)
  }

  /** @type {any} */
  let logo = null
  if (pickLogo && typeof pickLogo === 'object') {
    let file = null
    if (logoSvg && ignored) { writeInside(taste, 'logo.svg', logoSvg); file = 'logo.svg' }
    const slot = (t) => (t && typeof t === 'object' && t.slot ? { kind: /^(svg|img|css)$/.test(t.kind) ? t.kind : null, box: Array.isArray(t.slot.box) ? t.slot.box.slice(0, 4).map((v) => (Number.isFinite(+v) ? +v : 0)) : null, color: typeof t.slot.color === 'string' && HEXC.test(t.slot.color) ? t.slot.color : null } : null)
    const src = [slots.light, slots.dark].map((t) => (t && typeof t.src === 'string' && /^(https?:\/\/|data:)/.test(t.src) ? srcRef(t.src) : null)).find(Boolean) ?? null
    logo = { file, slots: { light: slot(slots.light), dark: slot(slots.dark) }, ...(src ? { src } : {}), note: 'reference only, git-ignored: the canvas draws a neutral mark in this slot, never the logo' }
    lines.push(file ? `Logo: ${file} (reference only, git-ignored; never drawn into a piece).` : `Logo: ${pickLogo.kind === 'svg' ? (logoSvg ? 'not written (no .gitignore)' : 'its markup was not kept') : `an ${pickLogo.kind === 'img' ? '<img>' : 'CSS background'}, not inline SVG (F-03)`}; slot recorded${src ? `, source ${src.startsWith('data:') ? 'inline data' : quote(src, 500)} as a reference (not downloaded)` : ''}.`)
  }

  writeInside(dir, 'icons.json', JSON.stringify({ sets: { octicons: VERSIONS.octicons, lucide: VERSIONS.lucide }, ...(offline ? { offline: true } : {}), icons: rows, logo }, null, 2) + '\n')
  console.log(DATA_NOTE) // P5: keys, stand-in words and the logo's source below come from the page
  if (offline) notes.push(`⚠ jsdelivr could not be reached (${offline}). ${lostOct} Octicons and ${lostLuc} Lucide icon${lostLuc === 1 ? '' : 's'} are size-only boxes for now (F-02); the page's own markup is still written. Add \`icons · offline: ${lostOct + lostLuc} size only\` to coverage.md, and run \`node measure.mjs icons ${taste} --run ${runShown}\` again when online.`)
  if (notes.length) console.log(notes.join('\n'))
  console.log(lines.length ? lines.join('\n') : 'No recurring icons in the app digest.')
  console.log(`\n${join(dir, 'icons.json')}: ${rows.filter((x) => x.file).length} of ${rows.length} icons drawn (${['page', 'octicons', 'lucide', 'neutral', 'none'].map((s) => `${rows.filter((x) => x.source === s).length} ${s}`).join(', ')}).`)
}
