// @ts-check
// The in-page scripts, read from page/*.js. Each file's leading // comment lines are dropped, so the
// string handed to Runtime.evaluate (and inlined by pane-probes.src.mjs) is the script alone.
import { readFileSync } from 'node:fs'
import { WRITE_BASE_SOURCE, WRITE_SOURCE } from './verbs.mjs'

/** @param {string} name file name in page/, without .js @returns {string} */
export const load = (name) =>
  readFileSync(new URL(`../page/${name}.js`, import.meta.url), 'utf8')
    .replace(/^(\/\/.*\n)+/, '')
    .trimEnd()

const SETTLE_FN = load('settle')
export const SETTLE = `(${SETTLE_FN})()`
/** 1.4.3: the scroll alone, for a signed-in product */
export const SETTLE_ONCE = `(${SETTLE_FN})(false, true)`
/** 1.4.3: how many blocks of the page are still waiting to appear; nothing scrolls */
export const HIDDEN = `(${SETTLE_FN})(true)`
/** 1.4.5: a website's own scrolling window let grow to its content, and put back (page/unroll.js) */
const UNROLL_FN = load('unroll')
export const UNROLL = `(${UNROLL_FN})(false)`
export const ROLL_BACK = `(${UNROLL_FN})(true)`
export const DIGEST = load('digest')
/** 1.5.1: signs that the page moves (page/signs.js) */
export const SIGNS = `(${load('signs')})()`
const CONSENT_FN = load('consent')
/**
 * P2-5: the consent probe; hideOnly (a signed-in session) hides banners and never clicks. Loop 4 W4: with
 * measure, it returns { result, banner }: the banner's style, measured before the decline.
 * @param {boolean} [hideOnly] @param {boolean} [measure]
 */
export const consent = (hideOnly = false, measure = false) => `(${CONSENT_FN})(${hideOnly ? 'true' : 'false'}${measure ? ', true' : ''})`
export const CONSENT = consent(false)
export const CHECK = load('check')
export const GRID = load('grid')
export const TARGETS = load('targets')
export const PALETTE = load('palette')
export const GRIDIMAGE = load('gridimage')
export const CROP = load('crop')
export const PICK = load('pick')
export const ROOTVARS = load('rootvars')
export const FIELDS = load('fields')
// R-03: regions and bars, read-only (P7); added to digest.json as `regions` and `bars`
export const REGIONS = load('regions')
// loop 4 U2 (R-03, R-04, R-08): sections, hero, header and footer anatomy, read-only; lib/sections.mjs types them
const SECTIONS_FN = load('sections')
export const SECTIONS = `(${SECTIONS_FN})()`
/** 1.4.3: the menu that is open over the page (page/sections.js), or null */
export const MENU = `(${SECTIONS_FN})(true)`
// loop 4 U4 (R-05): text roles (display, h1–h3, body, eyebrow, prose roles), display details and text effects, read-only
export const TYPE = load('type')
// loop 4 U5 (R-06, R-07): surface effects and background art; media kinds, treatment, video, drawn heroes, logo walls. Read-only, no pixels
/** the shape of the web fonts in use (1.4.2) */
const FACES_FN = load('faces')
export const FACES = `(${FACES_FN})()`
/** 1.4.4: the same measures for faces a blank page has loaded @param {[string, number][]} at family and weight */
export const cutsOf = (at) => `(${FACES_FN})(${JSON.stringify({ at })})`
export const EFFECTS = load('effects')
export const MEDIA = load('media')
// loop 4 U7 (R-10, R-11): text blocks by role for lib/voice.mjs (untrusted page text: counted, never written), and quality inputs for lib/quality.mjs
export const COPY = load('copy')
export const QUALITY = load('quality')
// loop 4 U6 (R-09): website components at rest (pricing, FAQ, tabs, carousels, forms, language switcher, code tabs,
// changelog, blog and product cards). Read-only: boxes, styles and short labels (60 characters); nothing is pressed or submitted
export const COMPONENTS = load('components')
// U15b P3-5: the shared write-verb list goes into the page script
const CONTROLS_SRC = load('controls')
if (!CONTROLS_SRC.includes("/*WRITE_SOURCE*/ 'delete'")) throw new Error('page/controls.js lost its WRITE_SOURCE placeholder')
if (!CONTROLS_SRC.includes("/*WRITE_BASE*/ 'delete'")) throw new Error('page/controls.js lost its WRITE_BASE placeholder')
if (!CONTROLS_SRC.includes('const SITE = /*SITE*/ false')) throw new Error('page/controls.js lost its SITE placeholder')
export const CONTROLS = CONTROLS_SRC.replace("/*WRITE_SOURCE*/ 'delete'", JSON.stringify(WRITE_SOURCE)).replace("/*WRITE_BASE*/ 'delete'", JSON.stringify(WRITE_BASE_SOURCE))
// Loop 4 W3: the website run's copy, the only one where page/controls.js's periodToggle can pass
export const CONTROLS_SITE = CONTROLS.replace('const SITE = /*SITE*/ false', 'const SITE = /*SITE*/ true')

/**
 * Loop 4 W3: which copy probe() hands to the page. lib/session.mjs:withTab sets it from session.json
 * (`site`) for the length of one command and clears it after; nothing the page does reaches it.
 */
const ctx = { site: false }
/** @param {boolean} on */
export const setSiteMode = (on) => {
  ctx.site = !!on
}

/**
 * One call into page/controls.js, as an expression for Runtime.evaluate. Arguments are JSON, and a
 * missing one is null (as the probes always received them).
 * @param {'loginState' | 'controls' | 'overlay' | 'refInfo' | 'focusContext' | 'styleOf' | 'sameSiteLinks' | 'hitCheck' | 'armClick' | 'clickGuard' | 'armType' | 'typeGuard' | 'challengeState' | 'siteLinks'} name
 * @param {...unknown} args
 */
export const probe = (name, ...args) => `(${ctx.site ? CONTROLS_SITE : CONTROLS})(${[name, ...args].map((a) => JSON.stringify(a ?? null)).join(', ')})`
