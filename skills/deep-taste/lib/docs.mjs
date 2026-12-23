// @ts-check
// What a product publishes about itself, read before the walk (R-03): its help articles, from
// /llms.txt, the Zendesk Help Center API or its sitemaps, grouped into sections that seed R/map.md;
// a search over them during the walk; and `E sitemap`, a public site's pages grouped by template.
//
// S11, enforced here and not only in SKILL.md:
// - GET only, through fetchBounded: never a form, never a write.
// - Hosts: the product's registrable domain (allowedHost, registrable) plus the host the user
//   passed. Every request is checked, redirects included (followed by hand, each hop checked).
//   Links to other domains are left out of docs.json and never fetched.
// - No downgrade (S6): when the user's URL is https nothing is fetched over http, and a redirect from
//   https to http is never followed.
// - At most 60 sitemap, API or index pages and 40 article bodies per run, 2 MB per response, 15 s
//   per request.
// - Everything read is data. Titles, sections and UI paths are made one line (clean), capped
//   (title 140, path 160), and JSON-quoted in map.md and on the console under DATA_NOTE.
// DEEP_TASTE_TRACE=1 prints every request (and every refused one) to stderr.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { lookup } from 'node:dns/promises'
import { gunzipSync } from 'node:zlib'
import { DATA_NOTE, clean, quote } from './digest-format.mjs'
import { allowedHost, privateHost, registrable } from './hosts.mjs'
import { pattern } from './walk.mjs'

export const LIMITS = { pages: 60, bodies: 40, bytes: 2 * 1024 * 1024, ms: 15_000, title: 140, path: 160 }
const UA = 'Mozilla/5.0 (compatible; deep-taste)'

export { SHARED_SUFFIXES, allowedHost, privateHost, registrable } from './hosts.mjs'
/** @param {string} u @returns {string} */
const hostOf = (u) => {
  try {
    return new URL(u).hostname.toLowerCase()
  } catch {
    return ''
  }
}
/** @typedef {import('./hosts.mjs').Allow & { barred?: (url: string) => boolean }} Allow barred: addresses the caller leaves out, asked at every hop */

/**
 * @typedef {{ status: number, url: string, type: string, text: string, cut?: boolean }} Got
 * @typedef {{ get: (url: string, kind?: 'page' | 'body') => Promise<Got | null>, count: { pages: number, bodies: number }, refused: Set<string> }} Net
 */

/** @param {Response} r @returns {Promise<{ buf: Buffer, cut: boolean }>} */
async function readCapped(r) {
  if (!r.body) return { buf: Buffer.alloc(0), cut: false }
  const reader = r.body.getReader()
  const chunks = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.length
    if (n > LIMITS.bytes) {
      chunks.push(Buffer.from(value.subarray(0, value.length - (n - LIMITS.bytes))))
      await reader.cancel().catch(() => {})
      return { buf: Buffer.concat(chunks), cut: true }
    }
    chunks.push(Buffer.from(value))
  }
  return { buf: Buffer.concat(chunks), cut: false }
}

/**
 * The only way this file touches the network (S11): GET, allowed hosts only (every redirect hop
 * checked), a page or body budget per run, 2 MB and 15 s per response. A refused or over-budget
 * request returns null without any request made; a network error returns status 0.
 * @param {Allow} allow
 * @param {{ trace?: boolean }} [o]
 * @returns {Net}
 */
export function fetchBounded(allow, { trace = !!process.env.DEEP_TASTE_TRACE } = {}) {
  const count = { pages: 0, bodies: 0 }
  /** @type {Set<string>} */
  const refused = new Set()
  /** @param {string} s */
  const log = (s) => {
    if (trace) process.stderr.write(s + '\n')
  }
  const typed = allow.typed ?? allow.hosts
  /** @type {Map<string, boolean>} check round 1, W8: host → does it resolve to a private address? */
  const resolved = new Map()
  /** @param {string} hn */
  const resolvesPrivate = async (hn) => {
    if (!resolved.has(hn)) {
      let priv = false
      try {
        priv = (await lookup(hn, { all: true, verbatim: true })).some((a) => privateHost(a.address))
      } catch {} // not resolvable: the fetch fails by itself (status 0)
      resolved.set(hn, priv)
    }
    return resolved.get(hn)
  }
  /** @param {string} url @param {'page' | 'body'} [kind] */
  async function get(url, kind = 'page') {
    const which = kind === 'page' ? 'pages' : 'bodies'
    const limit = LIMITS[which]
    if (count[which] >= limit) {
      log(`limit ${url} (${limit} ${kind === 'page' ? 'pages' : 'article bodies'} per run)`)
      return null
    }
    let at = url
    let prev = ''
    for (let hop = 0; hop < 5; hop++) {
      // S6: never downgrade: no http when the user's URL was https, and no redirect from https to http
      // (checked first: a downgrade on the product's own domain is not "another domain")
      if (/^http:/i.test(at) && (allow.secure || /^https:/i.test(prev))) {
        log(`refused ${at} (https to http)`)
        return null
      }
      if (!allowedHost(at, allow)) {
        refused.add(at)
        log(`refused ${at} (another domain)`)
        return null
      }
      if (allow.barred?.(at)) {
        log(`refused ${at} (left out by the caller: robots.txt, or an address that may write)`)
        return null
      }
      // P3 (e): a private, loopback or link-local host only when the user typed that host
      const hn = hostOf(at)
      if (privateHost(hn) && !typed.includes(hn)) {
        log(`refused ${at} (a private or local address the user did not type)`)
        return null
      }
      // check round 1, W8: nor a name the user did not type that resolves to one (resolved before any request)
      if (!typed.includes(hn) && (await resolvesPrivate(hn))) {
        log(`refused ${at} (resolves to a private or local address; the user did not type it)`)
        return null
      }
      prev = at
      if (hop === 0) count[which]++
      log(`GET ${at}`)
      let r
      try {
        r = await fetch(at, { method: 'GET', redirect: 'manual', headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(LIMITS.ms) })
      } catch (e) {
        log(`failed ${at}: ${e?.cause?.code ?? e?.message ?? e}`)
        return { status: 0, url: at, type: '', text: '' }
      }
      const loc = r.headers.get('location')
      if (r.status >= 300 && r.status < 400 && loc) {
        await r.body?.cancel().catch(() => {})
        try {
          at = new URL(loc, at).href
        } catch {
          return null
        }
        continue
      }
      if (!r.ok) {
        await r.body?.cancel().catch(() => {})
        return { status: r.status, url: at, type: '', text: '' }
      }
      try {
        const { buf, cut } = await readCapped(r)
        let text
        if (/\.gz$/i.test(new URL(at).pathname) || (buf[0] === 0x1f && buf[1] === 0x8b)) {
          try {
            text = gunzipSync(buf, { maxOutputLength: LIMITS.bytes }).toString('utf8') // W8: 2 MB decompressed too
          } catch {
            text = ''
          }
        } else text = buf.toString('utf8')
        return { status: r.status, url: at, type: r.headers.get('content-type') ?? '', text, cut }
      } catch (e) {
        log(`failed ${at}: ${e?.message ?? e}`)
        return { status: 0, url: at, type: '', text: '' }
      }
    }
    return null
  }
  return { get, count, refused }
}

// ---- locales and titles -------------------------------------------------------------------------

const LANGS = new Set('en de fr es it pt ja ko zh nl sv da fi no nb nn pl ru tr cs uk he ar id th vi hu ro el ms hi bg hr sk sl et lv lt ca fa sr is ga'.split(' '))
/** A path segment that names a locale ("en", "en-us", "pt_BR", "zh-hans"), lowercased, or null. @param {string} seg */
const localeSeg = (seg) => {
  const s = seg.toLowerCase()
  const m = s.match(/^([a-z]{2})(?:[-_]([a-z]{2}|hans|hant|latn|cyrl))?$/)
  return m && LANGS.has(m[1]) ? s : null
}
/**
 * F-02: keep a URL in this locale: a path segment equal to it or starting with it and a dash
 * ("en", "en-us", "en-gb" for en), or no locale segment at all.
 * @param {string} url @param {string} [locale]
 */
export function localeOk(url, locale = 'en') {
  let segs
  try {
    segs = new URL(url).pathname.split('/').filter(Boolean)
  } catch {
    return false
  }
  const want = locale.toLowerCase().replace('_', '-')
  const found = segs.map(localeSeg).filter(Boolean)
  return !found.length || found.some((s) => s.replace('_', '-') === want || s.replace('_', '-').startsWith(want + '-'))
}

/** "getting-started" → "Getting started". @param {string} s */
const human = (s) => {
  const t = s.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}
/** @param {string} s */
const decode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** A title from the URL's slug: /hc/en-us/articles/123-Import-from-Teams → "Import from Teams". @param {string} url */
export function titleFromUrl(url) {
  const u = new URL(url)
  const segs = u.pathname.split('/').filter(Boolean).map(decode)
  for (const raw of [...segs].reverse()) {
    if (localeSeg(raw)) continue
    const s = raw.replace(/\.(html?|md|mdx|txt|php|aspx?)$/i, '').replace(/^\d+(?:-|$)/, '')
    if (s) return clean(human(s), LIMITS.title)
  }
  return clean(u.hostname, LIMITS.title)
}

// Path words that say "help article" rather than which part of the product it is about
const GENERIC = new Set('hc articles article docs doc documentation help kb knowledge knowledge-base support guides guide learn sections categories'.split(' '))
/** A section from the URL's folder: /docs/projects/archive → "Projects"; none left → "Articles". @param {string} url */
export function sectionFromUrl(url) {
  const segs = new URL(url).pathname.split('/').filter(Boolean).map(decode).slice(0, -1)
  const rest = segs.filter((s) => !localeSeg(s) && !GENERIC.has(s.toLowerCase()) && !/^\d+$/.test(s))
  return rest.length ? clean(human(rest[rest.length - 1].replace(/^\d+-/, '')), LIMITS.title) : 'Articles'
}

// ---- sources ------------------------------------------------------------------------------------

/** @typedef {{ title: string, url: string, section: string, source: string }} Article */

/**
 * llms.txt: markdown links, each under the latest heading below the title as its section.
 * @param {string} text @param {string} base @returns {Article[]}
 */
export function parseLlms(text, base) {
  /** @type {Article[]} */
  const out = []
  let h1 = ''
  let section = ''
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (h) {
      if (h[1].length === 1) h1 = h[2]
      else section = h[2]
      continue
    }
    for (const m of line.matchAll(/(?<!!)\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      let url
      try {
        url = new URL(m[2], base).href
      } catch {
        continue
      }
      if (/^https?:/i.test(url)) out.push({ title: m[1], url, section: section || h1 || 'General', source: 'llms.txt' })
    }
  }
  return out
}
/** A 200 that is really an HTML app shell is not an llms.txt. @param {string} text */
const looksLikeLlms = (text) => !/^\s*</.test(text) && /\[[^\]]+\]\([^)]+\)/.test(text)

/**
 * Every item of a paged Zendesk list, following next_page (each page through the bounded fetch).
 * @param {Net} net @param {string} url @param {string} key @returns {Promise<any[] | null>} null: no such API here
 */
async function zendeskList(net, url, key) {
  const items = []
  /** @type {string | null} */
  let next = url
  let first = true
  while (next) {
    const r = await net.get(next)
    if (!r || r.status !== 200) return first ? null : items
    let j
    try {
      j = JSON.parse(r.text)
    } catch {
      return first ? null : items
    }
    if (!Array.isArray(j?.[key])) return first ? null : items
    items.push(...j[key])
    first = false
    next = typeof j.next_page === 'string' && j.next_page ? j.next_page : null
  }
  return items
}

/** @param {Net} net @param {string} origin @param {string} locale @returns {Promise<{ url: string, articles: Article[] } | null>} */
async function zendesk(net, origin, locale) {
  for (const loc of locale.toLowerCase() === 'en' ? ['en-us', 'en'] : [locale.toLowerCase()]) {
    const api = `${origin}/api/v2/help_center/${loc}`
    const sections = await zendeskList(net, `${api}/sections.json?per_page=100`, 'sections')
    if (!sections) continue
    const names = new Map(sections.map((s) => [String(s.id), String(s.name ?? '')]))
    const order = new Map(sections.map((s, i) => [String(s.id), i]))
    const list = (await zendeskList(net, `${api}/articles.json?per_page=100`, 'articles')) ?? []
    const articles = list
      .filter((a) => a && !a.draft && typeof a.html_url === 'string')
      .map((a, i) => ({ a, i, o: order.get(String(a.section_id)) ?? order.size }))
      .sort((x, y) => x.o - y.o || x.i - y.i)
      .map(({ a }) => ({ title: String(a.title ?? ''), url: a.html_url, section: names.get(String(a.section_id)) || 'Articles', source: 'zendesk' }))
    return { url: `${api}/articles.json`, articles }
  }
  return null
}

/**
 * Every page URL in a site's sitemaps (robots.txt first, then /sitemap.xml), sitemap indexes
 * followed, keeping only this locale (unless that leaves nothing; then all, and fallback is set).
 * @param {Net} net @param {string} origin @param {{ locale: string, max: number }} o
 * @returns {Promise<{ urls: string[], files: number, dropped: number, fallback: boolean }>}
 */
export async function crawlSitemaps(net, origin, { locale, max }) {
  /** @type {string[]} */
  let queue = []
  // check round 1, W8: at most QUEUE sitemap files waiting, and at most max URLs of other locales kept
  const QUEUE = 100
  const robots = await net.get(origin + '/robots.txt')
  for (const m of (robots?.status === 200 ? robots.text : '').matchAll(/^\s*sitemap:\s*(\S+)/gim)) if (queue.length < QUEUE) queue.push(m[1])
  if (!queue.length) queue = [origin + '/sitemap.xml', origin + '/sitemap_index.xml']
  const seen = new Set()
  /** @type {string[]} */
  const kept = []
  /** @type {string[]} */
  const others = []
  let files = 0
  while (queue.length && kept.length < max) {
    const u = /** @type {string} */ (queue.shift())
    if (seen.has(u)) continue
    seen.add(u)
    const r = await net.get(u)
    if (!r) {
      if (net.count.pages >= LIMITS.pages) break
      continue
    }
    if (r.status !== 200) continue
    const xml = r.text
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
    if (!locs.length) continue
    files++
    if (/<sitemapindex/i.test(xml)) queue.push(...locs.filter((l) => localeOk(l, locale)).slice(0, Math.max(0, QUEUE - queue.length)))
    else
      for (const l of locs) {
        if (localeOk(l, locale)) {
          if (kept.length < max) kept.push(l)
        } else if (others.length < max) others.push(l)
      }
  }
  if (!kept.length && others.length) return { urls: others.slice(0, max), files, dropped: 0, fallback: true }
  return { urls: kept, files, dropped: others.length, fallback: false }
}

// ---- E sitemap ----------------------------------------------------------------------------------

/**
 * P3 (i): where sitemap may write its JSON: a new .json file inside the working folder, or directly
 * in a run folder (one holding session.json, docs.json, map.md, snaps.jsonl or refs.json). Never an
 * existing file. Throws a refusal otherwise.
 * @param {string} out
 */
export function sitemapOut(out) {
  const real = (/** @type {string} */ x) => {
    try {
      return realpathSync(x)
    } catch {
      return x
    }
  }
  const p = resolve(out)
  const dir = dirname(p)
  // compared with symlinks followed (macOS's /var is /private/var), so neither side can dodge the other
  const inCwd = (real(dir) + sep).startsWith(real(resolve(process.cwd())) + sep)
  const inRun = ['session.json', 'docs.json', 'map.md', 'snaps.jsonl', 'refs.json'].some((f) => existsSync(join(dir, f)))
  if (!/\.json$/i.test(p)) throw new Error(`Refused: sitemap writes a .json file, not ${JSON.stringify(out)}. Nothing was written.`)
  if (!inCwd && !inRun) throw new Error(`Refused: ${JSON.stringify(out)} is outside the working folder and not in a run folder. Give a path under ${process.cwd()} or in the run folder. Nothing was written.`)
  if (existsSync(p)) throw new Error(`Refused: ${JSON.stringify(out)} already exists; sitemap never overwrites. Give a new file name. Nothing was written.`)
}

/** @param {string} url @param {string} [out] @param {number} [max] @param {string} [locale] */
export async function sitemap(url, out, max = 3000, locale = 'en') {
  if (out) sitemapOut(out) // P3 (i): checked before any request
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  const u = new URL(url)
  const net = fetchBounded({ domains: [registrable(u.hostname)], hosts: [u.hostname.toLowerCase()], secure: u.protocol === 'https:' })
  const { urls, files, dropped, fallback } = await crawlSitemaps(net, u.origin, { locale, max })
  if (!urls.length) {
    console.log(`No sitemap found for ${u.origin}. Map the site from its navigation instead (open, then links).`)
    return
  }
  /** @type {Map<string, { n: number, examples: string[], pages: { url: string, title: string }[] }>} */
  const groups = new Map()
  for (const p of urls) {
    let k
    try {
      const pu = new URL(p)
      k = (pu.hostname !== u.hostname ? pu.hostname : '') + pattern(pu.pathname)
    } catch {
      continue
    }
    const g = groups.get(k) ?? { n: 0, examples: [], pages: [] }
    g.n++
    if (g.examples.length < 3) g.examples.push(p)
    g.pages.push({ url: p, title: titleFromUrl(p) })
    groups.set(k, g)
  }
  const rows = [...groups].sort((a, b) => b[1].n - a[1].n)
  console.log(`${urls.length} pages from ${files} sitemap file(s), ${groups.size} patterns. One page per pattern shows its template; look at more only when they differ.`)
  if (dropped) console.log(`Locale ${locale}: ${dropped} page(s) in other locales left out (--locale picks another).`)
  if (fallback) console.log(`No page is in locale ${locale}: kept every locale (--locale picks one).`)
  if (net.refused.size) console.log(`${net.refused.size} sitemap file(s) on other domains not fetched.`)
  // S10: sitemap URLs are page data: under the data line, one line each, capped
  console.log(DATA_NOTE)
  for (const [k, g] of rows.slice(0, 150)) console.log(`${clean(k, LIMITS.path)}  ×${g.n}  e.g. ${clean(g.examples[0], 300)}`)
  if (out) writeFileSync(resolve(out), JSON.stringify(Object.fromEntries(rows), null, 2))
}

// ---- E docs -------------------------------------------------------------------------------------

const HELPISH = /^(help|docs|documentation|support|hc|kb|guides|learn|knowledge|knowledge-base|articles)$/i
/** A help URL, not a product URL: a help, docs or support host, or a help-like first path segment. @param {URL} u */
const isHelpUrl = (u) => /^(help|docs|support|developers|learn|kb|knowledge|guide|guides)\./i.test(u.hostname) || HELPISH.test(u.pathname.split('/').filter(Boolean)[0] ?? '')
/** origin, plus the first path segment when it is help-like (/help, /docs, /hc). @param {URL} u */
const helpBase = (u) => {
  const first = u.pathname.split('/').filter(Boolean)[0] ?? ''
  return u.origin + (HELPISH.test(first) ? '/' + first : '')
}

/** @typedef {{ base: string, help: boolean }} Base */

/**
 * F-11: where to look for docs. A help URL is used as given. For a product URL: the product
 * itself, then help., docs. and support. on its registrable domain, then <domain>/help (no
 * subdomains for an IP or localhost). Links found on the product's home page are added by docs().
 * @param {string} url @returns {Base[]}
 */
export function candidates(url) {
  const u = new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url)
  if (isHelpUrl(u)) return [{ base: helpBase(u), help: true }]
  const domain = registrable(u.hostname)
  const port = u.port ? ':' + u.port : ''
  /** @type {Base[]} */
  const list = [{ base: u.origin, help: false }]
  if (domain.includes('.') && !/^\d+(\.\d+){3}$/.test(domain)) for (const sub of ['help', 'docs', 'support']) list.push({ base: `${u.protocol}//${sub}.${domain}${port}`, help: true })
  list.push({ base: `${u.protocol}//${domain}${port}/help`, help: true })
  return list.filter((b, i) => list.findIndex((c) => c.base === b.base) === i)
}

/** Help, docs or support links on the product's home page (plain fetch). @param {Net} net @param {string} url @returns {Promise<Base[]>} */
async function homeLinks(net, url) {
  const r = await net.get(url)
  if (!r || r.status !== 200) return []
  /** @type {Base[]} */
  const out = []
  for (const m of r.text.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!/\b(help( cent(er|re))?|docs|documentation|support|knowledge base)\b/i.test(text)) continue
    let l
    try {
      l = new URL(m[1].replace(/&amp;/g, '&'), r.url)
    } catch {
      continue
    }
    if (!/^https?:$/.test(l.protocol)) continue
    out.push({ base: helpBase(l), help: true })
    if (out.length >= 3) break
  }
  return out
}

/** HTML or markdown → plain text, with the entities UI paths use decoded. @param {string} s */
function textOf(s) {
  return s
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|td|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(rarr|#8594|#x2192);/gi, '→')
    .replace(/&(gt|#62|#x3e);/gi, '>')
    .replace(/&(rsaquo|#8250|#x203a);/gi, '›')
    .replace(/&(raquo|#187|#xbb);/gi, '»')
    .replace(/&(nbsp|#160|#xa0);/gi, ' ')
    .replace(/&(amp|#38);/gi, '&')
    .replace(/&(quot|#34);/gi, '"')
    .replace(/&(#39|apos|rsquo|#8217);/gi, "'")
    .replace(/\*\*|__|`/g, '')
}

const SEG = "[A-Z][\\w'’.-]*(?: (?:(?:&|and|of) )?[A-Z][\\w'’.-]*){0,3}"
const SEP = '(?:→|->|›|»|>|&gt;|&#62;|&rarr;|&#8594;|&rsaquo;|&raquo;)'
const ARROWS = new RegExp(`${SEG}(?:[ \\t]*${SEP}[ \\t]*${SEG})+`, 'g')
// a chain of bold labels may hold lowercase words ("**Projects** > **New project**")
const BOLD = '\\*\\*([^*\\n]{1,40}?)\\*\\*'
const BOLD_CHAIN = new RegExp(`${BOLD}(?:\\s*${SEP}\\s*${BOLD})+`, 'g')
const VERB = /^(Go|Open|Click|Select|Choose|Navigate|Visit|Tap|Press|Head|In|From|Under)\s+/
/**
 * UI paths an article names: "Go to Settings → Members", "Settings > Members", "**Projects** >
 * **New project**", "click **Members**".
 * @param {string} body HTML or markdown @returns {string[]}
 */
export function uiPaths(body) {
  /** @type {string[]} */
  const out = []
  /** @param {string[]} parts */
  const add = (parts) => {
    parts = parts.map((p) => p.trim()).filter(Boolean)
    if (parts.length < 2) return
    parts[0] = parts[0].replace(VERB, '')
    out.push(clean(parts.join(' → '), LIMITS.path))
  }
  let raw = body.replace(/<(strong|b)\b[^>]*>/gi, '**').replace(/<\/(strong|b)>/gi, '**')
  for (const m of raw.matchAll(BOLD_CHAIN)) add(m[0].split(new RegExp(`\\s*${SEP}\\s*`)).map(textOf))
  raw = raw.replace(BOLD_CHAIN, ' ')
  for (const m of textOf(raw).matchAll(ARROWS)) add(m[0].split(new RegExp(`\\s*${SEP}\\s*`)))
  for (const m of raw.matchAll(/\bclick(?:\s+on)?\s+(?:the\s+)?\*\*\s*([^*\n]{1,40}?)\s*\*\*/gi)) {
    const label = textOf(m[1]).trim()
    if (label) out.push(clean(label, LIMITS.path))
  }
  return [...new Set(out)]
}

/** A table cell: JSON-quoted (S11), with any | escaped so it cannot end the cell. @param {string} s @param {number} n */
const cell = (s, n) => quote(s, n).replace(/\|/g, '\\|')

/**
 * E docs: R/docs.json and a map.md seeded with one row per section (S11, F-01, F-02, F-11).
 * @param {string} target a product or help URL
 * @param {string} run
 * @param {{ locale?: string, max?: number }} [o]
 */
export async function docs(target, run, { locale = 'en', max = LIMITS.bodies } = {}) {
  if (!/^https?:\/\//i.test(target)) target = 'https://' + target
  const t = new URL(target)
  const allow = { domains: [registrable(t.hostname)], hosts: [t.hostname.toLowerCase()], secure: t.protocol === 'https:' }
  const net = fetchBounded(allow)
  const bases = candidates(target)
  /** @type {Set<string>} help or docs bases on another domain: never fetched, offered as a command (S11) */
  const elsewhere = new Set()
  if (!bases[0].help)
    for (const b of await homeLinks(net, target)) {
      if (!allowedHost(b.base, allow)) elsewhere.add(b.base)
      else if (!bases.some((c) => c.base === b.base)) bases.push(b)
    }
  /** A base probe (llms.txt, the Zendesk API) refused by S11, as when a help host redirects off the domain: offer its help base. @param {Set<string>} was */
  const offerRefused = (was) => {
    for (const u of net.refused)
      if (!was.has(u))
        try {
          elsewhere.add(helpBase(new URL(u)))
        } catch {}
  }

  /** @type {Map<string, Article>} */
  const all = new Map()
  /** @type {{ source: string, url: string, articles: number }[]} */
  const sources = []
  /** @type {Set<string>} */
  const leftOut = new Set()
  const tried = new Set()
  const dead = new Set()
  let fallback = false
  /** @param {string} source @param {string} url @param {Article[]} list @returns {number} */
  const take = (source, url, list) => {
    const allowed = list.filter((a) => {
      if (allowedHost(a.url, allow)) return true
      leftOut.add(a.url)
      return false
    })
    let inLocale = allowed.filter((a) => localeOk(a.url, locale))
    if (!inLocale.length && allowed.length && source !== 'sitemap') {
      inLocale = allowed
      fallback = true
    }
    for (const a of inLocale) {
      const key = a.url.replace(/[#?].*$/, '').replace(/\/$/, '')
      if (all.has(key)) continue
      all.set(key, {
        title: clean(a.title, LIMITS.title) || titleFromUrl(a.url),
        url: a.url,
        section: clean(a.section, LIMITS.title) || 'Articles',
        source,
      })
    }
    if (inLocale.length) sources.push({ source, url, articles: inLocale.length })
    return inLocale.length
  }

  outer: for (const b of bases) {
    const origin = new URL(b.base).origin
    if (dead.has(origin)) continue
    // 1. llms.txt, on the base and on its origin
    for (const u of [...new Set([b.base + '/llms.txt', origin + '/llms.txt'])]) {
      if (tried.has(u)) continue
      tried.add(u)
      const was = new Set(net.refused)
      const r = await net.get(u)
      offerRefused(was)
      if (r?.status === 0) {
        dead.add(origin)
        continue outer
      }
      if (r?.status === 200 && looksLikeLlms(r.text) && take('llms.txt', u, parseLlms(r.text, r.url)) >= 20) break outer
    }
    // 2. the Zendesk Help Center API, once per origin
    if (!tried.has('zendesk ' + origin)) {
      tried.add('zendesk ' + origin)
      const was = new Set(net.refused)
      const z = await zendesk(net, origin, locale)
      offerRefused(was)
      if (z && take('zendesk', z.url, z.articles) >= 20) break outer
    }
    // 3. sitemaps, once per origin; under a path base only its pages; on a product host only help-like pages
    if (!tried.has('sitemap ' + origin)) {
      tried.add('sitemap ' + origin)
      const { urls, fallback: fb } = await crawlSitemaps(net, origin, { locale, max: 5000 })
      if (fb) fallback = true
      const prefix = new URL(b.base).pathname.replace(/\/$/, '')
      let pages = urls.filter((u) => {
        try {
          const p = new URL(u).pathname
          return prefix ? p.startsWith(prefix + '/') : b.help || p.split('/').some((s) => HELPISH.test(s))
        } catch {
          return false
        }
      })
      // a help centre's sitemap also lists its category and section pages: keep the articles
      if (pages.some((u) => /\/articles?\//i.test(u))) pages = pages.filter((u) => /\/articles?\//i.test(u))
      const list = pages.map((u) => ({ title: titleFromUrl(u), url: u, section: sectionFromUrl(u), source: 'sitemap' }))
      if (take('sitemap', origin + '/robots.txt', list) >= 20) break outer
    }
  }

  const articles = [...all.values()]
  mkdirSync(run, { recursive: true })
  const product = t.hostname.replace(/^www\./, '')
  writeFileSync(join(run, 'docs.json'), JSON.stringify({ product, locale, sources, articles }, null, 2))
  const other = leftOut.size + net.refused.size
  const otherLine = other ? `${other} link(s) to other domains left out, never fetched.` : ''
  // F-11 / S11: a help centre on another domain is the user's call: name it, quoted, and ask first
  // P3 (e): quoted and never as a ready command; a private or local address is not offered at all
  const local = [...elsewhere].filter((u) => privateHost(hostOf(u)))
  const offers = [...elsewhere].filter((u) => !privateHost(hostOf(u))).slice(0, 5).map((u) => `Found a help link on another domain (not fetched): ${quote(u, 300)}. It is not the product's site: ask the user first, and run docs on it only with their yes.`)
  if (local.length) offers.push(`${local.length} help link(s) to a private or local address left out, never fetched or offered.`)
  if (!articles.length) {
    console.log(
      `No docs found for ${product} (no llms.txt, no Zendesk help centre, no sitemap with articles at ${bases.map((b) => b.base).join(', ')}). ` +
        `That is fine: build map.md in the run folder from the app's navigation as before (open, then look and links). If you know the help centre's address, run: docs <help-url> <run>.` +
        (otherLine ? '\n' + otherLine : ''),
    )
    for (const o of offers) console.log(o)
    return
  }

  // Sections in docs order, and the UI paths named by each section's first articles (at most 40 bodies)
  /** @type {Map<string, Article[]>} */
  const bySection = new Map()
  for (const a of articles) bySection.set(a.section, [...(bySection.get(a.section) ?? []), a])
  /** @type {Map<string, string[]>} */
  const paths = new Map([...bySection.keys()].map((s) => [s, []]))
  const budget = Math.max(0, Math.min(Number.isFinite(max) ? max : LIMITS.bodies, LIMITS.bodies))
  let read = 0
  for (let round = 0; read < budget; round++) {
    const picks = [...bySection].filter(([s, list]) => (paths.get(s) ?? []).length < 3 && list[round]).map(([s, list]) => ({ s, a: list[round] }))
    if (!picks.length) break
    const now = picks.slice(0, budget - read)
    read += now.length
    for (let i = 0; i < now.length; i += 4) {
      const got = await Promise.all(now.slice(i, i + 4).map(({ a }) => net.get(a.url, 'body')))
      got.forEach((r, j) => {
        if (r?.status !== 200) return
        const list = /** @type {string[]} */ (paths.get(now[i + j].s))
        for (const p of uiPaths(r.text)) if (list.length < 3 && !list.includes(p)) list.push(p)
      })
    }
  }

  const rows = [...bySection].map(([s, list]) => {
    const srcs = [...new Set(list.map((a) => a.source))].join(' + ')
    const where = (paths.get(s) ?? []).map((p) => cell(p, LIMITS.path)).join(' · ')
    return `| ${cell(s, LIMITS.title)} | ${where} |  | docs: ${list.length} article${list.length === 1 ? '' : 's'} (${srcs}), e.g. ${cell(list[0].title, LIMITS.title)} | unvisited |`
  })
  const used = [...new Set(sources.map((s) => s.source))].join(', ')
  const md = [
    `# Map of ${clean(product, 100)}`,
    DATA_NOTE,
    '',
    `Seeded by \`docs\` from ${articles.length} help articles (${used}, locale ${locale}) on ${new Date().toISOString().slice(0, 10)}. One row per docs section. Add the areas the docs miss from the app's own navigation. Status: unvisited, snap NN, same as snap NN, or skipped: <reason>.`,
    '',
    '| Area | Where | States to see | Source | Status |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
  const mapFile = join(run, 'map.md')
  const seeded = existsSync(mapFile) ? join(run, 'map.seed.md') : mapFile
  writeFileSync(seeded, md)

  console.log(DATA_NOTE)
  console.log(`Docs for ${product}: ${articles.length} articles in ${bySection.size} sections, from ${sources.map((s) => `${s.source} (${s.articles})`).join(', ')}. Locale ${locale}${fallback ? ' (none found in it: kept every locale)' : ''}.`)
  console.log('Sections, in docs order:')
  for (const [s, list] of bySection) {
    const p = paths.get(s) ?? []
    console.log(`- ${quote(s, LIMITS.title)} ×${list.length}${p.length ? ' · ' + p.map((x) => quote(x, LIMITS.path)).join(' · ') : ''}`)
  }
  console.log(`Read ${net.count.bodies} article bodies (at most ${budget}) for the UI paths they name; ${net.count.pages} index, API or sitemap pages.`)
  if (otherLine) console.log(otherLine)
  for (const o of offers) console.log(o)
  console.log(`Wrote ${join(run, 'docs.json')}.`)
  console.log(seeded === mapFile ? `Wrote ${mapFile}: one row per section, all unvisited.` : `${mapFile} already exists and was left as it is. Wrote ${seeded} instead: merge its rows by hand.`)
}

/**
 * E docs <run> --search: articles whose title or section holds every word of the term.
 * @param {string} run @param {string} term
 */
export function searchDocs(run, term) {
  const f = join(run, 'docs.json')
  if (!existsSync(f)) throw new Error(`No docs.json in ${run}. Run \`docs <product-url> <run>\` first.`)
  /** @type {{ articles: Article[] }} */
  const d = JSON.parse(readFileSync(f, 'utf8'))
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = (d.articles ?? []).filter((a) => {
    const hay = `${a.title} ${a.section}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
  console.log(DATA_NOTE)
  console.log(`${hits.length} article${hits.length === 1 ? '' : 's'} match ${quote(term, 80)}${hits.length > 15 ? ' (first 15)' : ''}:`)
  for (const a of hits.slice(0, 15)) console.log(`- ${quote(a.title, LIMITS.title)} · ${quote(a.section, LIMITS.title)}\n  ${clean(a.url, 300)}`)
}
