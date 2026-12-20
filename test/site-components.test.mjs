// loop 4 U6 (R-09, A-05, A-06, W6): page/components.js on test/fixtures/web/components.html, read in a headless
// Chrome at 1440×900: pricing (plan cards, the highlighted plan, the Monthly / Yearly toggle), an FAQ with one
// item open, tabs, a code snippet with tabs, a scroll-snap carousel and its controls, a newsletter form and a
// search box, a language select, changelog entries, blog and product cards. The probe presses nothing and
// submits nothing (the fixture counts every click and submit); labels are capped at 60 characters.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { COMPONENTS } = await import(join(SKILL, 'lib', 'page.mjs'))

describe('page/components.js on the web fixtures (R-09)', { skip: needsChrome }, () => {
  let server
  const got = {}
  let writes = -1
  let html = ''
  before(async () => {
    server = await serve({ root: 'web' })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const f of ['components', 'home', 'shop']) {
        await go(send, events, `${server.url}/${f}.html`)
        await sleep(200)
        got[f] = await evaluate(send, COMPONENTS)
        if (f === 'components') {
          writes = await evaluate(send, 'window.__writes')
          html = await evaluate(send, 'document.documentElement.outerHTML')
        }
      }
    })
  })
  after(async () => server?.close())

  test('A-06 W6: nothing is clicked or submitted, nothing is written to the page', () => {
    assert.equal(writes, 0) // A-06: no click, no submit
    assert.ok(!server.hits.some((h) => /subscribe|search\?/.test(h)), server.hits.join(' ')) // A-06: no form request
    assert.doesNotMatch(html, /data-taste/) // read-only: no marks left
  })

  test('A-05 pricing: three plan cards, the middle one highlighted by fill, border, shadow and a badge; the period toggle', () => {
    const p = got.components.pricing
    assert.equal(p.plans, 3) // A-05
    assert.deepEqual(p.highlighted, { index: 1, how: ['fill', 'border', 'shadow', 'badge'] }) // A-05: the highlighted plan
    assert.deepEqual(p.cards.map((c) => [c.radius, c.fill, c.highlighted]), [[16, '#ffffff', false], [16, '#111827', true], [16, '#ffffff', false]])
    assert.deepEqual(p.toggle && [p.toggle.kind, p.toggle.options], ['buttons', ['Monthly', 'Yearly']]) // A-05: toggle present, never pressed
  })

  test('A-05 FAQ: four details, one open, with its open style; tabs: three, selected against rest', () => {
    const f = got.components.faq
    assert.deepEqual([f.count, f.kind, f.open, f.marker], [4, 'details', 1, 'marker']) // A-05
    assert.equal(f.item.divider, true)
    assert.equal(f.openItem.fill, '#f9fafb') // A-05: the open item's style
    assert.equal(got.components.tabs.length, 1) // the code tabs are not counted as tabs
    const t = got.components.tabs[0]
    assert.deepEqual([t.count, t.labels, t.orientation], [3, ['Overview', 'Timeline', 'Board'], 'horizontal']) // A-05
    assert.deepEqual([t.selected.border, t.selected.weight, t.rest.ink], ['bottom 2px #4f46e5', 600, '#6b7280'])
  })

  test('A-05 code with tabs, carousel with controls, forms measured, language select', () => {
    const c = got.components.code[0]
    assert.deepEqual([c.tabs, c.labels, c.fill, c.radius, c.copy], [2, ['npm', 'yarn'], '#0b1020', 12, true]) // A-05
    const r = got.components.carousels[0]
    assert.deepEqual([r.how, r.items, r.visible, r.snap, r.controls], ['scroll-snap', 5, 3, 'x mandatory', { prevNext: true, dots: 3 }]) // A-05: first frame, controls
    const forms = got.components.forms
    assert.deepEqual(forms.map((x) => x.kind), ['search', 'newsletter']) // A-05
    const n = forms[1]
    assert.deepEqual([n.fields[0].type, n.fields[0].height, n.fields[0].radius, n.button.label, n.button.fill, n.inline], ['email', 44, 8, 'Subscribe', '#4f46e5', true])
    assert.deepEqual(got.components.language && [got.components.language.kind, got.components.language.place, got.components.language.options], ['select', 'footer', 3]) // A-05
  })

  test('A-05 changelog entries and blog / product cards (ratio, radius, meta)', () => {
    assert.deepEqual(got.components.changelog && [got.components.changelog.entries, got.components.changelog.gap], [3, 40]) // A-05
    const b = got.components.cards.blog, p = got.components.cards.product
    assert.deepEqual([b.count, b.ratio, b.radius, b.meta.date, b.meta.tag, b.meta.price], [3, 1.78, 12, true, true, false]) // A-05
    assert.deepEqual([p.count, p.ratio, p.imageRadius, p.meta.price, p.meta.swatches], [4, 0.8, 8, true, 2]) // A-05
  })

  test('W6 labels are page text: one line, 60 characters at most', () => {
    const labels = JSON.stringify(got.components).match(/"label[s]?":(\[[^\]]*\]|"[^"]*")/g) ?? []
    for (const l of labels) for (const s of JSON.parse(l.slice(l.indexOf(':') + 1)).toString().split(',')) assert.ok(s.length <= 60 && !/\n/.test(s), l) // W6
  })

  test('A-05 the home fixture: pricing and FAQ found; the shop: product cards, no pricing', () => {
    assert.equal(got.home.pricing?.plans, 3) // A-05
    assert.equal(got.home.faq?.count, 4)
    assert.equal(got.shop.pricing, null)
    assert.ok(got.shop.cards.product.count >= 4) // A-05
  })
})
