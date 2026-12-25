// @ts-check
// loop 5 (R-02–R-11): what a page's motion.json says, in lines a builder can work from. One wording for the command, the digest and the
// blueprint. Whatever the file holds, only numbers, colours and this file's own words come out.
import { easeName } from './ease.mjs'
import { BARS, DOES, KINDS } from './motion-read.mjs'

const num = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)
const word = (/** @type {any} */ v, /** @type {readonly string[]} */ list, /** @type {string} */ or) => (list.includes(v) ? v : or)
const kind = (/** @type {any} */ v) => word(v, [...KINDS, 'itself', 'link'], 'shape')
const MANY = /** @type {Record<string, string>} */ ({ 'part of a heading': 'parts of a heading', media: 'pictures', card: 'cards', 'nav item': 'nav items' })
const some = (/** @type {number} */ n, /** @type {string} */ k) => (n > 1 ? `${n} ${MANY[k] ?? `${k}s`}` : k)
/** @param {any} e @param {boolean} [fitted] */
export const easeWords = (e, fitted = false) => (e === 'spring' ? 'as a spring' : Array.isArray(e) && e.length === 4 && e.every(Number.isFinite) ? easeName(/** @type {any} */ (e), fitted ? 0.02 : 0) + (fitted ? ' (fitted)' : '') : 'easing not read')

/** What changes, from → to. @param {any} c @param {boolean} [loop] it goes on without end: nothing arrives */
export function changeWords(c, loop = false) {
  const out = []
  for (const [k, v] of Object.entries(c ?? {})) {
    if (!Array.isArray(v)) continue
    const [a, b] = v.map(num)
    if (k === 'opacity') out.push(!loop && a < 0.05 && b > 0.95 ? 'fades in' : !loop && b < 0.05 ? 'fades out' : `opacity ${a} → ${b}`)
    else if (k === 'y') out.push(b === 0 && !loop ? `${a > 0 ? 'rises' : 'drops'} ${Math.abs(a)} px` : `y ${a} → ${b} px`)
    else if (k === 'x') out.push(b === 0 && !loop ? `slides in ${Math.abs(a)} px from the ${a > 0 ? 'right' : 'left'}` : `x ${a} → ${b} px`)
    else if (k === 'scale') out.push(`scale ${a} → ${b}`)
    else if (k === 'turn') out.push(`turns ${a}° → ${b}°`)
    else if (k === 'blur') out.push(`blur ${a} → ${b} px`)
    else if (k === 'clip') out.push(`uncovered from ${a}% to ${b}% clipped`)
    else if (k === 'draw') out.push('draws itself')
  }
  return out
}
const PROPS = /** @type {Record<string, string>} */ ({ boxShadow: 'shadow', width: 'width', height: 'height', maxHeight: 'height', gridTemplateRows: 'height', backgroundPosition: 'background position', maskImage: 'mask', clipPath: 'clip', borderColor: 'border colour', color: 'ink', backgroundColor: 'ground' })
const propWords = (/** @type {any} */ p) => [...new Set((Array.isArray(p) ? p : []).map((x) => (Object.hasOwn(PROPS, x) ? PROPS[x] : null)).filter(Boolean))].map((x) => `${x} changes`)
const colour = (/** @type {any} */ v) => (String(v).length <= 80 && /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?:[-+\d.e]+(?:%|deg)?|none|[\s,/]){1,24}\)|color\((?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020)(?:[-+\d.e]+%?|none|[\s/]){1,20}\))$/i.test(String(v)) ? String(v) : null)

/** One movement. @param {any} g */
export function moveLine(g) {
  const what = [...changeWords(g.change), ...propWords(g.props)].join(', ') || 'changes'
  const parts = word(g.parts, ['letters', 'words', 'lines'], '')
  const bits = [`${parts ? `heading, by ${parts} (${num(g.n)})` : some(num(g.n), kind(g.kind))}: ${what}`, `${num(g.ms)} ms`, easeWords(g.ease, g.fitted === true)]
  if (num(g.step)) bits.push(`${num(g.step)} ms apart`)
  return bits.join(' · ')
}
const place = (/** @type {any} */ s) => (num(s) > 0 ? `section ${num(s)}` : 'the page')

/** One loop. @param {any} l */
export function loopLine(l) {
  const w = word(l.what, ['marquee', 'spin', 'pulse', 'slides'], 'pulse'), n = num(l.n) > 1 ? ` ×${num(l.n)}` : ''
  if (w === 'marquee') { const v = num(l.speed); return `marquee${n}: ${l.axis === 'y' ? (v < 0 ? 'up' : 'down') : v < 0 ? 'to the left' : 'to the right'} at ${Math.round(Math.abs(v))} px a second, without end` }
  if (w === 'slides') return `slides${n}: change by themselves every ${num(l.every)} ms, ${changeWords(l.change).join(', ') || 'moving'} in ${num(l.ms)} ms`
  return `${w}${n} (${kind(l.kind)}): ${[...changeWords(l.change, true), ...propWords(l.props)].join(', ') || 'moves'} · ${num(l.ms)} ms${l.alternate === true ? ', there and back' : ''} · ${easeWords(l.ease)}`
}
/** One thing tied to scroll. @param {any} t */
export function tiedLine(t) {
  const c = changeWords(t.change).join(', ') || propWords(t.props).join(', ') || 'moves'
  const how = typeof t.rate === 'number' ? `moves ${Math.abs(num(t.rate))} px ${t.channel === 'x' ? 'sideways' : num(t.rate) < 0 ? 'up' : 'down'} for each px scrolled` : c
  return `${some(num(t.n) || 1, kind(t.kind))}: ${how}, following ${t.by === 'its way through the screen' ? 'its way through the screen' : 'the page'}${t.lag === true ? ', with a little lag' : ''}`
}
/** What a hover or a press does. @param {any} a @param {string} lead */
export const answerLine = (a, lead) => `${lead}: ${(Array.isArray(a.does) ? a.does : []).filter((/** @type {any} */ d) => d && typeof d === 'object').map((/** @type {any} */ d) => {
  const paint = Object.entries(d.paint ?? {}).map(([k, v]) => (Array.isArray(v) && colour(v[0]) && colour(v[1]) && Object.hasOwn(PROPS, k) ? `${PROPS[k]} ${colour(v[0])} → ${colour(v[1])}` : '')).filter(Boolean)
  const part = d.part === 'itself' ? 'itself' : `a ${kind(d.part)} ${d.beside === true ? 'elsewhere on the page' : 'in it'}`
  if (d.spin && typeof d.spin === 'object') return `${part}: spins, up to ${num(d.spin.peak)}° a second${num(d.spin.coast) ? `, and runs out over ${num(d.spin.coast)} ms once the pointer has left` : ''}`
  if (d.now === true) return `${part}: ${[...paint, ...(Array.isArray(d.does) ? d.does : []).filter((/** @type {any} */ x) => DOES.includes(x))].join(', ') || 'changes'} · at once`
  return `${part}: ${[...changeWords(d.change), ...paint, ...propWords(d.props)].join(', ') || 'changes'} · ${num(d.ms)} ms · ${easeWords(d.ease, d.fitted === true)}`
}).join('; ')}`
/** @param {any} s */
export const sceneLine = (s) => `drawn scene (${word(s.kind, ['canvas', 'video', 'animation file'], 'canvas')}, ${num(s.area)}% of the first screen): ${s.pace === 'still' ? 'stands still' : `${word(s.pace, ['slow', 'steady', 'fast'], 'slow')}, about ${num(s.changes)}% of it changes every third of a second`}${s.loops === true ? ', comes round to its start' : ''}${s.pointer === true ? ', answers to the pointer' : ''}`

/** 1.5.1: what is held at an edge of the screen, told where the header's line does not say it already @param {any} list @param {any} h @returns {string[]} */
export const barLines = (list, h) => (Array.isArray(list) ? list : []).filter((b) => b && ['top', 'foot', 'left', 'right', 'float'].includes(b.edge) && BARS.includes(b.says) && !(b.edge === 'top' && h && b.says !== 'partly leaves' && b.says !== 'comes in' && b.says !== 'sticks')).map((b) => {
  const at = b.edge === 'top' ? 'the top' : b.edge === 'foot' ? 'the foot' : `the ${b.edge} side`
  const does = /** @type {Record<string, string>} */ ({ stays: 'stays on screen', leaves: 'leaves, all of it, when the page is scrolled down', 'leaves, comes back': 'leaves, all of it, on the way down, and comes back on the way up', 'partly leaves': 'some of it leaves on the way down, the rest stays: see the strips', 'comes in': 'is not there at first; comes in on the way down', sticks: 'stands further down at first, and sticks there once the page reaches it' })[b.says]
  return b.edge === 'float' ? `one small thing floats at the edge of the screen (${num(b.height)} px high): ${does}` : `bar at ${at} of the screen (${num(b.height)} px): ${does}`
})
/** the header in one line @param {any} h @param {string} [name] */
const headerLine = (h, name = 'header') => {
  const g = Array.isArray(h.ground) ? h.ground.map(colour) : [], hs = Array.isArray(h.height) ? h.height.map(num) : [0, 0]
  return `${name}: ${[h.hides === true ? 'comes along' : h.held === true ? 'stays on screen' : 'scrolls away with the page', h.hides === true && `hides on the way down${h.returns === true ? ', back on the way up' : ''}`, Math.abs(hs[0] - hs[1]) > 3 && `${hs[0]} → ${hs[1]} px high`, g[0] !== g[1] && g[1] && `takes the ground ${g[1]}`, h.line === true && 'gains a shadow', h.glass === true && 'turns to glass'].filter(Boolean).join(', ')}`
}
/** 1.5.1: one block that sticks @param {any} p */
export const pinLine = (p) => (p.stack && typeof p.stack === 'object' ? `stacks: ${num(p.stack.at)} of ${num(p.stack.n)} blocks that stop at one line, ${num(p.top)} px from the top, each sliding over the one before · held for ${num(p.hold)} px` : p.small === true ? `${kind(p.kind)} sticks ${num(p.top)} px from the top while the page scrolls ${num(p.hold)} px` : `pinned: stays put while the page scrolls ${num(p.hold)} px`)
/** 1.5.1 @param {any} f */
export const filmLine = (f) => `${num(f.n) > 1 ? `${num(f.n)} films run by themselves` : 'a film runs by itself'}, ${f.loop === true ? 'round and round' : 'once'}: a drawn picture in its place should move a little too`
/** 1.5.1: under the pointer, what one thing of each kind did; and which did nothing @param {any} m @returns {string[]} */
export function stillLines(m) {
  const on = ['button', 'link', 'card', 'nav item'], did = new Set((Array.isArray(m.hover) ? m.hover : []).map((/** @type {any} */ h) => h?.on))
  const none = (Array.isArray(m.pointed) ? m.pointed : []).filter((/** @type {any} */ p) => on.includes(p) && !did.has(p))
  const hid = on.filter((p) => (Array.isArray(m.covered) ? m.covered : []).includes(p) && !did.has(p))
  return [...none.map((/** @type {string} */ p) => `${p}: nothing changed (one was tried)`), ...hid.map((p) => `${p}: one was found, but the pointer could not reach it (something lies over it, or the page moved it away)`), ...(Array.isArray(m.pointed) && on.some((p) => !m.pointed.includes(p) && !did.has(p) && !hid.includes(p)) ? [`not tried, for none was found: ${on.filter((p) => !m.pointed.includes(p) && !did.has(p) && !hid.includes(p)).join(', ')} (no sign that nothing happens there)`] : [])]
}

/** How the page as a whole behaves: header, counts, scrolling, reduced motion. @param {any} m @returns {string[]} */
export function pageLines(m) {
  const list = (/** @type {any} */ v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
  const h = m.header, page = /** @type {string[]} */ ([])
  if (h && typeof h === 'object') page.push(headerLine(h))
  page.push(...barLines(m.bars, h))
  const f = m.phone && typeof m.phone === 'object' ? m.phone : null
  if (f?.header && typeof f.header === 'object') page.push(headerLine(f.header, 'header on a phone'))
  if (f) page.push(...barLines(f.bars, f.header).map((l) => `on a phone, ${l}`))
  if (m.push && typeof m.push === 'object') page.push(`${num(m.push.at)} ms after it begins to load, something comes in at the top and pushes the page down ${num(m.push.px)} px, ${num(m.push.ms) > 60 ? `over ${num(m.push.ms)} ms` : 'in one step'}`)
  if (num(m.clocks)) page.push(`${num(m.clocks) > 1 ? `${num(m.clocks)} numbers of a clock tick` : 'a clock ticks'} once a second`)
  for (const c of list(m.counts)) page.push(`a number counts up over ${num(c.ms)} ms, on ${c.on === 'scroll' ? 'scroll' : 'load'}`)
  page.push(num(m.smooth) ? `scrolling glides: about ${num(m.smooth)} ms after a turn of the wheel` : 'scrolling is the browser\'s own')
  if (m.follower === true) page.push('something follows the cursor')
  if (typeof m.reduced?.says === 'string') page.push(`asked for reduced motion, it ${word(m.reduced.says, ['stands still', 'moves less', 'moves as before'], 'moves as before')}`)
  return page
}

/** The motion of one page. @param {any} m a parsed motion.json @returns {string[]} */
export function motionLines(m) {
  /** @type {string[]} */
  const out = []
  const list = (/** @type {any} */ v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
  const add = (/** @type {string} */ head, /** @type {string[]} */ lines) => { if (!lines.length) return
    const n = new Map()
    for (const l of lines) n.set(l, (n.get(l) ?? 0) + 1)
    out.push('', `**${head}**`, ...[...n].map(([l, k]) => `- ${l}${k > 1 ? ` · ${k} alike` : ''}`))
  }
  add('On load, in order', list(m.load).map((g) => `${num(g.start)} ms · ${place(g.section)} · ${moveLine(g)}`))
  add('On scroll', list(m.reveals).map((g) => `${place(g.section)} · ${moveLine(g)}${typeof g.at === 'number' ? ` · begins ${Math.round(num(g.at) * 100)}% down the screen` : ''}${g.again === true ? ' · again each time' : ''}`))
  add('Tied to the scroll', [...list(m.tied).map((t) => `${place(t.section)} · ${tiedLine(t)}`), ...list(m.pins).map((p) => `${place(p.section)} · ${pinLine(p)}`)])
  add('Always running', [...list(m.loops).map((l) => `${place(l.section)} · ${loopLine(l)}`), ...list(m.films).map((f) => `${place(f.section)} · ${filmLine(f)}`), ...list(m.scenes).map(sceneLine)])
  add('Under the pointer', [...list(m.hover).map((a) => answerLine(a, word(a.on, ['button', 'link', 'card', 'nav item', 'row'], 'button'))), ...stillLines(m), ...list(m.opens).map((a) => answerLine(a, a.way === 'close' ? 'a part closes' : a.on === 'tab' ? 'a tab opens' : 'a part opens'))])
  const page = pageLines(m)
  if (![m.load, m.reveals, m.tied, m.pins, m.loops, m.films, m.scenes].some((l) => list(l).length)) out.push('', 'Nothing was seen to move by itself or on scroll on this page.')
  add('The page', page)
  if (m.rough === true) out.push('', `⚠ The page drew only ${num(m.fps)} frames a second: fitted times and easings are rough.`)
  if (m.stopped === true) out.push('', '⚠ The page is long: the recording ended before its foot.')
  if (m.cut === true) out.push('', '⚠ More moves on this page than was kept.')
  return out.slice(1)
}
