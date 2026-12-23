// @ts-check
// Loop 4 R-01, `E pages <run>`: which pages a website run visits. The page types come from the site's
// sitemap (robots.txt, then /sitemap.xml, through lib/docs.mjs's bounded fetch of the start host and its www.
// twin only, W8), or, when
// there is none, from the header, nav and footer links of the page the run is on (F-02, labelled as found
// that way). Each URL is typed by its path words and shape; one or two samples per type (two when the type
// has two URL patterns, that is two templates), at most 16 in all. Writes R/pages.md and R/pages.json.
// 1.4.3: each pick, and up to 12 more pages the site links to, is then read once (GET, the same bounds, robots.txt
// applied first) and reduced to counts (pageFacts): a page with nothing on it is replaced, and a page with an FAQ
// or a sign-up form is taken when no other pick has one.
// Every URL and link text is page data: one line, capped, JSON-quoted in pages.md and under DATA_NOTE on
// the console; nothing here opens a page in the browser.
import { goCheck } from './urlguard.mjs'
import { scrub } from './scrub.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate } from './chrome.mjs'
import { DATA_NOTE, clean, quote } from './digest-format.mjs'
import { crawlSitemaps, fetchBounded } from './docs.mjs'
import { probe } from './page.mjs'
import { runBar } from './robots.mjs'
import { challengedRefusal, readSession, withTab } from './session.mjs'
import { pattern } from './walk.mjs'

/** The page types, in the order samples are taken when the cap bites. */
export const PAGE_TYPES = ['home', 'pricing', 'feature', 'product-listing', 'product-detail', 'blog-index', 'article', 'work', 'case-study', 'about', 'docs', 'changelog', 'careers', 'legal', '404', 'other']
export const CAP = 16

const LOCALE = /^[a-z]{2}(?:[-_][a-z]{2,4})?$/
const LOCALES = new Set('en de fr es it pt ja ko zh nl sv da fi no nb pl ru tr cs uk he ar id th vi hu ro el'.split(' '))
const isLocale = (/** @type {string} */ s) => LOCALE.test(s) && LOCALES.has(s.slice(0, 2))
const W = (/** @type {string} */ words) => new RegExp(`^(?:${words})$`)
const PRICING = W('pricing|plans|plan-pricing|prices|price|pricing-plans|buy')
const CHANGELOG = W('changelog|change-log|release-notes|releases|whats-new|what-s-new|product-updates')
const CAREERS = W('careers|career|jobs|join|join-us|hiring|work-with-us|open-roles|positions')
const LEGAL = W('legal|privacy|privacy-policy|terms|terms-of-service|terms-of-use|terms-and-conditions|tos|cookies|cookie-policy|dpa|gdpr|imprint|impressum|security|accessibility|policies|policy|subprocessors|trust|compliance')
const ABOUT = W('about|about-us|company|team|our-team|people|story|our-story|mission|who-we-are|manifesto|values|contact|contact-us')
const DOCS = W('docs|documentation|developers|developer|api|api-reference|reference|guides|guide|help|support|kb|knowledge-base|learn|academy|tutorials|faq')
const PRODUCT = W('products|product|p|item|items|dp')
const LISTING = W('collections|collection|shop|store|category|categories|catalog|catalogue|c|department|departments|browse|men|mens|women|womens|kids|sale')
const BLOG = W('blog|news|journal|stories|articles|article|posts|post|insights|magazine|press|newsroom|resources|editorial|updates|features-blog|podcasts|podcast|topics|videos|events')
const WORK = W('work|works|our-work|showcase|projects|project|portfolio|case-studies|case-study|cases|selected-work')
// not pages: feeds, files and endpoints a nav or a sitemap can still name
// behind a sign-in, or a visitor's own: at the top or under /users, /auth… (/features/login and /payments/checkout tell of a product)
const SIGNIN = /^(?:\/(?:[a-z]{2}(?:-[a-z]{2})?|users?|auth|accounts?|customers?|members?|identity|sessions?|app))*\/(?:wp-)?(?:sign[-_]?(?:in|up)|log[-_]?in|register|account|my-account|cart|basket|checkout)(?:[/.;]|$)/i
// an address that does something when opened
const ACTS = /\/(?:sign[-_]?(?:out|off)|log[-_]?(?:out|off)|unsubscribe)(?:[/.;?]|$)|[?&](?:add[-_]to[-_]cart|(?:action|do)=(?:log|sign)[-_]?(?:in|out|off)|log[-_]?out)\b/i
const FILE = /\/(?:feed|rss|atom)\/?$|\.(?:xml|rss|atom|json|txt|pdf|zip|png|jpe?g|gif|webp|avif|svg|mp4|webm|mp3|ics)$/i
const INDEXISH = W('page|category|categories|tag|tags|topic|topics|author|authors|archive|archives|section|sections')
const FEATURE = W('services|service|features|feature|product|platform|solutions|solution|use-cases|use-case|integrations|integration|customers|customer-stories|enterprise|startups|teams|compare|vs|why|how-it-works|tour|overview|ai|mobile|download|apps')

/** an address that is no page to sample: a feed or a file, a sign-in, a cart @param {string} u */
export const skipped = (u) => {
  let p, q
  try { ({ pathname: p, search: q } = new URL(u)) } catch { return true }
  try { p = decodeURIComponent(p); q = decodeURIComponent(q) } catch {}
  return FILE.test(p) || SIGNIN.test(p) || ACTS.test(p + q)
}

/** an address as it is kept: whole or not at all, since one cut short is another address (or none) @param {unknown} u @returns {string | null} */
export const whole = (u) => {
  try { const h = new URL(String(u)).href; return h.length <= 300 && clean(h, 300) === h ? h : null } catch { return null }
}

/**
 * The page type of a URL, from its path words and shape. Pure.
 * @param {string} url absolute
 * @returns {string} one of PAGE_TYPES
 */
export function pageType(url) {
  let path
  try {
    path = new URL(url).pathname
  } catch {
    return 'other'
  }
  const seg = path.toLowerCase().replace(/\.(html?|php|aspx?)$/, '').split('/').filter(Boolean)
  if (seg.length && isLocale(seg[0])) seg.shift()
  if (seg.length > 1 && /^pages?$/.test(seg[0]) && !/^\d+$/.test(seg[1])) seg.shift() // a shop's own pages: /pages/our-story
  if (!seg.length || (seg.length === 1 && /^(index|home)$/.test(seg[0]))) return 'home'
  const [first] = seg
  if (seg.some((s) => /^(404|not-found|page-not-found)$/.test(s))) return '404'
  if (PRICING.test(first)) return 'pricing'
  if (CHANGELOG.test(first)) return 'changelog'
  if (CAREERS.test(first)) return 'careers'
  if (LEGAL.test(first) || (seg.length === 2 && /^(legal|policies)$/.test(first))) return 'legal'
  if (ABOUT.test(first)) return 'about'
  if (DOCS.test(first)) return 'docs'
  // a product: /products/<handle>, /collections/<c>/products/<handle>, /p/<id>
  const pi = seg.findIndex((s, i) => PRODUCT.test(s) && (s.length > 2 || i === 0))
  if (pi >= 0 && pi < seg.length - 1 && first !== 'product') return 'product-detail'
  if (LISTING.test(first) || (first === 'products' && seg.length === 1)) return 'product-listing'
  if (WORK.test(first)) return seg.length === 1 || INDEXISH.test(seg[1]) ? 'work' : 'case-study'
  if (/-(?:categor(?:y|ies)|topics?|tags?|archives?)$/.test(first)) return /^(?:product|shop)-/.test(first) ? 'product-listing' : 'blog-index'
  if (BLOG.test(first)) return seg.length === 1 || INDEXISH.test(seg[1]) ? 'blog-index' : 'article'
  // an article by shape: a date in the path (/2024/05/…), or an id and a slug, or a long slug under a section
  const dated = seg.some((s, i) => /^(19|20)\d\d$/.test(s) && /^\d{1,2}$/.test(seg[i + 1] ?? ''))
  const idSlug = seg.some((s, i) => /^\d{5,}$/.test(s) && i < seg.length - 1)
  const longSlug = seg.length >= 2 && /^[a-z0-9]+(?:-[a-z0-9]+){4,}$/.test(seg[seg.length - 1])
  if (dated || idSlug || longSlug) return 'article'
  if (FEATURE.test(first) || /^why-/.test(first)) return 'feature'
  return 'other'
}

/** pageType, with what the site's other pages say: a shop beside /product/<name> sells it; elsewhere it tells of a feature @param {string} origin @param {{ url: string }[]} found */
const typer = (origin, found) => {
  const shop = found.some((f) => /^\/(?:shop|product-category)(?:\/|$)/i.test(new URL(f.url, origin).pathname))
  return (/** @type {string} */ u) => { const t = pageType(u); return shop && t === 'feature' && /^\/product\/[^/]+\/?$/i.test(new URL(u).pathname) ? 'product-detail' : t }
}

/**
 * Picks the samples: per type, its URL patterns by size; the first URL of the largest, and of the second
 * when there is one. Home is the site's root whatever the list holds. Round one takes one sample per type in
 * PAGE_TYPES order, round two the second ones; then (1.4.2) up to 6 pages the site's own menu names that no
 * sample stands for, whatever their type; until the cap. Within a pattern a page in the menu goes first. Pure.
 * @param {string} origin @param {{ url: string, text?: string, menu?: boolean }[]} found same-host URLs
 * @param {number} [cap]
 * @returns {{ samples: { type: string, url: string, pattern: string, text?: string, made?: boolean }[], types: Record<string, { count: number, patterns: number }> }}
 */
export function pickSamples(origin, found, cap = CAP) {
  found = once(found.filter((f) => whole(f.url)))
  /** @type {Map<string, Map<string, { url: string, text?: string }[]>>} */
  const byType = new Map()
  const typed = typer(origin, found)
  for (const f of found) {
    const t = typed(f.url)
    let k
    try {
      k = pattern(new URL(f.url).pathname)
    } catch {
      continue
    }
    const groups = byType.get(t) ?? new Map()
    groups.set(k, [...(groups.get(k) ?? []), f])
    byType.set(t, groups)
  }
  /** @type {Record<string, { count: number, patterns: number }>} */
  const types = {}
  for (const [t, groups] of byType) types[t] = { count: [...groups.values()].reduce((n, g) => n + g.length, 0), patterns: groups.size }
  /** @type {{ type: string, url: string, pattern: string, text?: string, made?: boolean }[][]} */
  const rounds = [[], []]
  for (const t of PAGE_TYPES) {
    if (t === 'home') {
      const home = found.find((f) => pageType(f.url) === 'home')
      rounds[0].push({ type: 'home', url: origin + '/', pattern: '/', ...(home?.text ? { text: home.text } : {}) })
      continue
    }
    const groups = [...(byType.get(t) ?? new Map())].sort((a, b) => b[1].length - a[1].length || a[0].length - b[0].length)
    groups.slice(0, 2).forEach(([k, list], i) => {
      // A-09: a leftover test, demo or not-found page is taken only when the pattern has nothing else
      const odd = (/** @type {{ url: string }} */ x) => Number(/[/-](?:404|not-found|demo|test|copy-of|sample|placeholder|nav-tiles?|style-?guide)(?:[-/?]|$)/i.test(x.url))
      const first = [...list].sort((a, b) => odd(a) - odd(b) || Number(!!(/** @type {any} */ (b).menu)) - Number(!!(/** @type {any} */ (a).menu)) || a.url.length - b.url.length)[0]
      rounds[i].push({ type: t, url: first.url, pattern: k, ...(first.text ? { text: first.text } : {}) })
    })
  }
  const taken = new Set([...rounds[0], ...rounds[1]].map((x) => x.pattern))
  /** @type {typeof rounds[0]} */
  const more = []
  /** pages of one parent (/topics/a, /topics/b) share a layout: one stands for them @type {Set<string>} */
  const parents = new Set([...rounds[0], ...rounds[1]].map((x) => new URL(x.url).pathname.split('/').filter(Boolean)).filter((s) => s.length > 1).map((s) => s.slice(0, -1).join('/')))
  for (const f of found) {
    if (!f.menu || more.length >= 6) continue
    // a shop keeps its unlike pages (offers, help, a story) side by side under /pages: neither pattern nor parent joins them
    const path = new URL(f.url).pathname, own = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/pages?\/[^/]*\D[^/]*\/?$/i.test(path)
    const k = own ? path : pattern(path), t = typed(f.url), up = own ? '' : path.split('/').filter(Boolean).slice(0, -1).join('/')
    if (own && [...rounds[0], ...rounds[1]].some((x) => flat(x.url) === flat(f.url))) continue
    if (t === 'home' || t === 'legal' || taken.has(k) || (up && parents.has(up))) continue
    taken.add(k)
    if (up) parents.add(up)
    more.push({ type: t, url: f.url, pattern: k, ...(f.text ? { text: f.text } : {}) })
  }
  return { samples: [...rounds[0], ...more, ...rounds[1]].slice(0, cap), types }
}

/** one address, however it is written: no scheme, www., query, fragment or last slash @param {string} u */
const flat = (u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '')

/** each page once, as first listed (one in the menu before one that is not): /x and /x/ are one page, ?p=1 and ?p=2 are two @template {{ url: string, menu?: boolean }} T @param {T[]} list @returns {T[]} */
const once = (list) => {
  /** @type {Map<string, T>} */
  const by = new Map()
  for (const f of list) { const k = f.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/#.*$/, '').replace(/\/(?=$|\?)/, ''), was = by.get(k); if (!was || (f.menu && !was.menu)) by.set(k, f) }
  return [...by.values()]
}

/** @typedef {{ words: number, pictures: number, faq: boolean, signup: boolean, gone?: boolean }} Facts */
/**
 * 1.4.3: what a page holds, as counts: words, pictures, an FAQ, a sign-up form, in its <main> when it has one, else outside its
 * header, nav and footer. One pass over the tags, so no page can make it slow. Nothing of the text is returned. Pure.
 * @param {string} html @returns {Facts}
 */
export function pageFacts(html) {
  const make = () => ({ words: 0, pictures: 0, details: 0, asked: 0, named: false, email: false })
  const main = make(), rest = make()
  let hasMain = false, inMain = 0, around = 0, asking = ''
  const src = String(html)
  /** the end of the tag at i: the first > outside its quoted values, 4000 characters on at most */
  const close = (/** @type {number} */ i) => {
    let q = ''
    for (let j = i; j < src.length && j < i + 4000; j++) {
      const c = src[j]
      if (q) { if (c === q) q = '' } else if ((c === '"' || c === "'") && src[j - 1] === '=') q = c; else if (c === '>') return j
    }
    const plain = src.indexOf('>', i)
    return plain < 0 ? src.length : plain
  }
  for (let i = src.indexOf('<'); i >= 0 && i < src.length;) {
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i + 4); if (e < 0) break; i = src.indexOf('<', e + 3); continue }
    const tag = (/^\/?[a-z][a-z0-9-]*/i.exec(src.slice(i + 1, i + 41)) ?? [''])[0].toLowerCase()
    if (!tag) { i = src.indexOf('<', i + 1); continue }
    const end = close(i + 1), next = src.indexOf('<', end)
    // nothing inside one of these is content: on to its own closing tag
    if (/^(?:script|style|template|noscript|svg|title)$/.test(tag) && src[end - 1] !== '/') {
      const re = new RegExp('</' + tag + '\\b', 'gi')
      re.lastIndex = end
      const m = re.exec(src)
      if (!m) break
      i = src.indexOf('<', m.index + 2)
      continue
    }
    if (tag === 'main') { hasMain = true; inMain++ }
    else if (tag === '/main') inMain = Math.max(0, inMain - 1)
    else if (/^(?:header|nav|footer)$/.test(tag)) around++
    else if (/^\/(?:header|nav|footer)$/.test(tag)) around = Math.max(0, around - 1)
    const at = inMain ? main : around ? null : rest
    if (at) {
      if (/^(?:img|picture|video|canvas)$/.test(tag)) at.pictures++
      if (tag === 'details') at.details++
      const attrs = src.slice(i, Math.min(end, i + 2000))
      if (tag === 'input' && /\s(?:type|name|autocomplete)\s*=\s*["']?e-?mail/i.test(attrs)) at.email = true
      if (/\s(?:id|class)\s*=\s*["'][^"']*\bfaqs?\b/i.test(attrs)) at.named = true
      if (/^(?:h[1-6]|summary|button)$/.test(tag)) asking = tag
      const text = src.slice(end + 1, Math.min(next < 0 ? src.length : next, end + 20001))
      if (asking && /\?\s*$/.test(text.slice(-200)) && text.trim()) { at.asked++; asking = '' }
      if (tag === '/' + asking) asking = ''
      if (/frequently asked/i.test(text)) at.named = true
      at.words += (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length
    }
    i = next
  }
  const f = hasMain ? main : rest
  return { words: f.words, pictures: f.pictures, faq: f.asked >= 3 || (f.named && (f.asked > 0 || f.details > 0 || f.words >= 60)) || f.details >= 4, signup: f.email }
}
/** nothing to measure: a page that is gone, or a few words and no pictures @param {Facts | null | undefined} f */
const bareOf = (f) => !!f && (!!f.gone || (f.words < 25 && f.pictures < 2))

/**
 * 1.4.3: the picks held to what the pages hold. A bare one gives its place to the next page of its type that is not,
 * or goes; a page with an FAQ, and one with a sign-up form, joins when no pick has one, before the pages that say least about a look.
 * Nothing is judged bare when the home page, or most picks, read bare too: such a site draws its pages by script.
 * @template {{ type: string, url: string, pattern: string, text?: string }} T
 * @param {T[]} samples @param {T[]} spares pages read, not picked @param {Map<string, Facts | null>} facts by URL @param {number} [cap]
 * @returns {{ samples: T[], left: { url: string, type: string }[] }}
 */
export function holdSamples(samples, spares, facts, cap = CAP) {
  const of = (/** @type {{ url: string }} */ x) => facts.get(x.url)
  const picks = samples.filter((x) => x.type !== 'home'), home = samples.find((x) => x.type === 'home')
  const known = picks.filter(of)
  const judge = !!home && !!of(home) && !bareOf(of(home)) && known.filter((x) => bareOf(of(x))).length * 2 <= known.length
  const used = new Set(samples.map((x) => flat(x.url)))
  /** @type {{ url: string, type: string }[]} */
  const left = []
  /** @type {T[]} */
  let out = []
  for (const x of samples) {
    if (!judge || x.type === 'home' || !bareOf(of(x))) { out.push(x); continue }
    left.push({ url: x.url, type: x.type })
    const next = spares.find((y) => y.type === x.type && !used.has(flat(y.url)) && of(y) && !bareOf(of(y)))
    if (next) { used.add(flat(next.url)); out.push(next) }
  }
  const LEAST = /^(?:docs|changelog|careers|legal|404)$/
  const seat = (/** @type {T} */ add) => {
    used.add(flat(add.url))
    const at = out.findIndex((x) => LEAST.test(x.type))
    out.splice(at < 0 ? out.length : at, 0, add)
  }
  for (const what of /** @type {const} */ (['faq', 'signup'])) {
    if (out.some((x) => of(x)?.[what] && !/^product-/.test(x.type))) continue // a shop's product page asks for an address to say "back in stock"
    const add = spares.find((y) => !used.has(flat(y.url)) && of(y)?.[what] && !bareOf(of(y)))
    if (!add) continue
    seat(add)
    if (out.length > cap) {
      const back = out.map((x, i) => ({ x, i })).filter(({ x }) => x !== add && x.type !== 'home').reverse()
      out.splice((back.find(({ x }) => (LEAST.test(x.type) || x.type === 'other') && !of(x)?.faq && !of(x)?.signup) ?? back[0]).i, 1)
    }
  }
  // the places the bare pages left go to pages the site itself links to: offers and landing pages first (spareOf's order)
  for (const y of spares) if (left.length && out.length < Math.min(cap, samples.length) && !used.has(flat(y.url)) && of(y) && !bareOf(of(y)) && !LEAST.test(y.type)) seat(y)
  return { samples: out, left }
}

/**
 * 1.4.4 (A-09): the picks in the order to visit them. A run rarely takes all 16: an offers page listed seventh was never opened, and
 * its look was guessed. After home, each next page is the one that adds most: a type not seen yet, an FAQ, a sign-up form, pictures;
 * a second page of a type, and pages that say little about a look, come last. Pure.
 * @template {{ type: string, url: string }} T @param {T[]} samples @param {Map<string, Facts | null>} facts @returns {T[]}
 */
export function visitOrder(samples, facts) {
  const left = [...samples], out = /** @type {T[]} */ ([])
  const seen = { types: new Set(), faq: false, signup: false }
  const gain = (/** @type {T} */ x) => {
    const f = facts.get(x.url), small = /^(?:docs|changelog|careers|legal|404)$/.test(x.type)
    return (seen.types.has(x.type) ? 0 : x.type === 'legal' || x.type === '404' ? 0.5 : small ? 1.5 : x.type === 'other' ? 2 : 3) + (f?.faq && !seen.faq ? 2.5 : 0) + (f?.signup && !seen.signup && !/^product-/.test(x.type) ? 2 : 0) + (f && f.pictures >= 5 ? 0.4 : 0)
  }
  const home = left.findIndex((x) => x.type === 'home')
  while (left.length) {
    // ties keep the order they were picked in
    const at = !out.length && home >= 0 ? home : left.reduce((best, x, i) => (gain(x) > gain(left[best]) + 1e-9 ? i : best), 0)
    const [x] = left.splice(at, 1), f = facts.get(x.url)
    out.push(x)
    seen.types.add(x.type)
    seen.faq ||= !!f?.faq
    seen.signup ||= !!f?.signup && !/^product-/.test(x.type)
  }
  return out
}

/** the next pages worth reading: those the site itself links to, the ones that speak of an offer or questions first; then others of the picks' types */
const spareOf = (/** @type {string} */ origin, /** @type {any[]} */ found, /** @type {any[]} */ samples) => {
  const used = new Set(samples.map((x) => flat(x.url)))
  const typed = typer(origin, found)
  const row = (/** @type {any} */ f) => ({ type: typed(f.url), url: f.url, pattern: pattern(new URL(f.url, origin).pathname), ...(f.text ? { text: f.text } : {}) })
  const SAYS = /faq|question|offer|subscri|newsletter|sign-?up|join|member|community|contact|reward/i
  const linked = found.filter((f) => (f.menu || f.linked) && !used.has(flat(f.url))).map(row).filter((x) => !/^(?:home|legal|404|product-detail|product-listing|article)$/.test(x.type))
  return linked.sort((a, b) => Number(SAYS.test(b.url)) - Number(SAYS.test(a.url))).slice(0, 12)
}

/** A Markdown table cell from a page string: one line, capped, quoted, pipes escaped. @param {unknown} s @param {number} n */
const cell = (s, n) => quote(s, n).replace(/\|/g, '\\|')

/**
 * E pages <run>: the page-type sample of a website run (R-01, F-02). Reads the sitemap through the bounded
 * same-site fetch; with none, the run's current page's header, nav and footer links.
 * @param {string} run
 */
export async function pages(run) {
  const s = readSession(run)
  if (!s.site) console.log('Note: this is a product run; pages is meant for a website run (open <url> <run> --site).')
  const stopped = challengedRefusal(run, s.startUrl, 'pages')
  if (stopped) throw new Error(stopped)
  const start = new URL(s.startUrl)
  const origin = start.origin
  const host = start.hostname.replace(/^www\./, '').toLowerCase()
  // check round 1, W8: a sample shares the start URL's scheme and port, and its host (or the www. twin)
  const sameHost = (/** @type {string} */ u) => {
    try {
      const x = new URL(u)
      return x.protocol === start.protocol && x.port === start.port && x.hostname.replace(/^www\./, '').toLowerCase() === host
    } catch {
      return false
    }
  }
  // W8: only the start host and its www. twin are fetched (no other subdomain); only the typed one may be private
  const h0 = start.hostname.toLowerCase()
  /** @type {import('./docs.mjs').Allow} */
  const allow = { domains: [], hosts: [h0, h0.startsWith('www.') ? h0.slice(4) : 'www.' + h0], typed: [h0], secure: start.protocol === 'https:' }
  const net = fetchBounded(allow)
  const crawl = await crawlSitemaps(net, origin, { locale: 'en', max: 3000 })
  let source = `the sitemap (${crawl.urls.length} pages in ${crawl.files} file(s))`
  let how = 'sitemap'
  /** @type {{ url: string, text?: string }[]} */
  let found = crawl.urls.map(whole).filter((u) => u !== null && sameHost(u)).map((url) => ({ url: String(url) }))
  const leftOut = crawl.urls.length - found.length
  // A-09: pages the site's robots.txt bars are never sampled
  const bar = await runBar(run, s.startUrl)
  const open = (/** @type {{ url: string }[]} */ list) => list.filter((f) => !bar(f.url))
  found = found.filter((f) => !skipped(f.url))
  // 1.4.2 (A-09): the page's own menu names the pages that matter; a sitemap alone buried them among hundreds
  const links = await withTab(run, async (c) => ({ url: await evaluate(c.send, 'location.href'), list: await evaluate(c.send, probe('siteLinks')) })).catch((/** @type {unknown} */ e) => { if (!found.length) throw e; return { url: '', list: [] } })
  const linked = [scrub(links.list, { str: 400, depth: 3, items: 400 })].flat().map((/** @type {any} */ l) => ({ ...l, href: whole(l?.href) })).filter((/** @type {any} */ l) => l.href && sameHost(l.href) && !skipped(l.href)).map((/** @type {any} */ l) => ({ url: l.href, text: clean(l.text, 60), ...(l.where === 'nav' ? { menu: true } : { linked: true }) }))
  const before = found.length
  found = open(found)
  const barred = before - found.length
  let from = ''
  if (!before) {
    // F-02: no sitemap (or none on this host): the site's own nav and footer, labelled as found that way
    from = clean(links.url, 300)
    found = once(open(linked))
    how = 'nav-footer'
    source = `the nav and footer links of ${from} (${found.length} links; no sitemap was found, F-02)`
  } else {
    const menu = new Map(open(linked).map((/** @type {any} */ l) => [flat(l.url), l]))
    found = found.map((f) => { const m = menu.get(flat(f.url)); menu.delete(flat(f.url)); return m ? { ...f, text: m.text, ...(m.menu ? { menu: true } : { linked: true }) } : f })
    found.push(...menu.values())
  }
  const picked = pickSamples(origin, found), { types } = picked, typed = typer(origin, found)
  // what is read is held, at every redirect too, to robots.txt and to what go is held to (an address that may write is not asked for)
  allow.barred = (/** @type {string} */ u) => !!bar(u) || !!goCheck(u, [], { site: true }).refuse
  const spares = spareOf(origin, found, picked.samples)
  /** @type {Map<string, Facts | null>} */
  const facts = new Map()
  let refused = 0
  const readAll = async (/** @type {{ url: string }[]} */ list) => {
    if (!s.site || refused) return // a product's pages are not read; a site that turned a read away is not asked again
    const todo = [...new Set(list.map((x) => x.url))].filter((u) => !facts.has(u)).slice(0, Math.max(0, 32 - facts.size))
    const one = async (/** @type {string} */ u) => {
      const r = await net.get(u, 'body').catch(() => null)
      if (r && [403, 429, 503].includes(r.status)) refused = r.status
      // sent on to the front page: what was here is gone. Any other answer that is no page says nothing
      const gone = !!r && (r.status === 404 || r.status === 410 || (r.status === 200 && new URL(r.url).pathname === '/' && new URL(u).pathname !== '/'))
      facts.set(u, gone ? { words: 0, pictures: 0, faq: false, signup: false, gone } : r?.status === 200 && /<(?:!doctype|html|body|main|div)\b/i.test(r.text.slice(0, 5000)) ? pageFacts(r.text) : null)
    }
    for (let i = 0; i < todo.length && !refused; i += 4) await Promise.all(todo.slice(i, i + 4).map(one))
  }
  await readAll([...picked.samples, ...spares])
  // for each bare pick, the next few of its type
  const bare = picked.samples.filter((x) => x.type !== 'home' && bareOf(facts.get(x.url)))
  const taken = new Set([...picked.samples, ...spares].map((x) => flat(x.url)))
  const next = bare.flatMap((x) => found.filter((f) => !taken.has(flat(f.url)) && typed(f.url) === x.type).slice(0, 2)).map((f) => ({ type: typed(f.url), url: f.url, pattern: pattern(new URL(f.url).pathname), ...(/** @type {any} */ (f).text ? { text: /** @type {any} */ (f).text } : {}) }))
  await readAll(next)
  if (refused) facts.clear() // half the picture is none: the picks stand as they are
  const { samples: held, left } = holdSamples(picked.samples, [...next, ...spares], facts), samples = visitOrder(held, facts)
  const has = (/** @type {string} */ u) => { const f = facts.get(u); return [f?.faq && 'an FAQ', f?.signup && 'a sign-up form'].filter(Boolean).join(' and ') }
  if (refused) console.log(`Note: the site answered HTTP ${refused} to a page read, so no more were read and the picks were not checked for empty pages.`)
  const typeNames = Object.keys(types).filter((t) => t !== 'other')
  const out = { origin, source: how, from: from || undefined, considered: found.length, otherHosts: leftOut || undefined, cap: CAP, types, samples, ...(left.length ? { bare: left } : {}) }
  writeFileSync(join(run, 'pages.json'), JSON.stringify(out, null, 2))
  const md = [
    `# Pages to visit: ${clean(origin, 200)}`,
    '',
    `Found from ${source}. ${typeNames.length} page type(s) besides home and other; ${samples.length} sample(s), at most ${CAP}: one per type, two when a type has two URL patterns.`,
    ...(left.length ? ['', `Left out, with next to nothing on them: ${left.map((x) => `${x.type} ${quote(x.url, 300)}`).join(', ')}. No piece and no coverage.md line is owed for these pages.`] : []),
    '',
    DATA_NOTE,
    '',
    '| # | type | sample | pattern | found |' ,
    '| --- | --- | --- | --- | --- |',
    ...samples.map((x, i) => `| ${i + 1} | ${x.type} | ${cell(x.url, 300)}${x.text ? ' ' + cell(x.text, 60) : ''}${has(x.url) ? ` (has ${has(x.url)})` : ''} | ${cell(x.pattern, 120)} | ${types[x.type]?.count ?? (x.type === 'home' ? 1 : 0)} |`),
    '',
    'In the order to visit them: each next page adds the most that the ones before it did not show. If you take fewer, take them from the top, skipping none.',
    'Visit each with go, snap it, and list a page behind a sign-in as skipped (F-06).',
    '',
  ].join('\n')
  writeFileSync(join(run, 'pages.md'), md)
  console.log(`Pages from ${source}${leftOut ? `; ${leftOut} on other hosts left out` : ''}${barred ? `; ${barred} barred by robots.txt left out` : ''}.`)
  console.log(`${typeNames.length} page type(s) found besides home: ${typeNames.join(', ') || 'none'}.`)
  console.log(DATA_NOTE)
  if (left.length) console.log(`Left out, with next to nothing on them: ${left.map((x) => `${x.type} ${clean(x.url, 300)}`).join(', ')}`)
  console.log('In the order to visit them; if you take fewer, take them from the top.')
  for (const x of samples) console.log(`${x.type.padEnd(16)} ${clean(x.url, 300)}${x.text ? '  ' + quote(x.text, 60) : ''}${has(x.url) ? `  (has ${has(x.url)})` : ''}`)
  console.log(`\n${join(run, 'pages.md')}\n${join(run, 'pages.json')}`)
}
