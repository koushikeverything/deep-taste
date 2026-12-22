// @ts-check
// Loop 4 R-01, `E pages <run>`: which pages a website run visits. The page types come from the site's
// sitemap (robots.txt, then /sitemap.xml, through lib/docs.mjs's bounded fetch of the start host and its www.
// twin only, W8), or, when
// there is none, from the header, nav and footer links of the page the run is on (F-02, labelled as found
// that way). Each URL is typed by its path words and shape; one or two samples per type (two when the type
// has two URL patterns, that is two templates), at most 16 in all. Writes R/pages.md and R/pages.json.
// Every URL and link text is page data: one line, capped, JSON-quoted in pages.md and under DATA_NOTE on
// the console; nothing here opens a page in the browser.
import { scrub } from './scrub.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate } from './chrome.mjs'
import { DATA_NOTE, clean, quote } from './digest-format.mjs'
import { crawlSitemaps, fetchBounded } from './docs.mjs'
import { probe } from './page.mjs'
import { runBar } from './robots.mjs'
import { readSession, withTab } from './session.mjs'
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
  found = found.filter((f) => whole(f.url))
  /** @type {Map<string, Map<string, { url: string, text?: string }[]>>} */
  const byType = new Map()
  // a shop beside /product/<name> sells it; elsewhere /product/<name> tells of a feature
  const shop = found.some((f) => /^\/(?:shop|product-category)(?:\/|$)/i.test(new URL(f.url, origin).pathname))
  const typed = (/** @type {string} */ u) => { const t = pageType(u); return shop && t === 'feature' && /^\/product\/[^/]+\/?$/i.test(new URL(u).pathname) ? 'product-detail' : t }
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
    const path = new URL(f.url).pathname, k = pattern(path), t = typed(f.url), up = path.split('/').filter(Boolean).slice(0, -1).join('/')
    if (t === 'home' || t === 'legal' || taken.has(k) || (up && parents.has(up))) continue
    taken.add(k)
    if (up) parents.add(up)
    more.push({ type: t, url: f.url, pattern: k, ...(f.text ? { text: f.text } : {}) })
  }
  return { samples: [...rounds[0], ...more, ...rounds[1]].slice(0, cap), types }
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
  const net = fetchBounded({ domains: [], hosts: [h0, h0.startsWith('www.') ? h0.slice(4) : 'www.' + h0], typed: [h0], secure: start.protocol === 'https:' })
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
  const linked = [scrub(links.list, { str: 400, depth: 3, items: 400 })].flat().map((/** @type {any} */ l) => ({ ...l, href: whole(l?.href) })).filter((/** @type {any} */ l) => l.href && sameHost(l.href) && !skipped(l.href)).map((/** @type {any} */ l) => ({ url: l.href, text: clean(l.text, 60), ...(l.where === 'nav' ? { menu: true } : {}) }))
  const before = found.length
  found = open(found)
  const barred = before - found.length
  let from = ''
  if (!before) {
    // F-02: no sitemap (or none on this host): the site's own nav and footer, labelled as found that way
    from = clean(links.url, 300)
    found = open(linked)
    how = 'nav-footer'
    source = `the nav and footer links of ${from} (${found.length} links; no sitemap was found, F-02)`
  } else {
    const flat = (/** @type {string} */ u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '')
    const menu = new Map(open(linked).filter((/** @type {any} */ l) => l.menu).map((/** @type {any} */ l) => [flat(l.url), l]))
    found = found.map((f) => { const m = menu.get(flat(f.url)); menu.delete(flat(f.url)); return m ? { ...f, text: m.text, menu: true } : f })
    found.push(...menu.values())
  }
  const { samples, types } = pickSamples(origin, found)
  const typeNames = Object.keys(types).filter((t) => t !== 'other')
  const out = { origin, source: how, from: from || undefined, considered: found.length, otherHosts: leftOut || undefined, cap: CAP, types, samples }
  writeFileSync(join(run, 'pages.json'), JSON.stringify(out, null, 2))
  const md = [
    `# Pages to visit: ${clean(origin, 200)}`,
    '',
    `Found from ${source}. ${typeNames.length} page type(s) besides home and other; ${samples.length} sample(s), at most ${CAP}: one per type, two when a type has two URL patterns.`,
    '',
    DATA_NOTE,
    '',
    '| # | type | sample | pattern | found |' ,
    '| --- | --- | --- | --- | --- |',
    ...samples.map((x, i) => `| ${i + 1} | ${x.type} | ${cell(x.url, 300)}${x.text ? ' ' + cell(x.text, 60) : ''} | ${cell(x.pattern, 120)} | ${types[x.type]?.count ?? (x.type === 'home' ? 1 : 0)} |`),
    '',
    'Visit each with go, snap it, and list a page behind a sign-in as skipped (F-06).',
    '',
  ].join('\n')
  writeFileSync(join(run, 'pages.md'), md)
  console.log(`Pages from ${source}${leftOut ? `; ${leftOut} on other hosts left out` : ''}${barred ? `; ${barred} barred by robots.txt left out` : ''}.`)
  console.log(`${typeNames.length} page type(s) found besides home: ${typeNames.join(', ') || 'none'}.`)
  console.log(DATA_NOTE)
  for (const x of samples) console.log(`${x.type.padEnd(16)} ${clean(x.url, 300)}${x.text ? '  ' + quote(x.text, 60) : ''}`)
  console.log(`\n${join(run, 'pages.md')}\n${join(run, 'pages.json')}`)
}
