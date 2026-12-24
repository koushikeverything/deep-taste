// @ts-check
// loop 4 U3 (R-02, R-05, F-03, F-04, F-05): one page measured at six widths. Read-only: it changes the
// viewport through Emulation, reloads once for the phone width, scrolls, reads layout and computed styles,
// and reads authored rules through lib/fluid.mjs's DevTools allow-list. It never clicks by itself, types, submits,
// or writes to storage. Its one change to the page is page/unroll.js's (a website that scrolls inside a window of its own), put back at each width.
// - 375 is a phone: mobile metrics, touch, and (through opts.userAgent, which the caller owns: the walk's
//   and M site's phone user agent, S10) a reload, as `snap --phone` does. The caller guards that reload
//   the same way (lib/walk.mjs: goCheck before anything is snapped).
// - 768, 1024, 1280, 1440 and 1920: the viewport is resized and the page settles, with no reload.
// - At each width: sections (lib/sections.mjs types them), regions and the content container, text roles
//   (size, line height, tracking), the header nav against its menu button, <picture> and srcset sources
//   (a hash and a format, never the URL), and a screenshot of the whole page, to 8000px (widths/<w>.png when opts.dir is set).
// - At 1440 only: effects, media, components (page/components.js), quality (lib/quality.mjs), voice (lib/voice.mjs: only its
//   patterns are kept; page/copy.js's text never leaves this function), and fluid type: the authored
//   expression of each role through DevTools, the @media breakpoints, and a clamp fit over the six sizes.
// - 1.4.3: before anything is measured at a width, blocks still waiting to appear are scrolled to again (SETTLE);
//   the phone's header is read before the scroll too, since many hide on it; and, only when the caller passes
//   openMenu (the walk does, for a website run, with its own click guard), the header's menu is opened at 375,
//   last of all, measured and shot (widths/375-menu.png). The reload that ends the phone pass closes it.
// - The original viewport is put back at the end, whatever happened (and the page reloaded once more when
//   the phone width reloaded it).
// Check round 1:
// - W6: every page-script result (and lib/fluid.mjs's authored CSS) goes through lib/scrub.mjs here, in Node,
//   before it is kept: a page can patch the prototypes its own in-page caps use.
// - W2: after the phone reload the page is read for a bot challenge before anything is measured or shot at
//   375. On one, the sweep throws (err.challenge holds the page's challengeState), the restoring reload is
//   skipped (the site is not asked again) and no 375 measure or shot exists.
// - W7: rich.copyGrams, salted hashes of every 8-word run of the page's text blocks (page/copy.js), so
//   lib/audit.mjs:copiedPhrases can find the site's body copy in a canvas without the words being kept.
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate, sleep, timeout } from './chrome.mjs'
import { breakpoints } from './breakpoints.mjs'
import { authored, fit, mediaQueries } from './fluid.mjs'
import { wordmark } from './wordmark.mjs'
import { COMPONENTS, COPY, EFFECTS, FACES, HIDDEN, MEDIA, MENU, QUALITY, REGIONS, ROLL_BACK, SECTIONS, SETTLE, SETTLE_ONCE, SIGNS, TYPE, UNROLL, probe } from './page.mjs'
import { quote } from './digest-format.mjs'
import { quality } from './quality.mjs'
import { scrub } from './scrub.mjs'
import { classifyAll } from './sections.mjs'
import { challengeMessage } from './session.mjs'
import { voice } from './voice.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */

/** R-02: the six widths, narrowest first. */
export const WIDTHS = Object.freeze([375, 768, 1024, 1280, 1440, 1920])
/** The width the rich pass (effects, media, components, quality, voice, fluid) runs at. */
export const RICH = 1440
/** The phone width: emulated as a phone and reloaded. */
export const PHONE_W = 375
/** Viewport heights: a phone, a tablet in portrait, a desktop. */
export const heightAt = (/** @type {number} */ w) => (w <= 400 ? 812 : w <= 800 ? 1024 : 900)

// The header's nav against its menu button: visible text links and whether a menu opener shows. Booleans
// and counts only; the class names and labels it tests are never returned.
const NAV = `(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; return !el.checkVisibility || el.checkVisibility() }
  const header = document.querySelector('header, [role=banner]')
  if (!header) return null
  const links = [...header.querySelectorAll('a[href]')].filter((a) => shown(a) && !a.querySelector('svg, img') && (a.textContent || '').trim()).length
  const isMenu = (b) => /menu|navigation|\\bnav\\b|burger|drawer|hamburger/i.test([b.getAttribute('aria-label') || '', b.id, typeof b.className === 'string' ? b.className : '', b.getAttribute('aria-controls') || ''].join(' ')) || (b.hasAttribute('aria-expanded') && !(b.textContent || '').trim())
  const btn = [...header.querySelectorAll('button, [role=button], summary')].filter(shown).find(isMenu)
  const r = btn ? btn.getBoundingClientRect() : null
  return { links, menuButton: !!btn, menuBox: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null }
})()`

// <picture> and srcset images: which source the browser picked, as a hash of currentSrc plus its format.
// The URL itself is never returned.
const PICTURES = `(() => {
  const hash = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(36) }
  const fmt = (u) => { if (!u) return null; const d = /^data:image\\/([a-z+]+)/i.exec(u); if (d) return d[1].replace('svg+xml', 'svg').toLowerCase(); const m = /\\.(jpe?g|png|webp|avif|gif|svg)(?:[?#]|$)/i.exec(u); return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : null }
  return [...document.querySelectorAll('img')].filter((i) => i.closest('picture') || i.getAttribute('srcset')).slice(0, 80).map((img, i) => {
    const r = img.getBoundingClientRect(), s = getComputedStyle(img)
    return { i, picture: !!img.closest('picture'), src: img.currentSrc ? hash(img.currentSrc) : null, format: fmt(img.currentSrc), natural: [img.naturalWidth, img.naturalHeight], box: [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)], shown: r.width >= 2 && r.height >= 2 && s.display !== 'none' && s.visibility !== 'hidden' }
  })
})()`

/** The computed size, line height and tracking of the element each selector finds (the 1440 roles, followed at every width). @param {Record<string, string>} sel */
const ROLE_SIZES = (sel) => `(() => {
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  const out = {}
  for (const [k, q] of Object.entries(${JSON.stringify(sel)})) {
    let el = null
    try { el = document.querySelector(q) } catch {}
    if (!el) { out[k] = null; continue }
    const s = getComputedStyle(el), r = el.getBoundingClientRect()
    out[k] = { size: px(s.fontSize), lineHeight: s.lineHeight === 'normal' ? 'normal' : px(s.lineHeight), tracking: s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing), shown: r.width >= 2 && r.height >= 2 && s.display !== 'none' && s.visibility !== 'hidden' }
  }
  return out
})()`

/** W7: the shape lib/audit.mjs reads: { v: 1, n: 8, salt, grams }. */
export const GRAM_WORDS = 8
export const GRAM_CAP = 20000
/**
 * W7: the salted hashes of every run of GRAM_WORDS consecutive words of each text block: the first 16 hex
 * characters of sha256(salt + ' ' + the words, lowercased, one space apart). Words are /[\p{L}\p{N}']+/gu.
 * Unique, at most GRAM_CAP. The words themselves are never returned.
 * @param {{ text?: unknown }[]} blocks @param {string} [salt] 16 hex characters (a new one per sweep by default)
 */
export function copyGrams(blocks, salt = randomBytes(8).toString('hex')) {
  /** @type {Set<string>} */
  const grams = new Set()
  for (const b of blocks ?? []) {
    const words = String(b?.text ?? '').toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
    for (let i = 0; i + GRAM_WORDS <= words.length && grams.size < GRAM_CAP; i++)
      grams.add(createHash('sha256').update(salt + ' ' + words.slice(i, i + GRAM_WORDS).join(' ')).digest('hex').slice(0, 16))
    if (grams.size >= GRAM_CAP) break
  }
  return { v: 1, n: GRAM_WORDS, salt, grams: [...grams] }
}

/** After a resize or reload: wait until the DOM stops growing (a single-page app fires no load event). @param {Send} send */
async function settleDom(send, max = 5000) {
  const t0 = Date.now()
  let last = -1, same = 0
  await sleep(350)
  while (Date.now() - t0 < max) {
    const n = await evaluate(send, 'document.readyState === "complete" ? document.getElementsByTagName("*").length : -1').catch(() => -1)
    if (n > 0 && n === last) { if (++same >= 2) return }
    else same = 0
    last = n
    await sleep(250)
  }
}

/** 1.4.5 (A-09): said wherever a page was unrolled (page/unroll.js) */
export const WINDOWED = 'This page scrolls inside a window of its own: it was let grow to its content while it was measured, then put back. Shots below the first show the page without that window; what stands still around it is on the first.'

const FEATURE_KEYS = ['words', 'headings', 'images', 'cards', 'buttons', 'links', 'prices', 'logoRow', 'quotes', 'stats', 'details', 'forms']
/** how unlike two sections' features are, 0 (alike) to 1 @param {any} a @param {any} b */
const unlike = (a, b) => (a && b ? FEATURE_KEYS.reduce((d, k) => d + Math.abs((+a[k] || 0) - (+b[k] || 0)) / Math.max(+a[k] || 0, +b[k] || 0, 1), 0) / FEATURE_KEYS.length : 1)

/**
 * R-02: which section at another width is which section at 1440. An alignment in page order (an edit
 * distance): the same type costs little, another type costs by how unlike their features are, and a
 * section with no partner (shown or hidden at this width) costs a fixed gap. Returns, for each section of
 * \`other\`, the index of its partner in \`base\`, or -1.
 * @param {{ type: string, features?: any }[]} base @param {{ type: string, features?: any }[]} other @returns {number[]}
 */
export function align(base, other) {
  const GAP = 0.8
  const cost = (/** @type {any} */ a, /** @type {any} */ b) => (a.type === b.type ? unlike(a.features, b.features) * 0.5 : 0.6 + unlike(a.features, b.features) * 0.4)
  const m = base.length, n = other.length
  const D = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j * GAP : j === 0 ? i * GAP : 0)))
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) D[i][j] = Math.min(D[i - 1][j - 1] + cost(base[i - 1], other[j - 1]), D[i - 1][j] + GAP, D[i][j - 1] + GAP)
  const out = Array(n).fill(-1)
  for (let i = m, j = n; i > 0 && j > 0; ) {
    if (Math.abs(D[i][j] - (D[i - 1][j - 1] + cost(base[i - 1], other[j - 1]))) < 1e-9) { out[j - 1] = i - 1; i--; j-- }
    else if (Math.abs(D[i][j] - (D[i - 1][j] + GAP)) < 1e-9) i--
    else j--
  }
  return out
}

/** @param {any} r a page/regions.js region */
const regionOf = (r) => ({ name: r.name, how: r.how, box: r.box, surface: r.surface ?? null, panel: r.panel ?? null })
/** @param {any} roles page/type.js roles → { role: { size, lineHeight, tracking } } */
const sizesOf = (roles) => Object.fromEntries(Object.entries(roles ?? {}).filter(([, r]) => r).map(([k, r]) => [k, { size: r.size, lineHeight: r.lineHeight, tracking: r.tracking?.px ?? 0 }]))
/** authored()'s result without its candidate lists */
const slim = (a) => (a ? Object.fromEntries(Object.entries(a).map(([p, v]) => [p, v ? { value: v.value, resolved: v.resolved, origin: v.origin, selector: v.selector, media: v.media, from: v.from } : null])) : null)

/**
 * R-02: measures the page at each width. Read-only (see the header). The page must already be loaded and
 * settled at its original viewport.
 * @param {Send} send the page's DevTools send
 * @param {{ events: (method: string) => Promise<any>, dir?: string, widths?: readonly number[],
 *   ready?: () => Promise<unknown>, openMenu?: () => Promise<string>, menuDone?: () => string,
 *   userAgent?: (phone: boolean) => Promise<unknown>, original?: { width: number, height: number, deviceScaleFactor: number, mobile: boolean }, site?: boolean, unroll?: boolean }} opts
 *   events: the tab's event waiter (for the phone reload); dir: the folder for widths/<w>.png; userAgent: the
 *   unroll: true only for a website (1.4.5): its own scrolling window is let grow while it is measured;
 *   ready: run after the phone reload (the walk hides a cookie banner that came back, and closes a box over the page), '' or a note; openMenu: opens the phone menu,
 *   '' when it did, else why not;
 *   caller's phone user agent on (true) or the original back (false), S10; original: the viewport to put back
 *   (default: read from the page); site: a website run (the challenge message says what to do next)
 */
export async function sweep(send, opts) {
  // W6: every page-script result is scrubbed in Node (one line, capped, bounded) before it is kept
  /** @param {string} expr @param {{ str?: number, depth?: number, items?: number }} [o] */
  const read = async (expr, o) => scrub(await evaluate(send, expr), o)
  const widths = [...(opts.widths ?? WIDTHS)].sort((a, b) => a - b)
  const original = opts.original ?? { ...(await evaluate(send, '({ width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio })')), mobile: false }
  const shots = opts.dir ? join(opts.dir, 'widths') : null
  if (shots) mkdirSync(shots, { recursive: true })
  /** @type {string[]} */
  const notes = []
  /** @type {any[]} */
  const at = []
  /** @type {any} */
  let rich = null
  /** @type {any} */
  let fluid = null
  /** @type {Record<string, string>} the 1440 roles' selectors, followed at every other width */
  let followed = {}
  const reloadAndSettle = async () => {
    const loaded = opts.events('Page.loadEventFired')
    await send('Page.reload')
    await timeout(loaded, 30_000)
    await settleDom(send)
  }
  /** blocks that stayed hidden however often they were visited: not waited for again at the next width */
  let stuck = 0
  /** @param {number} w */
  const reveal = async (w) => {
    if (opts.site === false) return // a product: scrolled as before, nothing visited again
    const count = async () => Number(await evaluate(send, HIDDEN).catch(() => 0)) || 0
    const waiting = await count()
    if (!waiting || (waiting === stuck && w !== PHONE_W && w !== RICH)) return
    await evaluate(send, SETTLE)
    const now = await count()
    if (now > stuck) notes.push(`${now} block(s) at ${w} stayed invisible after scrolling to each: what they hold is not measured there. Look at widths/${w}.png.`)
    stuck = Math.max(stuck, now)
  }
  /** 1.4.5: a page that scrolls inside its own window, unrolled at each width (a website only) */
  const unroll = async () => {
    if (opts.unroll !== true) return
    if (await evaluate(send, UNROLL).catch(() => null)) windowed = true
  }
  const rollBack = async () => { if (opts.unroll === true) await evaluate(send, ROLL_BACK).catch(() => null) }
  let windowed = false
  /** 1.5.1: signs that the page moves @type {Record<string, number> | null} */
  let signs = null
  /** the phone's header as it stood before the scroll @type {{ header: any, nav: any } | null} */
  let before = null
  /** @param {number} w @param {boolean} phone */
  const measure = async (w, phone) => {
    await reveal(w)
    await evaluate(send, 'scrollTo(0, 0)')
    const sec = await read(SECTIONS)
    const gone = phone && before?.header && (!sec.header || sec.header.box[1] < 0)
    if (gone) sec.header = before?.header
    const typed = classifyAll(sec)
    const rg = await read(REGIONS)
    const tyRaw = await evaluate(send, TYPE)
    const ty = scrub(tyRaw)
    // a role's selector is followed at every width, so it is kept whole (one line, at most 400, as page/type.js caps it)
    const wide = scrub(tyRaw, { str: 400 })
    for (const [k, r] of Object.entries(ty?.roles ?? {})) if (r && wide?.roles?.[k]?.selector) r.selector = wide.roles[k].selector
    const isRich = w === RICH
    // 1.4.5: what letters a drawn wordmark is set in: measures and names of open families, nothing of the logo itself
    const logo = isRich && opts.site !== false ? sec.header?.outline?.find((/** @type {any} */ o) => o.kind === 'logo') : null
    if (logo) {
      const face = await wordmark(send, [logo.box[0], logo.box[1] + sec.header.box[1], logo.box[2], logo.box[3]]).catch(() => null)
      if (face) logo.face = face
    }
    if (isRich) followed = Object.fromEntries(Object.entries(ty.roles ?? {}).filter(([, r]) => r?.selector).map(([k, r]) => [k, r.selector]))
    const row = {
      width: w,
      height: heightAt(w),
      phone,
      page: sec.page,
      header: sec.header,
      footer: sec.footer,
      sections: typed,
      regions: (rg.regions ?? []).map(regionOf),
      container: rg.container ?? null,
      type: sizesOf(ty.roles),
      followed: Object.keys(followed).length ? await read(ROLE_SIZES(followed)) : {},
      nav: gone && before?.nav ? before.nav : await read(NAV),
      pictures: await read(PICTURES),
      shot: null,
    }
    if (shots) {
      await evaluate(send, 'scrollTo(0, 0)')
      // A-09: the whole page (to 8000px), so its lower sections and its rhythm can be compared at every width
      const tall = Math.max(200, Math.min(8000, Number(await evaluate(send, 'Math.max(innerHeight, document.documentElement.scrollHeight)')) || 900))
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: tall, scale: w === PHONE_W ? 0.5 : 1 } })
      const f = join(shots, `${w}.png`)
      writeFileSync(f, Buffer.from(r.data, 'base64'))
      row.shot = `widths/${w}.png`
    }
    at.push(row)
    if (!isRich) return
    // R-06, R-07, R-09, R-10, R-11 at 1440 only; each read stands alone, so one failing page script costs only its key
    /** @template T @param {string} what @param {() => Promise<T>} f @returns {Promise<T | null>} */
    const tryRead = async (what, f) => {
      try {
        return await f()
      } catch (e) {
        notes.push(`${what}: ${quote(String(/** @type {any} */ (e)?.message ?? e).split('\n')[0], 120)}`)
        return null
      }
    }
    // W6, W7: the page's text blocks stay in memory here: voice() counts them, copyGrams() hashes them, and
    // both keep no words; the blocks are dropped at the end of this function
    const copy = await tryRead('copy', async () => scrub(await evaluate(send, COPY), { str: 2000, items: 400, depth: 3 }))
    const blocks = Array.isArray(copy?.blocks) ? copy.blocks : []
    rich = {
      width: w,
      roles: ty.roles ?? {},
      prose: ty.prose ?? null,
      textEffects: ty.effects ?? null,
      faces: await tryRead('faces', () => read(FACES)),
      effects: await tryRead('effects', () => read(EFFECTS)),
      media: await tryRead('media', () => read(MEDIA)),
      components: await tryRead('components', () => read(COMPONENTS)),
      quality: await tryRead('quality', async () => scrub(quality(await read(QUALITY)))),
      voice: copy ? await tryRead('voice', async () => scrub(voice(blocks))) : null,
      copyGrams: copy ? copyGrams(blocks) : null,
    }
    const mq = scrub(await tryRead('mediaQueries (F-03: the DevTools route failed; breakpoints come from what changed alone)', () => mediaQueries(send)), { items: 400 })
    /** @type {Record<string, any>} */
    const roles = {}
    for (const [k, sel] of Object.entries(followed)) roles[k] = { selector: sel, authored: scrub(slim(await tryRead(`authored ${k}`, () => authored(send, sel)))) }
    fluid = { breakpoints: mq?.breakpoints ?? [], queryCount: mq?.queries.length ?? 0, queries: (mq?.queries ?? []).slice(0, 120), roles }
  }

  let reloaded = false
  /** W2: the phone reload met a challenge: no restoring reload (the site is not asked again) */
  let challenged = false
  try {
    // the rich width first (the page is there already), then down, then up, then the phone
    const order = [...widths.filter((w) => w === RICH), ...widths.filter((w) => w < RICH && w !== PHONE_W).reverse(), ...widths.filter((w) => w > RICH), ...widths.filter((w) => w === PHONE_W)]
    for (const w of order) {
      const phone = w === PHONE_W
      if (phone) {
        // the phone: as snap --phone does it (the caller has already checked the page's address may be reloaded)
        await opts.userAgent?.(true)
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: heightAt(w), deviceScaleFactor: 2, mobile: true })
        await send('Emulation.setTouchEmulationEnabled', { enabled: true })
        reloaded = true
        await reloadAndSettle()
        // W2: the reload is a new request: a challenge stops the sweep before anything at 375 is read or shot
        const ch = scrub(await evaluate(send, probe('challengeState')).catch(() => null), { str: 300 })
        if (ch?.challenge) {
          challenged = true
          const err = new Error(challengeMessage(ch, 'snap --widths', !!opts.site))
          Object.assign(err, { challenge: ch })
          throw err
        }
        /** what covers the page can open a while after the load: looked for before the scroll and after it */
        const clear = async () => { const said = await opts.ready?.()?.catch?.((/** @type {any} */ e) => { if (e?.challenge) challenged = true; throw e }); if (said && !notes.includes(String(said))) notes.push(String(said)) }
        await clear()
        // 1.5.1: the phone's first screen as a visitor meets it: many headers hide on the scroll that follows
        if (shots) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(shots, `${w}-top.png`), Buffer.from(r.data, 'base64')) }
        before = { header: (await read(SECTIONS))?.header ?? null, nav: await read(NAV) }
        await unroll()
        stuck = 0 // another page load: nothing is known to be stuck
        await evaluate(send, opts.site === false ? SETTLE_ONCE : SETTLE) // F-04: capped at 20000px; lazy parts load as at 1440
        await clear()
      } else {
        await rollBack() // the window is found again at its size at this width
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: heightAt(w), deviceScaleFactor: 1, mobile: false })
        await settleDom(send, 3000)
        await unroll()
      }
      if (w === RICH && opts.site !== false) signs = signsFrom(await read(SIGNS).catch(() => null))
      await measure(w, phone)
      if (phone && shots) at[at.length - 1].top = `widths/${w}-top.png`
      if (phone && opts.openMenu) {
        await rollBack()
        const row = at[at.length - 1]
        // what the MENU reader takes for a panel before any press is part of the page; a menu can put #menu in the address, which would outlast the reload
        const shut = await read(MENU), here = await evaluate(send, 'location.href')
        let why = await opts.openMenu().catch((/** @type {any} */ e) => {
          if (e?.challenge) challenged = true
          if (e?.challenge || e?.wall) throw e // a bot check or a wall that opened late: the page is not measured behind it
          return `it failed (${quote(String(e?.message ?? e).split('\n')[0], 120)})`
        })
        // the panel fades or slides in: read until it holds something and two reads agree, 6 s at most
        let open = null, last = ''
        for (const t0 = Date.now(); !why && Date.now() - t0 < 6000; await new Promise((r) => setTimeout(r, 350))) {
          const m = await read(MENU), now = m?.outline?.length && !(shut && JSON.stringify(shut.box) === JSON.stringify(m.box) && shut.links === m.links) ? JSON.stringify(m) : ''
          if (now) open = m
          if (now && now === last) break
          last = now
        }
        why = opts.menuDone?.() || why
        if (open) {
          row.menu = open
          if (shots) {
            const r = await send('Page.captureScreenshot', { format: 'png' })
            writeFileSync(join(shots, `${w}-menu.png`), Buffer.from(r.data, 'base64'))
            row.menu.shot = `widths/${w}-menu.png`
          }
        } else notes.push(`the phone menu was not captured: ${why || 'no open panel was found after the press'}. Say so in coverage.md.`)
        await evaluate(send, `location.href !== ${JSON.stringify(here)} && location.href.split('#')[0] === ${JSON.stringify(here)}.split('#')[0] && history.replaceState(history.state, '', ${JSON.stringify(here)})`).catch(() => {})
      }
    }
  } finally {
    await rollBack()
    // put the original viewport back, and the desktop page with it when the phone reloaded it
    await send('Emulation.setDeviceMetricsOverride', original).catch(() => {})
    if (reloaded) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {})
      await opts.userAgent?.(false)
      if (!challenged) await reloadAndSettle().catch(() => {})
    } else await settleDom(send, 3000).catch(() => {})
  }
  if (windowed) notes.push(WINDOWED)
  at.sort((a, b) => a.width - b.width)
  // R-02: each section carries its 1440 partner's type (its own classification stays as ownType when it
  // differs), so a grid that is one column on a phone is still the feature grid; features are kept at 1440 only
  const base = at.find((x) => x.width === RICH)?.sections ?? null
  for (const x of at) {
    const match = base && x.width !== RICH ? align(base, x.sections) : x.sections.map((/** @type {any} */ _, /** @type {number} */ i) => (base ? i : -1))
    x.sections = x.sections.map((/** @type {any} */ s, /** @type {number} */ i) => {
      const { features, outline, ...rest } = s
      const partner = match[i] >= 0 && base ? base[match[i]] : null
      return { ...rest, ...(partner && partner.type !== s.type ? { type: partner.type, ownType: s.type } : {}), match: match[i] >= 0 ? match[i] : null, ...(x.width === RICH ? { features } : {}), ...(x.width === RICH || x.width === PHONE_W ? { outline } : {}) }
    })
  }
  for (const x of at) if (x.header && x.width !== RICH && x.width !== PHONE_W) delete x.header.outline
  // R-05: the fit of each 1440 role over the sizes its element had at each width
  if (fluid)
    for (const [k, r] of Object.entries(fluid.roles)) {
      // A-09: a site that swaps the element at a width (another h1 for phones) leaves nothing to follow there: the
      // size of the element that has the role at that width stands in, marked by: 'role'
      const sizes = at.map((x) => {
        if (x.followed?.[k]?.shown) return { width: x.width, px: x.followed[k].size }
        const own = x.type?.[k]?.size
        return Number.isFinite(own) ? { width: x.width, px: own, by: 'role' } : { width: x.width, px: NaN }
      }).filter((s) => Number.isFinite(s.px))
      r.sizes = sizes
      r.fit = sizes.length >= 2 ? fit(sizes) : null
    }
  const out = { version: 1, ...(signs ? { signs } : {}), widths, original: { width: original.width, height: original.height }, phone: widths.includes(PHONE_W) ? { width: PHONE_W, reloaded } : null, at, rich, fluid, notes, breakpoints: /** @type {any} */ (null) }
  out.breakpoints = breakpoints(out)
  return out
}

/** 1.5.1: the page answers in its own world and may answer anything: only whole numbers, by our own names, are kept @param {any} s */
const signsFrom = (s) => (s && typeof s === 'object' ? Object.fromEntries(['stick', 'runs', 'enters', 'films', 'scenes', 'held'].map((k) => [k, typeof s[k] === 'number' && Number.isFinite(s[k]) ? Math.min(9999, Math.max(0, Math.round(s[k]))) : 0])) : null)
/** 1.5.1: signs of motion in words, or '' when there are none (or an older sweep) @param {any} s */
export const signsOf = (s) => {
  const n = (/** @type {string} */ k) => (Number.isFinite(s?.[k]) && s[k] > 0 ? Math.round(s[k]) : 0)
  return [n('stick') && `${n('stick')} that stick`, n('runs') && `${n('runs')} that run on`, n('enters') && `${n('enters')} that come in`, n('held') && `${n('held')} moved by a script`, n('films') && `${n('films')} film${n('films') > 1 ? 's' : ''}`, n('scenes') && `${n('scenes')} drawn scene${n('scenes') > 1 ? 's' : ''}`].filter(Boolean).join(', ')
}
/**
 * The console lines for a sweep: its widths, the breakpoint table, the fitted fluid sizes and the 1440
 * section types. Built from numbers, section types and role names only.
 * @param {any} sw @returns {string[]}
 */
export function sweepSummary(sw) {
  const rows = sw.breakpoints?.rows ?? []
  const at = sw.at?.find((/** @type {any} */ a) => a.width === RICH)
  const roles = Object.entries(sw.fluid?.roles ?? {}).filter(([, r]) => /** @type {any} */ (r).fit)
  return [
    `Widths: ${sw.widths.join(', ')}${sw.phone?.reloaded ? ` (${sw.phone.width} as a phone, reloaded; the desktop is back${sw.at?.some((/** @type {any} */ a) => a.menu) ? '; its menu opened: widths/375-menu.png' : ''})` : ''} → sweep.json, widths/<w>.png`,
    `Authored breakpoints: ${sw.breakpoints?.authored?.length ? sw.breakpoints.authored.join(', ') : 'none read'}`,
    rows.length ? 'What changes:\n' + rows.map((/** @type {any} */ r) => `- ${r.width}${r.authored.length ? '' : ` (seen between ${r.from} and ${r.to})`}: ${r.changes.join('; ')}`).join('\n') : 'What changes: nothing measured changes between the widths',
    roles.length ? 'Fluid type (fitted over the widths): ' + roles.map(([k, r]) => `${k} ${/** @type {any} */ (r).fit.value ?? /** @type {any} */ (r).fit.description}`).join(' | ') : '',
    ...(signsOf(sw.signs) ? [`It shows signs of motion (${signsOf(sw.signs)}): record it now, before the next page, with \`node explore.mjs motion <run>\``] : []),
    at ? `Sections at ${RICH}: ${at.sections.map((/** @type {any} */ s) => s.type).join(', ') || 'none'}` : '',
    ...(sw.notes ?? []).map((/** @type {string} */ n) => `⚠ ${n}`),
  ].filter(Boolean)
}
