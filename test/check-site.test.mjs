// loop 4 U9 (R-12, A-07, W7): `M check --run R` holds a website canvas to the site digest at six widths.
// The canvas is canvas-ok (known to pass) with website pieces added: section pieces (data-section), a
// page-type layout (data-page-type) and fluid type (data-text-role, --taste-text-*). The run is a temp
// folder with an app-digest.json whose `site` key is written here, and one snap whose type sample is the
// site's own text (W7). A product digest (no site key) never reaches any of this (R-14).
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { before, describe, test } from 'node:test'
import { FIX, SKILL, m, needsChrome, tmp } from './helpers.mjs'

const { runCopyGrams, siteWidthChecks } = await import(pathToFileURL(join(SKILL, 'lib', 'check.mjs')).href)
const { drawnAs, loadSite } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)

const section = (out, head) => (out.split(`\n${head}\n`)[1] ?? '').split('\n\n')[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))
const problems = (out) => section(out, 'Fix:')
const warnings = (out) => section(out, 'Look at:')

// the site as measured: a 1200px column inside 32px gutters; display text clamp(40px, 20px + 4vw, 96px); body 17px
const W = [375, 768, 1024, 1280, 1440, 1920]
const column = Object.fromEntries(W.map((w) => [w, Math.min(1200, w - 64)]))
const display = { 375: 40, 768: 50.72, 1024: 60.96, 1280: 71.2, 1440: 77.6, 1920: 96 }
const SITE = {
  origin: 'https://studio.test',
  source: 'nav-footer',
  widths: W,
  pageTypes: [{ type: 'home', sample: 'https://studio.test/', snap: '01-home' }, { type: 'pricing', sample: 'https://studio.test/pricing', snap: null }],
  sections: [
    { type: 'hero', count: 2, pages: 2, theme: { light: 2 }, contentWidth: 1200, contentWidths: column },
    { type: 'feature-grid', count: 2, pages: 1, theme: { light: 2 }, contentWidth: 1200, contentWidths: column },
    { type: 'footer', count: 2, pages: 2, theme: { dark: 2 }, contentWidth: 1200, contentWidths: column },
    { type: 'faq', count: 1, pages: 1, theme: { light: 1 }, contentWidth: 720, contentWidths: {} },
  ],
  fluid: {
    display: { sizes: display, fit: { value: 'clamp(40px, 20px + 4vw, 96px)' } },
    body: { sizes: Object.fromEntries(W.map((w) => [w, 17])), fit: { value: '17px' } },
  },
}
const SITE_TEXT = 'Every team ships faster when the whole site speaks with one clear voice'

/** A run folder: app-digest.json with the site key; with text, one snap whose type sample is the site's words. */
const makeRun = ({ text = true, site = SITE } = {}) => {
  const r = tmp('dt-site-run-')
  writeFileSync(join(r, 'app-digest.json'), JSON.stringify({ screens: [], site }))
  if (text) {
    mkdirSync(join(r, 'snaps', '01-home'), { recursive: true })
    writeFileSync(join(r, 'snaps', '01-home', 'digest.json'), JSON.stringify({ type: [{ value: 'Sans · 64px/1.00 · 500 · ls 0 · h1', weight: 40, sample: SITE_TEXT }] }))
    writeFileSync(join(r, 'snaps', '01-home', 'elements.json'), JSON.stringify([{ role: 'link', label: 'Pricing' }]))
  }
  return r
}

const piece = (id, name, body, css = '', attrs = '') => `
<template id="${id}" data-name="${name}" data-w="1440"${attrs}>
  <style>
    :host { display: block; background: var(--taste-ground); color: var(--taste-ink); font-family: var(--taste-sans); }
    section { padding: 96px 32px; }
    .wrap { max-width: 1200px; margin: 0 auto; }
    h1 { font-size: var(--taste-text-display); line-height: 1; letter-spacing: -0.03em; font-weight: 500; margin: 0 0 20px; }
    p { font-size: 17px; line-height: 26px; margin: 0; color: var(--taste-ink-soft); max-width: 40ch; }
    ${css}
  </style>
  ${body}
</template>`

const GOOD = {
  hero: piece('sec-hero', 'Section · hero', '<section data-section="hero"><div class="wrap" data-content><h1 data-text-role="display">Quiet tools for loud weeks</h1><p data-text-role="body">A planner for small studios, set in a calm column.</p></div></section>'),
  grid: piece('sec-features', 'Section · feature grid', '<section data-section="feature-grid"><div class="wrap grid" data-content><p>Plans that bend</p><p>Notes that stay</p><p>Weeks that end</p></div></section>', '.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }'),
  footer: piece('sec-footer', 'Section · footer', '<section data-section="footer"><div class="wrap" data-content><p>Studio planner · made somewhere quiet</p></div></section>', 'section { background: #111; } p { color: #d6d3d1; }'),
  layout: piece('layout-home', 'Layout · home', '<div class="band" data-block="hero" style="height:180px">hero · 640</div><div class="band" data-block="feature-grid" style="height:120px">feature grid · 480</div><div class="band dark" data-block="footer" style="height:80px">footer · 320</div>', '.band { display: flex; align-items: center; padding: 0 32px; border-bottom: 1px solid var(--taste-line); font-size: 13px; } .dark { background: #111; color: #d6d3d1; }', ' data-page-type="home"'),
}

/** canvas-ok plus the website pieces, the fluid token in :root, and a coverage.md. @returns {string} index.html */
const canvas = (pieces, { coverage = 'page-type pricing · skipped: one sample, never snapped\nsection faq · skipped: one item, no open state captured\n', token = '    --taste-text-display: clamp(40px, 20px + 4vw, 96px);\n' } = {}) => {
  const d = tmp('dt-site-canvas-')
  copyFileSync(join(FIX, 'canvas-ok', 'canvas.js'), join(d, 'canvas.js'))
  const html = readFileSync(join(FIX, 'canvas-ok', 'index.html'), 'utf8')
    .replace('    --taste-ease: cubic-bezier(.2,.8,.2,1);\n', `    --taste-ease: cubic-bezier(.2,.8,.2,1);\n${token}`)
    .replace('<script>\n  taste.setup', Object.values(pieces).join('\n') + '\n<script>\n  taste.setup')
  writeFileSync(join(d, 'index.html'), html)
  if (coverage) writeFileSync(join(d, 'coverage.md'), coverage)
  return join(d, 'index.html')
}

// check round 1: a website canvas has no Screens: line, and still gets the website budget (40 pieces); a section
// the digest typed wrongly (faq here) is drawn under the right type with a `drawn as` line in coverage.md
const small = (i) => `
<template id="el-${i}" data-name="Button · variant ${i}" data-w="360">
  <style>:host { display: grid; place-items: center; height: 100%; background: var(--taste-ground); } button { font: 500 14px/20px var(--taste-sans); padding: 8px 14px; border: 1px solid var(--taste-line); border-radius: 6px; background: transparent; color: var(--taste-ink); } button:focus-visible { outline: 2px solid var(--taste-ink); }</style>
  <button type="button">Variant ${i}</button>
</template>`
const MANY = {
  ...GOOD,
  pricing: piece('sec-pricing', 'Section · pricing', '<section data-section="pricing"><div class="wrap" data-content><p>Three plans, one quiet table</p></div></section>', '.wrap { max-width: 720px; }'),
  ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`el${i}`, small(i)])),
}
const MANY_COVERAGE = 'page-type pricing · skipped: one sample, never snapped\nsection faq · drawn as pricing: the digest\'s faq is the plan table\n'

describe('A-07: a website canvas held to the site digest at six widths', { skip: needsChrome }, () => {
  let good, bad, blind, many
  before(() => {
    good = m(['check', canvas(GOOD), tmp(), '--run', makeRun()])
    many = m(['check', canvas(MANY, { coverage: MANY_COVERAGE }), tmp(), '--run', makeRun()])
    bad = m(['check', canvas({
      hero: piece('sec-hero', 'Section · hero', `<section data-section="hero"><div class="wrap" data-content><h1 data-text-role="display">${SITE_TEXT}</h1><p data-text-role="body">A planner for small studios.</p></div></section>`, 'h1 { font-size: 48px; } .wrap { max-width: 1100px; }'),
      footer: piece('sec-footer', 'Section · footer', '<section data-section="footer"><div class="wrap" data-content><p>Studio planner · made somewhere quiet</p></div></section>'),
      banner: piece('sec-banner', 'Section · banner', '<section data-section="banner"><div class="wrap" data-content><p data-text-role="lede">A thin band of news</p></div></section>'),
      layout: GOOD.layout,
    }, { coverage: '', token: '' }), tmp(), '--run', makeRun()])
    blind = m(['check', canvas(GOOD), tmp(), '--run', makeRun({ text: false })])
  })

  test('R-12: the faithful website canvas passes: wide section pieces, coverage lines, the six-width pass', () => {
    assert.equal(good.code, 0, good.out + good.err) // R-12
    assert.match(good.out, /· 11 items\nHeld to .*app-digest\.json \(0 screens; the website part at 375, 768, 1024, 1280, 1440, 1920\)\.\n\nNo problems\./) // R-12: sections are pieces in a website canvas
    assert.ok(!warnings(good.out).some((w) => /data-section|data-text-role|data-page-type|Fluid role|copied-words/.test(w)), good.out) // R-12: nothing to look at from the site checks
  })

  test('A-07: a missing section piece, a page type with no layout, a fluid size off at some width, a swapped theme are reported', () => {
    assert.equal(bad.code, 1, bad.out + bad.err)
    const got = problems(bad.out)
    const want = [
      /^Section type feature-grid \(2 on 1 page\) has no piece and no coverage\.md line: draw it as a piece with data-section="feature-grid", or add “section feature-grid · skipped: <why>” to coverage\.md\.$/, // A-07: a missing section piece
      /^Section type faq \(1 on 1 page\) has no piece and no coverage\.md line/, // R-12: every section type found
      /^Page type pricing has no “Layout · pricing” piece and no coverage\.md line/, // R-12: every page type
      /^sec-hero: \[data-text-role=display\] is 48px at 375, measured 40; 48px at 768, measured 50\.72; .*48px at 1920, measured 96: size it with --taste-text-display/, // A-07: a fluid size off by more than 1px at some width
      /^sec-footer: \[data-section=footer\] is drawn light, but the site's footer sections are dark \(dark 2\)/, // A-07: a swapped section theme
      /^sec-hero: \[data-section=hero\] content is 1100 at 1280, measured 1200; 1100 at 1440, measured 1200; 1100 at 1920, measured 1200: draw the content column at the measured width, ±2px/, // R-12: content width at each width
      /^piece sec-hero shares a run of 13 words with the site's own text \(W7\)/, // W7: copied words
    ]
    for (const re of want) assert.ok(got.some((g) => re.test(g)), `missing ${re}\ngot:\n${got.join('\n')}`)
    assert.ok(!got.some((g) => /sec-hero: \[data-text-role=body\]/.test(g)), 'R-12: a size that matches at every width is not reported')
    assert.ok(!got.some((g) => /every team ships faster/i.test(g)), 'W7: the copied words are never echoed')
    const look = warnings(bad.out)
    assert.ok(look.some((w) => /^sec-banner: unknown data-section "banner": use one of the digest's section types \(hero, feature-grid, footer, faq\)\.$/.test(w)), look.join('\n')) // R-12: unknown values warn
    assert.ok(look.some((w) => /^sec-banner: unknown data-text-role "lede": use one of the digest's fluid roles \(display, body\)\.$/.test(w)), look.join('\n')) // R-12
    assert.ok(look.some((w) => /^Fluid role display \(40 \/ 50\.72 \/ 60\.96 \/ 71\.2 \/ 77\.6 \/ 96px across the widths\) has no --taste-text-display token: write it in :root as clamp\(40px, 20px \+ 4vw, 96px\)/.test(w)), look.join('\n')) // R-12: fluid roles need a token
    assert.ok(!look.some((w) => /Fluid role body/.test(w)), 'R-12: a fixed role needs no token')
  })

  test('check round 1: a website canvas with 17 pieces and no Screens: line gets the 40-piece budget; a drawn-as section is held to its digest type', () => {
    assert.equal(many.code, 0, many.out + many.err) // the website budget, not the 14 of one screen
    assert.match(many.out, /· 17 items\n/) // more than 14 pieces, no Screens: line
    assert.ok(!problems(many.out).some((p) => /items; make 6–/.test(p)), many.out)
    assert.ok(!problems(many.out).some((p) => /faq|pricing/.test(p)), many.out) // the drawn-as line covers faq; the pricing piece is held to faq's 720 at 1440
    assert.ok(!warnings(many.out).some((w) => /unknown data-section/.test(w)), many.out) // pricing is known through the drawn-as line
  })

  test('W7: with none of the site\'s text in the run, check says the copied-words check could not run', () => {
    assert.equal(blind.code, 0, blind.out + blind.err)
    assert.ok(warnings(blind.out).some((w) => /^The copied-words check \(W7\) could not run: the run holds none of the site's text/.test(w)), blind.out) // W7: never a silent pass
    assert.ok(!warnings(good.out).some((w) => /copied-words check/.test(w)), 'W7: it ran on the run with text')
  })
})

describe('R-12: siteWidthChecks on measures (no browser)', () => {
  const site = loadSite((() => { const r = makeRun({ text: false }); return join(r, 'app-digest.json') })())
  const pass = (width, pieces) => ({ width, pieces })
  test('R-12: within ±2px and ±1px passes; one width off is named with that width only', () => {
    const ok = W.map((w) => pass(w, [{ id: 'p', sections: [{ type: 'hero', contentWidth: column[w] + 2, marked: true, theme: 'light' }], roles: [{ role: 'display', size: display[w] + 1 }], pages: ['home'] }]))
    assert.deepEqual(siteWidthChecks(ok, site), { problems: [], warnings: [] }) // R-12: the tolerances hold
    const off = W.map((w) => pass(w, [{ id: 'p', sections: [{ type: 'hero', contentWidth: column[w], marked: false, theme: 'light' }], roles: [{ role: 'display', size: w === 768 ? 53 : display[w] }], pages: [] }]))
    assert.deepEqual(siteWidthChecks(off, site).problems, ['p: [data-text-role=display] is 53px at 768, measured 50.72: size it with --taste-text-display (the digest\'s fit), ±1px at every width.']) // A-07: one width off
  })
  test('R-12: a theme tie is not held; a width the digest has no value for is not held', () => {
    const tie = { ...SITE, sections: [{ type: 'hero', count: 2, pages: 2, theme: { light: 1, dark: 1 }, contentWidth: null, contentWidths: {} }] }
    const s = loadSite((() => { const r = makeRun({ text: false, site: tie }); return join(r, 'app-digest.json') })())
    assert.deepEqual(siteWidthChecks([pass(1440, [{ id: 'p', sections: [{ type: 'hero', contentWidth: 999, marked: true, theme: 'dark' }], roles: [], pages: [] }])], s), { problems: [], warnings: [] }) // R-12
  })
  test('check round 1: a `drawn as` line holds the piece drawn as <type> to the digest type\'s widths and theme', () => {
    const redrawn = drawnAs('- section faq · drawn as pricing: the digest\'s faq is the plan table\nsection hero · drawn as hero: same\nsection footer · drawn as cta-band:\n')
    assert.deepEqual([...redrawn], [['pricing', 'faq']]) // a line with no reason, or naming the same type, is not read
    const at1440 = (contentWidth, theme = 'light') => [pass(1440, [{ id: 'p', sections: [{ type: 'pricing', contentWidth, marked: true, theme }], roles: [], pages: [] }])]
    assert.deepEqual(siteWidthChecks(at1440(720), site, redrawn), { problems: [], warnings: [] }) // held to faq's 720 at 1440
    assert.deepEqual(siteWidthChecks(at1440(900), site, redrawn).problems, ['p: [data-section=pricing] content is 900 at 1440, measured 720: draw the content column at the measured width, ±2px, and mark it data-content.'])
    assert.match(siteWidthChecks(at1440(720, 'dark'), site, redrawn).problems[0], /drawn dark, but the site's faq sections are light/)
    assert.match(siteWidthChecks(at1440(720), site).warnings[0], /unknown data-section "pricing": use one of the digest's section types \(hero, feature-grid, footer, faq\)/) // without the line it is unknown
  })
  test('W7: runCopyGrams reads every snap\'s sweep.json copy grams and drops malformed ones', () => {
    const r = makeRun({ text: false })
    const g = '0123456789abcdef'
    for (const [d, sw] of [['01-home', { rich: { copyGrams: { v: 1, n: 8, salt: 's1', grams: [g, 'nothex', 'ABCDEF0123456789'] } } }], ['02-about', { rich: { copyGrams: { v: 2, n: 8, salt: 's2', grams: [g] } } }], ['03-faq', { rich: {} }]]) {
      mkdirSync(join(r, 'snaps', d), { recursive: true })
      writeFileSync(join(r, 'snaps', d, 'sweep.json'), JSON.stringify(sw))
    }
    assert.deepEqual(runCopyGrams(r), [{ salt: 's1', grams: [g] }]) // only v1, n 8, 16 lower-case hex
  })
  test('T6: in a product run snapped with --widths, a two-word name from the account is still a leak; in a website run it is not', { skip: needsChrome }, () => {
    const page = canvas({ ...GOOD, hero: GOOD.hero.replace('Quiet tools for loud weeks', 'Priya Raman') })
    for (const site of [false, true]) {
      const r = makeRun()
      writeFileSync(join(r, 'snaps', '01-home', 'elements.json'), JSON.stringify([{ role: 'link', label: 'Priya Raman' }]))
      writeFileSync(join(r, 'snaps.jsonl'), JSON.stringify({ index: 1, name: 'home', url: 'https://studio.test/', ...(site ? { site: true } : {}) }) + '\n')
      assert.equal(/A label from the user's account|One of the site's own labels/.test(m(['check', page, tmp(), '--run', r]).out), !site)
    }
  })

  test('R-14: a product digest has no site key, so loadSite gives null and no site check runs', () => {
    const r = tmp('dt-prod-')
    writeFileSync(join(r, 'app-digest.json'), readFileSync(join(FIX, 'app-digest-audit.json')))
    assert.equal(loadSite(join(r, 'app-digest.json')), null) // R-14
  })
})

test('A-09: a section is held to one measured section of its type, not to a median of unlike pages', () => {
  const run = tmp('dt-rows-')
  const rows = [{ widths: { 768: 736, 1440: 1200 }, count: 2, pages: ['home'] }, { widths: { 768: 768, 1440: 1440 }, count: 1, pages: ['work'] }]
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ site: { widths: [768, 1440], sections: [{ type: 'logos', count: 3, pages: 2, theme: { light: 3 }, contentWidth: 1200, contentWidths: { 768: 736, 1440: 1200 }, widthRows: rows }], pageTypes: [], fluid: {} } }))
  const site = loadSite(join(run, 'app-digest.json'))
  const draw = (a, b) => siteWidthChecks([[768, a], [1440, b]].map(([width, contentWidth]) => ({ width, pieces: [{ id: 'p', sections: [{ type: 'logos', contentWidth, marked: true, theme: 'light' }], roles: [], pages: [] }] })), site).problems
  assert.deepEqual(draw(736, 1200), [])
  assert.deepEqual(draw(768, 1440), [])
  assert.match(draw(741, 1210)[0], /741 at 768, measured 736; 1210 at 1440, measured 1200/) // the nearest section, not the commonest or the one met once
  assert.match(draw(763, 1430)[0], /763 at 768, measured 768; 1430 at 1440, measured 1440/)
  assert.match(draw(736, 1440)[0], /measured/) // a mix of two sections is a page the site does not have
})
