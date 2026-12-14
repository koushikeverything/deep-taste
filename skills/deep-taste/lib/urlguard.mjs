// @ts-check
// Which URL a walk command may open without --ok (S4, P2-2): go and open share it. Pure, apart from
// reading the run's refs.json (the latest look's controls).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clean, quote } from './digest-format.mjs'

/** @param {unknown} s */
const lab = (s) => quote(s, 70)

// S4: words in a URL path or query that say it writes (the strong ⚠ verbs, as URL words)
// P3 (c): plus the one-click writes (follow, star, pin, new, create, mark, duplicate, assign)
export const WRITE_PATH = /^(delete|remove|destroy|send|publish|invite|pay|buy|purchase|checkout|subscribe|unsubscribe|archive|submit|transfer|deploy|merge|revoke|leave|logout|signout|approve|reject|confirm|reset|restore|rotate|regenerate|disconnect|deactivate|cancel|follow|unfollow|star|unstar|pin|unpin|new|create|mark|duplicate|assign)$/i
/** P3 (c): a URL as compared with a ⚠ link: no hash, no trailing slash, no empty query. @param {URL} u */
const same = (u) => `${u.origin}${u.pathname.replace(/\/+$/, '') || '/'}${u.search === '?' ? '' : u.search}`
/** P3 (c, d): the write verb a URL's path or query says, if any. @param {URL} u */
export const writeVerb = (u) => decodeURIComponentSafe(u.pathname + ' ' + u.search).toLowerCase().split(/[^a-z]+/).filter(Boolean).find((w) => WRITE_PATH.test(w))
/**
 * S4: may go open this URL without --ok? Only http(s); never the href of a control the latest look
 * flagged ⚠; never a path or query with a strong write verb. Pure.
 * @param {string} url absolute
 * @param {{ href?: string, writes?: boolean, label?: string }[]} refs the latest look's controls
 * @returns {{ refuse: 'scheme' | 'flagged' | 'verb' | null, why: string }}
 */
export function goCheck(url, refs) {
  let u
  try {
    u = new URL(url)
  } catch {
    return { refuse: 'scheme', why: `${clean(url, 300)} is not a URL.` }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { refuse: 'scheme', why: `go opens http(s) pages only, never ${clean(u.protocol, 20)} URLs.` }
  const flagged = refs.find((r) => {
    if (!r.writes || !r.href) return false
    try {
      return same(new URL(r.href)) === same(u)
    } catch {
      return false
    }
  })
  if (flagged) return { refuse: 'flagged', why: `${clean(u.href, 300)} is the link of ${lab(flagged.label)}, which looks like it changes real data (⚠).` }
  const verb = writeVerb(u)
  if (verb) return { refuse: 'verb', why: `${clean(u.pathname + u.search, 300)} says "${verb}": opening it may change real data.` }
  return { refuse: null, why: '' }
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

