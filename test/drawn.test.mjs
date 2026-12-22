// 1.4.2 (A-09, second website run): icons named by the words around them came out wrong (a test tube for a video
// site, a "first page" arrow for "previous"), and one site's icons were all taken for its logo. The figure is now
// read off the icon's own shapes, the words are matched more carefully, and a logo must be named as one.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { matchLucide } = await import(join(SKILL, 'lib', 'glyphs.mjs'))
const ICONS = readFileSync(join(SKILL, 'page', 'icons.js'), 'utf8')

const line = (inner, vb = '0 0 24 24') => `<svg viewBox="${vb}" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">${inner}</svg>`
const solid = (d, vb = '0 0 24 24') => `<svg viewBox="${vb}" width="16" height="16" fill="currentColor"><path d="${d}"/></svg>`
/** [what it should be read as, its markup] */
const CASES = [
  ['chevron-right', line('<path d="m9 18 6-6-6-6"/>')],
  ['chevron-left', line('<path d="m15 18-6-6 6-6"/>')],
  ['chevron-down', line('<polyline points="6 9 12 15 18 9"/>')],
  ['arrow-right', line('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>')],
  ['arrow-up-right', line('<path d="M7 7h10v10"/><path d="M7 17 17 7"/>')],
  ['x', line('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>')],
  ['plus', solid('M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z')],
  ['check', line('<path d="M20 6 9 17l-5-5"/>')],
  ['menu', line('<path d="M4 6h16M4 12h16M4 18h16"/>')],
  ['chevron-right', line('<g transform="rotate(180 12 12)"><path d="m15 18-6-6 6-6"/></g>')], // a turned group
  ['chevron-right', '<svg width="20" height="20" style="stroke:#111;fill:none"><use href="#go"/></svg>'], // a sprite
  [undefined, line('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>')],
  [undefined, line('<circle cx="12" cy="12" r="9"/>')],
  [undefined, solid('M12 2 22 12 12 22 2 12z')], // a solid diamond is no arrow
  [undefined, solid('M4 4h16v16H4z')],
  [undefined, line('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>')],
]

describe('icons read off their shapes', { skip: needsChrome }, () => {
  let server, page
  const read = async (body) => {
    page = body
    let out
    await withPage(async (send, events) => { await viewport(send, 1440, 900); await go(send, events, server.url + '/p'); out = await evaluate(send, ICONS) })
    return out
  }
  before(async () => { server = await serve({ routes: { '/p': () => ({ body: `<!doctype html><title>Page</title><meta property="og:site_name" content="Acme">${page}` }) } }) })
  after(() => server.close())

  test('A-09: arrows, chevrons, crosses, ticks and the like are recognised, other icons are not', async () => {
    const r = await read('<svg style="display:none"><symbol id="go" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6" stroke-width="2"/></symbol></svg>' + CASES.map(([, m]) => `<p>${m}</p>`).join(''))
    assert.deepEqual(r.icons.map((i) => i.drawn), CASES.map(([n]) => n))
  })
  test('A-09: what is drawn keys the icon, not the words around it', async () => {
    const r = await read(`<button aria-label="Quick add wool shoe">${CASES[6][1]}</button><button aria-label="Quick add tree shoe">${CASES[6][1]}</button>`)
    assert.deepEqual(r.icons.map((i) => i.key), ['plus', 'plus'])
  })
  test('A-09: a page wrapper or a colour utility called brand makes nothing a logo; the marks that are logos still are', async () => {
    const icon = CASES[3][1]
    const r = await read(`<div class="brand-page" style="min-height:600px"><header><a href="/" aria-label="Go home">${icon}</a></header>
      <span class="text-brand-500">${icon}</span><a href="/blog" aria-label="acme.ventures (opens in a new link)">${icon}</a>
      <div class="siteLogo" style="width:80px">${icon}</div><a href="/x" aria-label="Acme logo">${icon}</a></div>`)
    assert.deepEqual(r.icons.map((i) => !!i.logo), [true, false, false, true, true])
  })
})

test('A-09: words: a company mark has no stand-in, common controls have theirs, one word of many is not enough', () => {
  const tags = Object.fromEntries(['x', 'plus', 'chevron-left', 'chevron-right', 'bookmark', 'save', 'log-in', 'test-tube', 'panel-top-close', 'chevron-first', 'signal', 'apple', 'message-circle', 'search'].map((n) => [n, []]))
  Object.assign(tags, { 'test-tube': ['tube', 'vial'], 'panel-top-close': ['close'], 'chevron-first': ['previous'], 'log-in': ['in', 'sign in'], 'printer-3d': ['3d printer', 'object model'], 'lasso-select': ['select', 'area'] })
  const pick = (s) => matchLucide(s.split(' '), tags)
  for (const [words, want] of [['you tube', null], ['youtube', null], ['apple', null], ['close', 'x'], ['previous product', 'chevron-left'], ['next', 'chevron-right'], ['save article', 'bookmark'], ['save', 'save'], ['login', 'log-in'], ['signals understand beta teams', null], ['search', 'search'], ['see models', null], ['select plan', null]]) assert.equal(pick(words), want, words)
})
