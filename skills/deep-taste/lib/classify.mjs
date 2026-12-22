// @ts-check
// E classify (R-01): is a link a marketing website, a product's sign-in or sign-up page, a signed-in
// product screen, or unknown? From URL signals and page signals (page/classify.js), each answer
// with its evidence, and for a website the product's sign-in or app URL found on it.
//
// The page is read in a throwaway headless Chrome (lib/chrome.mjs:withPage): a temp profile,
// deleted afterwards. Never a saved profile, never a visible window, so a sign-in page's password
// field is only seen, never shown to anyone or typed into.
//
// S16: classify never decides for the user on doubt. `unknown`, and `website` with an app or sign-in
// URL, return ask: true; SKILL.md then asks whether the user wants the website's look or the app's.
import { landedBar, urlBar } from './robots.mjs'
import { evaluate, go, sleep, withPage } from './chrome.mjs'
import { DATA_NOTE, clean, quote } from './digest-format.mjs'
import { sameSite } from './hosts.mjs'
import { load } from './page.mjs'

export const CLASSIFY = load('classify')

/**
 * @typedef {{ kind: string, text: string, href: string | null, rejected?: string }} Link rejected: a non-http(s) href page/classify.js dropped (T1)
 * @typedef {{ url: string, title: string, password: boolean, signinForm: boolean, signupForm: boolean, links: Link[], hero: boolean, pricing: boolean, marketingNav: number, footerLinks: number, sidebar: number, navSwitcher: boolean, appRoot: string }} PageSignals
 * @typedef {{ kind: 'website' | 'product-entry' | 'product' | 'unknown', evidence: string[], appUrl?: string, loginUrl?: string, ask: boolean }} Verdict
 */

const APP_HOST = /^(app|dashboard|console|my)\./i
const APP_PATH = /^\/(login|log-in|signin|sign-in|signup|sign-up|register|dashboard|workspace|app|projects)(\/|$)/i
const ENTRY_PATH = /^\/(login|log-in|signin|sign-in|signup|sign-up|register)(\/|$)/i
const MARKETING_PATH = /^\/(pricing|features|blog|customers)?\/?$/i

/**
 * What the URL alone says.
 * @param {string} url
 * @returns {{ app: string[], entry: boolean, marketing: string[] }}
 */
export function urlSignals(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return { app: [], entry: false, marketing: [] }
  }
  const app = []
  if (APP_HOST.test(u.hostname)) app.push(`app host ${u.hostname}`)
  const path = u.pathname.match(APP_PATH)
  if (path) app.push(`app path /${path[1]}`)
  const marketing = MARKETING_PATH.test(u.pathname) ? [`marketing path ${u.pathname}`] : []
  return { app, entry: ENTRY_PATH.test(u.pathname), marketing }
}

/** @param {string} u */
const same = (u) => {
  try {
    const x = new URL(u)
    return x.origin + x.pathname.replace(/\/$/, '') + x.search
  } catch {
    return u
  }
}

/**
 * The verdict from the requested URL and the page's signals (null: the page could not be read).
 * Pure, so E open can reuse it on its own tab.
 * @param {string} requested @param {PageSignals | null} page @returns {Verdict}
 */
export function decide(requested, page) {
  const evidence = []
  const req = urlSignals(requested)
  for (const s of req.app) evidence.push(`url: ${s}`)
  for (const s of req.marketing) evidence.push(`url: ${s}`)
  if (!page || !/^https?:/i.test(page.url ?? '')) return { kind: 'unknown', evidence: [...evidence, 'page: could not be loaded'], ask: true }
  const fin = urlSignals(page.url)
  const redirected = same(page.url) !== same(requested)
  if (redirected) {
    evidence.push(`redirect: ${clean(requested, 300)} → ${clean(page.url, 300)}`)
    for (const s of fin.app) evidence.push(`final url: ${s}`)
  }
  // T1: a link is followed only when it is http(s) and on the requested URL's registrable domain
  const offSite = (page.links ?? []).filter((l) => (l.href && !sameSite(requested, l.href)) || l.rejected).map((l) => ({ ...l, href: l.href || l.rejected || '' }))
  const links = (page.links ?? []).map((l) => (l.href && !sameSite(requested, l.href) ? { ...l, href: null } : l))
  const login = links.find((l) => l.kind === 'login' && l.href)
  const signup = links.find((l) => l.kind === 'signup' && l.href)
  const app = links.find((l) => l.kind === 'app' && l.href)
  if (page.password) evidence.push('page: password field')
  if (page.signinForm) evidence.push('page: sign-in form')
  if (page.signupForm) evidence.push('page: sign-up form')
  for (const l of links.slice(0, 6)) evidence.push(`page: ${quote(l.text, 60)} link${l.href ? ' → ' + quote(l.href, 300) : ''}`)
  for (const l of offSite.slice(0, 6)) evidence.push(`page: off-domain link, not followed: ${quote(l.text, 60)} → ${quote(l.href, 300)}`)
  if (page.hero) evidence.push('page: marketing hero (a large first-screen heading)')
  if (page.pricing) evidence.push('page: pricing')
  if (page.marketingNav >= 2) evidence.push(`page: marketing nav (${page.marketingNav} of pricing, features, customers, blog…)`)
  if (page.sidebar >= 8) evidence.push(`page: app shell, a sidebar with ${page.sidebar} items`)
  if (page.navSwitcher) evidence.push('page: app shell, navigation with a workspace switcher')
  if (page.appRoot) evidence.push(`page: app shell, app root ${clean(page.appRoot, 80)}`)

  const shell = page.sidebar >= 8 || page.navSwitcher || !!page.appRoot
  const marketing = page.hero || page.pricing || page.marketingNav >= 2 || (fin.marketing.length > 0 && !!(login || signup || app))
  // B7: product-entry needs a sign-in or sign-up form (a password, or an email field with a submit).
  // A marketing page (hero, pricing, marketing nav) with a sign-in link and an email sign-up box but
  // no password field is the website (github.com signed out), with its sign-in URL.
  const form = page.password || page.signinForm || page.signupForm
  const entry = (form && (page.password || !marketing)) || (fin.entry && !shell && !marketing)
  const loginUrl = login?.href ?? signup?.href ?? undefined
  // An app URL that redirected to a marketing page: the website, with the app URL kept (Notion #11)
  if (redirected && req.app.length && !fin.app.length && !entry && !shell) return { kind: 'website', evidence, appUrl: requested, ...(loginUrl ? { loginUrl } : {}), ask: true }
  if (entry) return { kind: 'product-entry', evidence, loginUrl: page.url, ask: false }
  if (shell) return { kind: 'product', evidence, ask: false }
  if (fin.app.length && !marketing) return { kind: 'product', evidence, ask: false }
  if (marketing || login || signup || app || offSite.length) {
    const appUrl = app?.href ?? undefined
    return { kind: 'website', evidence, ...(appUrl ? { appUrl } : {}), ...(loginUrl ? { loginUrl } : {}), ask: !!(appUrl || loginUrl || offSite.length) } // T1: an off-domain link keeps the question
  }
  return { kind: 'unknown', evidence, ask: true }
}

/** Waits until the DOM stops growing, at most ms. @param {import('./chrome.mjs').Send} send */
async function settled(send, ms = 6000) {
  let last = -1
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(300)) {
    const n = await evaluate(send, 'document.readyState === "complete" ? document.getElementsByTagName("*").length : -1').catch(() => -1)
    if (n > 0 && n === last) return
    last = n
  }
}

const SAY = {
  website: 'a marketing or public website',
  'product-entry': "the product's sign-in or sign-up page",
  product: 'a signed-in product screen or app',
  unknown: 'unsure',
}

/** E classify <url>: a readable summary, then the verdict as JSON. @param {string} url */
export async function classify(url) {
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  // A-09: a site that bars us is judged by its address alone
  const barred = await urlBar(url)
  const page = barred ? null : await withPage(async (send, events) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await go(send, events, url)
    await settled(send)
    if (await landedBar(url, await evaluate(send, 'location.href'))) return null
    return /** @type {PageSignals | null} */ (await evaluate(send, CLASSIFY).catch(() => null))
  })
  const v = decide(url, page)
  // T4: the tool's own lines first, then the data line, then everything read from the page, quoted
  const lines = [`${v.kind}: ${SAY[v.kind]} (${page ? 'read in a throwaway headless browser' : 'from the address alone, no page read'}).`]
  if (barred) lines.push(barred)
  if (v.ask) lines.push(v.kind === 'unknown' ? 'Ask the user (S16): is this the product itself, or its website? Never guess.' : `Ask the user (S16): "That's the product's website. Do you want the website's look, or the app's?"`)
  lines.push(DATA_NOTE, ...v.evidence.map((e) => `- ${e}`))
  if (v.loginUrl && v.kind === 'website') lines.push(`Sign-in: ${quote(v.loginUrl, 300)}`)
  if (v.appUrl) lines.push(`App: ${quote(v.appUrl, 300)}`)
  console.log(lines.join('\n') + '\n' + JSON.stringify(v, null, 2))
}
