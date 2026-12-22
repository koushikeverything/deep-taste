// @ts-check
// A-09: a site's robots.txt, read before a website run or `M site` opens a page. The 1.4.0 benchmark read pages
// of a site whose robots.txt bars Claude before anyone looked. The rule here is the strict one: a path is off
// limits when the site bars it for every agent (*) or for any of the names an AI reader of this kind goes by.
// Only the user can lift it, for a site that is theirs or that gave them permission (a one-time
// approval code). A signed-in product run is not held to it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pageKey } from './approve.mjs'
import { fetchBounded } from './docs.mjs'
import { clean, quote } from './digest-format.mjs'

/** The agents whose rules bind, lower case. */
export const AGENTS = Object.freeze(['deep-taste', 'claude-user', 'claudebot', 'claude-web', 'claude-searchbot', 'anthropic-ai', 'claude'])

/** @typedef {{ allow: boolean, path: string }} Rule */
/** One spelling for a path: %70 is p, ø is %C3%B8, hex in capitals. @param {string} s */
const norm = (s) => s
  .replace(/%[0-9a-f]{2}/gi, (h) => { const c = String.fromCharCode(parseInt(h.slice(1), 16)); return /[A-Za-z0-9\-._~]/.test(c) ? c : h.toUpperCase() })
  .replace(/[^\x21-\x7e]/gu, (c) => { try { return encodeURIComponent(c) } catch { return c } })
/**
 * RFC 9309: groups of user-agent lines, each with its allow and disallow rules. Pure.
 * @param {string} text @returns {Map<string, Rule[]>} agent (lower case) → its rules, groups of one agent joined
 */
export function parseRobots(text) {
  /** @type {Map<string, Rule[]>} */
  const groups = new Map()
  /** @type {Set<string>} */
  let agents = new Set()
  let open = false
  for (const raw of String(text).replace(/^\ufeff/, '').split(/\r\n|\r|\n/).slice(0, 20000)) {
    const line = raw.slice(0, 2000).split('#')[0] // hostile input: short lines, no backtracking
    const at = line.indexOf(':')
    if (at < 0) continue
    const key = line.slice(0, at).trim().toLowerCase(), value = line.slice(at + 1).trim()
    if (key === 'user-agent') {
      if (!open) agents = new Set()
      open = true
      const name = value.toLowerCase().split('/')[0].trim()
      if (name !== '*' && !AGENTS.includes(name)) continue // another bot's group says nothing to us
      agents.add(name)
      if (!groups.has(name)) groups.set(name, [])
    } else if (key === 'allow' || key === 'disallow') {
      open = false
      if (value) for (const a of agents) { const g = groups.get(a); if (g && g.length < 5000) g.push({ allow: key === 'allow', path: norm(value) }) }
    }
  }
  return groups
}

/** does a rule's path (with * and a closing $) match? No regex: a page's text never becomes a pattern. @param {string} rule @param {string} path */
export function pathMatches(rule, path) {
  const end = rule.endsWith('$')
  const parts = (end ? rule.slice(0, -1) : rule).split('*')
  if (!path.startsWith(parts[0])) return false
  let i = parts[0].length
  for (let k = 1; k < parts.length; k++) {
    const last = k === parts.length - 1
    if (last && end) return path.length - parts[k].length >= i && path.endsWith(parts[k])
    const at = path.indexOf(parts[k], i)
    if (at < 0) return false
    i = at + parts[k].length
  }
  return !end || i === path.length
}

/**
 * Which agent name, if any, the site bars from this URL: for each group that binds, the longest matching rule
 * wins, and allow wins a tie. When a group names one of AGENTS, the one for * no longer counts (RFC 9309, 2.2.1). Pure.
 * @param {Map<string, Rule[]>} groups @param {string} url @returns {string | null}
 */
export function barredFor(groups, url) {
  const u = new URL(url)
  const path = norm((u.pathname || '/') + u.search)
  let named = false
  for (const agent of [...AGENTS, '*']) {
    if (agent === '*' && named) break
    if (groups.has(agent)) named = true
    const hits = (groups.get(agent) ?? []).filter((r) => pathMatches(r.path, path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))
    if (hits.length && !hits[0].allow) return agent
  }
  return null
}

/**
 * Reads the site's robots.txt (its own host only, bounded).
 * @param {string} url any page of the site
 * @returns {Promise<{ groups: Map<string, Rule[]>, status: number }>} a missing file bars nothing; status 0 or
 *   5xx: it could not be read
 */
export async function readRobots(url) {
  const u = new URL(url)
  const h = u.hostname.toLowerCase()
  const net = fetchBounded({ domains: [], hosts: [h, h.startsWith('www.') ? h.slice(4) : 'www.' + h], typed: [h], secure: u.protocol === 'https:' })
  const r = await net.get(u.origin + '/robots.txt')
  const html = /^\s*<(!doctype|html)/i.test(r?.text ?? '')
  return { groups: r?.status === 200 && !html ? parseRobots(r.text) : new Map(), status: r?.status ?? 0 }
}

/** Could the file not be read? RFC 9309, 2.3.1.4: then the whole site counts as off limits. @param {number} status */
export const unread = (status) => status === 0 || status >= 500

const file = (/** @type {string} */ run) => join(run, 'robots.json')
/**
 * Keeps the answer in the run folder, so every later command (go, click, snap, pages) is held to it without asking
 * again. lifted: the user approved the whole site as theirs, or as agreed with its owner; pages: the single pages they approved.
 * @param {string} run @param {{ groups: Map<string, Rule[]>, status: number }} r @param {boolean} lifted @param {string[]} [pages]
 */
export const saveRobots = (run, r, lifted, pages = []) => writeFileSync(file(run), JSON.stringify({ status: r.status, lifted, pages, groups: [...r.groups] }))

/** @param {string} run @param {string} startUrl @returns {Promise<{ groups: Map<string, Rule[]>, status: number, lifted: boolean, pages: string[] }>} */
async function held(run, startUrl) {
  if (existsSync(file(run)))
    try {
      const o = JSON.parse(readFileSync(file(run), 'utf8'))
      if (Array.isArray(o.groups) && Number.isFinite(o.status)) return { groups: new Map(o.groups), status: o.status, lifted: o.lifted === true, pages: Array.isArray(o.pages) ? o.pages.map(String) : [] }
    } catch {}
  const r = await readRobots(startUrl)
  if (!unread(r.status)) saveRobots(run, r, false) // an unread file is asked for again next time
  return { ...r, lifted: false, pages: [] }
}

/**
 * What a website run is held to: a function that says why a URL may not be opened, or null.
 * @param {string} run @param {string} startUrl @returns {Promise<(url: string) => string | null>}
 */
export async function runBar(run, startUrl) {
  const r = await held(run, startUrl)
  return (url) => {
    if (r.lifted || !/^https?:/i.test(url) || r.pages.includes(pageKey(url))) return null
    return robotsBar(r, url)
  }
}
/** The user approved this one page. @param {string} run @param {string} startUrl @param {string} url */
export async function liftPage(run, startUrl, url) {
  const r = await held(run, startUrl)
  saveRobots(run, r, r.lifted, [...new Set([...r.pages, pageKey(url)])])
}

/**
 * For the commands without a run (M site, M shot, E classify): why this URL may not be read, or null.
 * @param {string} url
 */
export async function urlBar(url) {
  let u
  try { u = new URL(url.trim()) } catch { return null }
  return /^https?:$/.test(u.protocol) ? robotsBar(await readRobots(u.href), u.href) : null
}
/** A redirect may land on a page, or a site, that bars us: asked for once more, there. @param {string} typed @param {string} at */
export const landedBar = async (typed, at) => {
  try { if (new URL(typed.trim()).href.split('#')[0] === new URL(at).href.split('#')[0]) return null } catch { return null }
  return urlBar(at)
}

const OWNER = 'Tell the user, and suggest another source or their own screenshots. Only if they say the site is theirs, or that its owner agreed, may it be opened.'
/** The refusal line. @param {string} url @param {string} agent */
export const robotsRefusal = (url, agent) => `${quote(new URL(url).host, 100)} does not allow this: its robots.txt bars ${agent === '*' ? 'automated readers' : clean(agent, 40)} from ${quote(new URL(url).pathname, 120)}. Nothing of it was read or saved. ${OWNER}`
/** @param {string} url @param {number} status */
export const unreadRefusal = (url, status) => `${quote(new URL(url).host, 100)}: its robots.txt could not be read (${status || 'no answer'}), so whether it allows this is not known. Nothing was opened. Try once more later. ${OWNER}`
/** Why this page may not be opened, or null. @param {{ groups: Map<string, Rule[]>, status: number }} r @param {string} url */
export function robotsBar(r, url) {
  if (unread(r.status)) return unreadRefusal(url, r.status)
  const a = barredFor(r.groups, url)
  return a ? robotsRefusal(url, a) : null
}
