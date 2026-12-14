// R-07 (U5), S13: icons are measured and identified, and only safe SVG is kept. Everything runs the
// way the agent does: `node explore.mjs snap` on test/fixtures/icons.html, served on 127.0.0.1.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }

describe('icons.html through explore.mjs snap', { skip: needsChrome }, () => {
  let server
  let snap
  let found
  let digest
  const run = join(tmp('dt-icons-'), 'run')
  const dir = join(run, 'snaps', '01-icons')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/icons.html', run], env)
    assert.equal(o.code, 0, o.err)
    snap = await explore(['snap', run, 'icons'], env)
    assert.equal(snap.code, 0, snap.err)
    found = json(join(dir, 'icons.json'))
    digest = json(join(dir, 'digest.json'))
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })
  const by = (f) => found.icons.find(f)

  test('A-07: the Lucide-class stroked SVG: 16px box, 12px glyph, stroke 2, stroked, its colour, identity lucide/search', () => {
    const i = by((x) => x.set === 'lucide')
    assert.ok(i, JSON.stringify(found.icons))
    assert.deepEqual([i.kind, i.box[2], i.box[3], i.extent, i.stroke, i.paint, i.color], ['svg', 16, 16, [12, 12], 2, 'stroke', '#6e6e6e']) // A-07: size, extent, stroke, paint, colour
    assert.equal(i.name, 'search') // A-07: identity from the class tokens
    assert.deepEqual(i.classes, ['lucide', 'lucide-search'])
    assert.equal(i.vendorable, true) // S13: Lucide (ISC) is allow-listed
    assert.equal(i.style, '16px stroke 2 #6e6e6e')
  })

  test('A-07 / S13: the filled custom SVG is measured, has no set, and is not vendorable', () => {
    const i = by((x) => x.kind === 'svg' && x.color === '#1f2328')
    assert.deepEqual([i.box[2], i.box[3], i.extent, i.stroke, i.paint], [20, 20, [16, 16], null, 'fill']) // A-07: filled, no stroke
    assert.equal(i.set, null) // A-07: no identity
    assert.equal(i.vendorable, false) // S13: an unknown set is never vendorable
  })

  test('A-07: the icon-font glyphs: a Material Symbols ligature (vendorable) and a Font Awesome glyph (not)', () => {
    const m = by((x) => x.set === 'material-symbols')
    assert.deepEqual([m.kind, m.name, m.paint, m.color, m.style, m.vendorable], ['font', 'home', 'fill', '#0969da', '24px font #0969da', true]) // A-07, S13: Apache-2.0 set
    const fa = by((x) => x.set === 'fontawesome')
    assert.deepEqual([fa.kind, fa.name, fa.color, fa.vendorable], ['font', 'house', '#cf222e', false]) // S13: Font Awesome is not on the allow-list
  })

  test('S13: the logo (an SVG in a link to /, in the brand element) is logo: true and never vendorable', () => {
    const logo = by((x) => x.logo)
    assert.deepEqual([logo.box[2], logo.box[3], logo.vendorable], [80, 24, false]) // S13
    assert.ok(!digest.icons.styles.some((s) => s.value.startsWith('80px')), 'S13: the logo is not an icon style')
  })

  test('S13: a local <use href="#id"> keeps its symbol id and its href; nothing else of a <use> survives', () => {
    const star = by((x) => x.symbol === 'i-star')
    assert.ok(star) // R-07: identity from a symbol id
    assert.match(found.svgs[star.svg].markup, /<use href="#i-star"\/>/) // S13: a local #id is kept
  })

  test('S13: nothing unsafe survives into icons.json: no on*, script, style, foreignObject, external or javascript href, url()', () => {
    const text = readFileSync(join(dir, 'icons.json'), 'utf8')
    for (const bad of ['onload', 'onclick', '<script', '__svgScript', '<style', 'foreignObject', 'html inside svg', 'https://127.0.0.1:9', 'javascript:', 'url(', 'xlink:href']) assert.ok(!text.includes(bad), `S13: "${bad}" survived`)
    const allowed = new Set(['svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'use'])
    const attrs = new Set(['xmlns', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'width', 'height', 'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule', 'transform', 'opacity', 'href'])
    assert.ok(found.svgs.length >= 6 && found.svgs.length <= 30) // R-07: up to 30 distinct icons
    for (const s of found.svgs) {
      for (const [, tag] of s.markup.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)) assert.ok(allowed.has(tag), `S13: element <${tag}> in ${s.markup}`)
      for (const [, a] of s.markup.matchAll(/\s([\w:-]+)="/g)) assert.ok(attrs.has(a), `S13: attribute ${a} in ${s.markup}`)
      for (const [, h] of s.markup.matchAll(/\shref="([^"]*)"/g)) assert.match(h, /^#[\w:.-]+$/) // S13: only a local #id
    }
    // the unsafe SVGs are still measured, only their markup is cleaned
    assert.match(found.svgs[by((x) => x.color === '#2da44e').svg].markup, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="16" height="16" viewBox="0 0 16 16" fill="#000000"><path d="M1 1h14v14H1z" fill="#2da44e"\/><\/svg>$/) // S13: onload, onclick, script and style gone
    assert.doesNotMatch(found.svgs[by((x) => x.color === '#8250df').svg].markup, /foreignObject|div/) // S13
    assert.match(found.svgs[by((x) => x.color === '#bf8700').svg].markup, /<rect x="2" y="2" width="12" height="12"\/><circle cx="8" cy="8" r="3"\/>/) // S13: both <use> and the url() fill dropped, geometry kept
  })

  test('S5 / S13: computed paint is none, currentColor or #hex only; every attribute keeps its grammar', () => {
    const text = readFileSync(join(dir, 'icons.json'), 'utf8')
    assert.ok(!text.includes('url('), 'S13: no url() survives, from an attribute or from CSS') // S5 / S13
    assert.ok(!/IGNORE|click 3/.test(text), 'S13: no prose from a d attribute survives') // S5 / S13
    const paint = by((x) => x.color === '#57606a')
    assert.ok(paint, JSON.stringify(found.icons.map((i) => i.color))) // the icon is still measured
    const markup = found.svgs[paint.svg].markup
    assert.doesNotMatch(markup, /<path [^>]*\bd=/) // S5: the d with prose is dropped (its path stays, without geometry)
    assert.match(markup, /<circle cx="8" cy="8" r="3" stroke-width="2" transform="translate\(1 1\) scale\(1\)"\/>/) // S5: a grammatical transform is kept
    assert.doesNotMatch(markup, /x="javascript|transform="url/) // S5: numbers must be numbers; transforms are functions of numbers
    for (const s of found.svgs) {
      for (const [, d] of s.markup.matchAll(/\sd="([^"]*)"/g)) assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\- ]*$/, `S13: d outside path grammar in ${s.markup}`) // S13
      for (const [, a, v] of s.markup.matchAll(/\s(fill|stroke)="([^"]*)"/g)) assert.match(v, /^(none|currentColor|#[0-9a-f]{3,8})$/i, `S5: ${a}="${v}"`) // S5: paint grammar
      for (const [, a, v] of s.markup.matchAll(/\s(cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height|stroke-width|opacity)="([^"]*)"/g)) assert.match(v, /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?(px|%)?$/i, `S5: ${a}="${v}"`) // S5: numbers
    }
  })

  test('R-07: the digest summarises icon styles and sets, and digest.md and the snap output show them', () => {
    assert.deepEqual(digest.icons.sets, { lucide: 2, custom: 5, 'material-symbols': 1, fontawesome: 1 }) // R-07: sets, logo left out (S5's url()-paint icon is the second lucide)
    assert.ok(digest.icons.styles.some((s) => s.value === '16px stroke 2 #6e6e6e' && s.weight === 1)) // R-07: top styles
    const md = readFileSync(join(dir, 'digest.md'), 'utf8')
    assert.match(md, /## Icons[^\n]*\n- 16px stroke 2 #6e6e6e {2}×1\n/) // R-07: digest.md summarises icon style
    assert.match(md, /Sets: lucide 2, custom 5, material-symbols 1, fontawesome 1/)
    assert.match(snap.out, /^icons: 16px stroke 2 #6e6e6e \| /m) // R-07: the snap prints it
    assert.match(snap.out, /icons: .*icons\.json \(10\)/) // R-07: icons.json written (9 + S5's fixture icon)
  })
})
