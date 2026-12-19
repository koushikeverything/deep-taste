// @ts-check
// Which host belongs to which site (S11, T1): the registrable domain of a host, and whether a URL is
// on an allowed domain. Pure, no imports: lib/docs.mjs, lib/classify.mjs and lib/session.mjs share it.

// Two-part public suffixes common enough to matter; anything else counts its last two labels.
const TWO_PART = new Set('co.uk org.uk ac.uk gov.uk me.uk ltd.uk plc.uk co.jp ne.jp or.jp ac.jp co.kr or.kr co.in net.in org.in com.au net.au org.au edu.au com.br net.br com.cn net.cn org.cn com.mx co.nz org.nz co.za com.sg com.tr com.tw com.hk co.il com.ar com.my co.id com.ph com.vn com.ua com.pl com.es com.co'.split(' '))

// S11: shared hosting suffixes, from the Public Suffix List's private section. Under one, every
// customer is its own registrable domain (acme.vercel.app), never the whole platform (vercel.app),
// so a link to attacker.vercel.app is another domain.
export const SHARED_SUFFIXES = new Set(
  ('vercel.app github.io netlify.app pages.dev notion.site herokuapp.com web.app firebaseapp.com azurewebsites.net cloudfront.net workers.dev fly.dev onrender.com webflow.io framer.website zendesk.com helpscoutdocs.com gitbook.io readme.io readthedocs.io ' +
    // P3 (g)
    'myshopify.com appspot.com blogspot.com wixsite.com azurestaticapps.net glitch.me surge.sh gitlab.io bitbucket.io framer.app carrd.co').split(' '),
)

/** P3 (g): shared hosting suffixes of three labels. */
export const THREE_PART = new Set(['s3.amazonaws.com'])

/**
 * The registrable domain (eTLD+1) of a host, by a simple rule: the last two labels, or three under
 * a known two-part suffix such as co.uk or a shared hosting suffix such as vercel.app (S11). An IP
 * address, localhost, a one-label host or a bare shared suffix is itself.
 * @param {string} host
 */
export function registrable(host) {
  const h = host.toLowerCase().replace(/\.$/, '')
  if (/^\d+(\.\d+){3}$/.test(h) || h.includes(':') || h.startsWith('[') || !h.includes('.')) return h
  const p = h.split('.')
  const two = p.slice(-2).join('.')
  const three = p.slice(-3).join('.')
  // P3 (g): a three-label shared suffix (s3.amazonaws.com): the customer is the fourth label from the end
  if (THREE_PART.has(three)) return p.length > 3 ? p.slice(-4).join('.') : h
  return p.slice(TWO_PART.has(two) || SHARED_SUFFIXES.has(two) ? -3 : -2).join('.')
}

/** @typedef {{ domains: string[], hosts: string[], secure?: boolean, typed?: string[] }} Allow secure: the user's URL was https, so nothing is fetched over http (S6); typed: the hosts the user typed (default: hosts), the only ones that may be or resolve to a private address (check round 1, W8) */

/**
 * S11: may this URL be fetched? http(s) only (https only when allow.secure, P3 f), and its host is
 * one of the allowed domains (or a subdomain of one), or exactly one of the hosts the user passed. Pure.
 * @param {string} url @param {Allow} allow
 */
export function allowedHost(url, allow) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
  if (allow.secure && u.protocol !== 'https:') return false // P3 (f): secure means https only, here too
  const h = u.hostname.toLowerCase()
  return allow.hosts.includes(h) || allow.domains.some((d) => h === d || h.endsWith('.' + d))
}

/**
 * T1: may a link found on a page be followed from the URL the user asked for? http(s) only (http only
 * when the request was http, for local fixtures), and on the same registrable domain. Pure.
 * @param {string} requested @param {string | null | undefined} href
 */
export function sameSite(requested, href) {
  if (!href) return false
  let r, h
  try {
    r = new URL(requested)
    h = new URL(href)
  } catch {
    return false
  }
  if (h.protocol !== 'https:' && !(h.protocol === 'http:' && r.protocol === 'http:')) return false
  return registrable(h.hostname) === registrable(r.hostname)
}


/**
 * P3 (e): a private, loopback or link-local host (localhost, 127/8, 10/8, 172.16/12, 192.168/16,
 * 169.254/16, 0.0.0.0, ::1, fc00::/7, fe80::/10, .local, .internal). Such a host is fetched only when
 * the user typed it. Pure.
 * @param {string} host a URL's hostname
 */
export function privateHost(host) {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '0.0.0.0') return true
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (v4) {
    const [a, b] = [+v4[1], +v4[2]]
    return a === 127 || a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  }
  if (h.includes(':')) return h === '::1' || h === '::' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || /^::ffff:(127|10|192\.168|169\.254)\./.test(h)
  return false
}
