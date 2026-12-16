// @ts-check
// The in-page scripts, read from page/*.js. Each file's leading // comment lines are dropped, so the
// string handed to Runtime.evaluate (and inlined by pane-probes.src.mjs) is the script alone.
import { readFileSync } from 'node:fs'
import { BASE_SOURCE, WRITE_SOURCE } from './verbs.mjs'

/** @param {string} name file name in page/, without .js @returns {string} */
export const load = (name) =>
  readFileSync(new URL(`../page/${name}.js`, import.meta.url), 'utf8')
    .replace(/^(\/\/.*\n)+/, '')
    .trimEnd()

export const SETTLE = load('settle')
export const DIGEST = load('digest')
const CONSENT_FN = load('consent')
/** P2-5: the consent probe; hideOnly (a signed-in session) hides banners and never clicks. @param {boolean} [hideOnly] */
export const consent = (hideOnly = false) => `(${CONSENT_FN})(${hideOnly ? 'true' : 'false'})`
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
// U15b P3-5: the shared write-verb list goes into the page script
const CONTROLS_SRC = load('controls')
if (!CONTROLS_SRC.includes("/*WRITE_SOURCE*/ 'delete'")) throw new Error('page/controls.js lost its WRITE_SOURCE placeholder')
if (!CONTROLS_SRC.includes("/*BASE_SOURCE*/ 'delete'")) throw new Error('page/controls.js lost its BASE_SOURCE placeholder')
export const CONTROLS = CONTROLS_SRC.replace("/*WRITE_SOURCE*/ 'delete'", JSON.stringify(WRITE_SOURCE)).replace("/*BASE_SOURCE*/ 'delete'", JSON.stringify(BASE_SOURCE))

/**
 * One call into page/controls.js, as an expression for Runtime.evaluate. Arguments are JSON, and a
 * missing one is null (as the probes always received them).
 * @param {'loginState' | 'controls' | 'overlay' | 'refInfo' | 'focusContext' | 'styleOf' | 'sameSiteLinks' | 'hitCheck' | 'armClick' | 'clickGuard' | 'armType' | 'typeGuard'} name
 * @param {...unknown} args
 */
export const probe = (name, ...args) => `(${CONTROLS})(${[name, ...args].map((a) => JSON.stringify(a ?? null)).join(', ')})`
