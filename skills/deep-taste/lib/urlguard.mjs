// @ts-check
// Which URL a walk command may open without --ok (S4, P2-2): go and open share it. Pure, apart from
// reading the run's refs.json (the latest look's controls).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clean, quote } from './digest-format.mjs'
import { WRITE_PATH } from './verbs.mjs'

/** @param {unknown} s */
const lab = (s) => quote(s, 70)

// S4, U15b P3-5: the words in a URL path or query that say it writes come from the one shared list
export { WRITE_PATH }
/** P3 (c): a URL as compared with a ⚠ link: no hash, no trailing slash, no empty query. @param {URL} u */
const same = (u) => `${u.origin}${u.pathname.replace(/\/+$/, '') || '/'}${u.search === '?' ? '' : u.search}`
/** P3 (c, d): the write verb a URL's path or query says, if any. @param {URL} u */
// pass 4 P3: camelCase splits into words (deleteItem → delete item), and two neighbouring words are
// read together too (sign_out, log-out → signout, logout)
export const writeVerb = (u) => {
  const words = decodeURIComponentSafe(u.pathname + ' ' + u.search).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean)
  return words.find((w) => WRITE_PATH.test(w)) || words.slice(1).map((w, i) => words[i] + w).find((w) => WRITE_PATH.test(w))
}
/**
 * A-09: the write verb of a URL in a website run. That run is signed in nowhere (a throwaway profile), and its
 * pages are articles and products whose slugs hold ordinary words: /post/<slug>, /blog/new-hq, /like-water. So a
 * path counts only when a whole segment is an action (/logout, /cart/add, /add-to-cart, /unsubscribe): a verb
 * that acts on its own, alone or opening a segment of at most three words. A query is held to every verb, as in a product run.
 */
const ACTS = /^(?:delete|remove|destroy|erase|send|pay|buy|purchase|checkout|subscribe|unsubscribe|submit|transfer|revoke|signout|logout|logoff|approve|reject|confirm|reset|disconnect|deactivate|cancel|add|vote|upvote|downvote|authorize|authorise|oauth|verify|upload|optout|accept)$/
/** @param {URL} u @returns {string | undefined} */
export const siteVerb = (u) => {
  const q = new URL(u.href)
  q.pathname = '/'
  const inQuery = writeVerb(q)
  if (inQuery) return inQuery
  for (const seg of decodeURIComponentSafe(u.pathname).split('/')) {
    // a token link acts wherever the word stands: /one-click-unsubscribe/<token>, /confirm-your-email-address/<token>
    if (/(^|[^a-z])(unsubscribe|opt-?out)([^a-z]|$)/i.test(seg)) return 'unsubscribe'
    if (/^(confirm|verify|activate|delete)-.*(email|account|subscription|address|registration)/i.test(seg)) return 'confirm'
    const words = seg.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    if (!words.length || words.length > 3) continue
    if (ACTS.test(words[0])) return words[0]
    if (words.length > 1 && ACTS.test(words[0] + words[1])) return words[0] + words[1]
  }
  return undefined
}
/** Does a flagged link's label say it acts, by the same short list? @param {unknown} s */
const labelActs = (s) => String(s ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean).some((w, i, a) => ACTS.test(w) || ACTS.test(w + (a[i + 1] ?? '')))
/**
 * S4: may go open this URL without --ok? Only http(s); never the href of a control the latest look
 * flagged ⚠; never a path or query with a strong write verb. Pure.
 * @param {string} url absolute
 * @param {{ href?: string, writes?: boolean, label?: string }[]} refs the latest look's controls
 * @param {{ site?: boolean }} [o] site: a website run (siteVerb's shorter list; a flagged link counts when its label acts)
 * @returns {{ refuse: 'scheme' | 'flagged' | 'verb' | null, why: string }}
 */
export function goCheck(url, refs, { site = false } = {}) {
  let u
  try {
    u = new URL(url)
  } catch {
    return { refuse: 'scheme', why: `${clean(url, 300)} is not a URL.` }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { refuse: 'scheme', why: `go opens http(s) pages only, never ${clean(u.protocol, 20)} URLs.` }
  const flagged = refs.find((r) => {
    if (!r.writes || !r.href || (site && !labelActs(r.label))) return false
    try {
      return same(new URL(r.href)) === same(u)
    } catch {
      return false
    }
  })
  if (flagged) return { refuse: 'flagged', why: `${clean(u.href, 300)} is the link of ${lab(flagged.label)}, which look flagged ⚠ (not view-only).` }
  const verb = site ? siteVerb(u) : writeVerb(u)
  if (verb) return { refuse: 'verb', why: `${clean(u.pathname + u.search, 300)} says "${verb}": opening it may change real data.` }
  return { refuse: null, why: '' }
}
/**
 * Loop 4 check round 1, W8: may a website run's browser go to url? Its host is the start URL's host or that
 * host's www. twin, at https (http too only when the start URL was http, as the local fixtures are), and the
 * port is the start URL's when the scheme is the same. Pure.
 * @param {string} startUrl @param {string} url
 */
export function siteNavOk(startUrl, url) {
  let s, u
  try {
    s = new URL(startUrl)
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && s.protocol === 'http:')) return false
  const sh = s.hostname.toLowerCase()
  const uh = u.hostname.toLowerCase()
  const twin = sh.startsWith('www.') ? sh.slice(4) : 'www.' + sh
  if (uh !== sh && uh !== twin) return false
  return u.protocol === s.protocol ? u.port === s.port : u.port === ''
}
/** @param {string} s */
const decodeURIComponentSafe = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

// R-12, S4: the latest look's controls, by number: selector, label, absolute href and ⚠
/** @param {string} run @returns {Record<string, { sel: string, label: string, href?: string, writes?: boolean }>} */
export const readRefs = (run) => {
  try {
    return JSON.parse(readFileSync(join(run, 'refs.json'), 'utf8'))
  } catch {
    return {}
  }
}

