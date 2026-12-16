// R-10 (U4, D6, D7): the digest's intended differences from loop 1, each asserted on its own.
// - On hidden-text.html, through `node explore.mjs snap`: hidden text is skipped, color() becomes
//   hex, transparent shadow layers are dropped, pills print as 9999px, a long transition list is cut
//   at a comma, ::after counts, the font stack is kept, @media root vars are labelled, var() values
//   are resolved, and the largest type style survives the 18-row cut.
// - On the old fixture (basic.html), the regenerated baselines differ from loop 1's (test/baseline/v1,
//   frozen at 434f3a6) only by those intended additions, so every other byte stays pinned
//   (split.test.mjs and walk.test.mjs pin the regenerated files to the live output).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { BASE, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { DATA_NOTE } = await import(new URL('../skills/deep-taste/lib/digest-format.mjs', import.meta.url).href)
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }

describe('hidden-text.html through explore.mjs snap', { skip: needsChrome }, () => {
  let server
  let d
  let md
  const run = join(tmp('dt-digest2-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/hidden-text.html', run], env)
    assert.equal(o.code, 0, o.err)
    const s = await explore(['snap', run, 'hidden'], env)
    assert.equal(s.code, 0, s.err)
    d = json(join(run, 'snaps', '01-hidden', 'digest.json'))
    md = readFileSync(join(run, 'snaps', '01-hidden', 'digest.md'), 'utf8')
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-10: sr-only, clip-path inset(50%) and off-viewport text are not type styles', () => {
    const samples = d.type.map((t) => t.sample)
    for (const s of ['Navigation Menu', 'Clipped away', 'Skip to content']) assert.ok(!samples.includes(s), s) // A-10: visually hidden text left out
    assert.ok(!d.type.some((t) => / · (21|26|27)px\//.test(t.value)), JSON.stringify(d.type)) // A-10: their sizes (h2 21px, 26px, 27px) never reach the scale
  })

  test('A-10: color(srgb …) and color(display-p3 …) fills become hex with alpha', () => {
    const fills = d.fill.map((f) => f.value)
    assert.ok(fills.includes('#5a43d6 @5%'), JSON.stringify(fills)) // A-10: color(srgb 0.352941 0.262745 0.839216 / 0.05)
    assert.ok(fills.includes('#ff0000'), JSON.stringify(fills)) // A-10: display-p3 red, clamped into sRGB
    assert.ok(!JSON.stringify(d).includes('color('), 'A-10: no color() string is left in the digest')
  })

  test('A-10: transparent and 0 0 0 0 shadow layers are stripped; an all-transparent shadow is no row', () => {
    assert.deepEqual(d.shadow.map((s) => s.value), ['rgb(235, 235, 235) 0px 0px 0px 1px, rgba(0, 0, 0, 0.08) 0px 4px 8px 0px']) // A-10: only the visible layers; .ghost adds nothing
  })

  test('A-10: pill radii (9999px and calc(infinity)) print as 9999px', () => {
    assert.deepEqual(d.radius.map((r) => r.value + ' ×' + r.weight), ['9999px ×2']) // A-10: both pills, one value
    assert.doesNotMatch(md, /e\+0\dpx/) // A-10: no 1.67772e+07px anywhere
  })

  test('A-10: a long transition list is cut at a comma, never mid-word', () => {
    const t = d.transitions.map((r) => r.value)
    assert.equal(t.length, 1, JSON.stringify(t))
    const props = t[0].slice(0, t[0].indexOf(', … '))
    assert.ok(props.length <= 120 && props.length > 60, props) // A-10: up to about 120 characters
    const all = ['color', 'background-color', 'border-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke', '--tw-gradient-from', '--tw-gradient-via', '--tw-gradient-to', 'opacity', 'box-shadow', 'transform']
    for (const p of props.split(', ')) assert.ok(all.includes(p), `A-10: "${p}" is a whole property name`)
    assert.match(t[0], /, … 0\.15s cubic-bezier\(0\.4, 0, 0\.2, 1\)$/) // A-10: the cut says so, duration and easing kept
  })

  test('A-10: the ::after underline of the selected tab is counted as a fill', () => {
    assert.ok(d.fill.some((f) => f.value === '#fd8c73'), JSON.stringify(d.fill)) // A-10: GitHub's underline tabs register
  })

  test('A-10 / D7: each type row keeps value (first family) and gains stack (the whole list)', () => {
    for (const t of d.type) {
      assert.ok(t.value.startsWith('Mona Sans · '), t.value) // D7: value unchanged, first family only
      assert.equal(t.stack, 'Mona Sans, Segoe UI Variable Text, sans-serif') // D7, A-10: the 3-family stack
    }
    assert.match(md, /## Font stacks[^\n]*\n- "Mona Sans, Segoe UI Variable Text, sans-serif"\n/) // A-10: digest.md shows it (P3 b: quoted, family names are free text)
  })

  test('A-10: root vars from @media carry the media text; a var() value shows what it resolves to', () => {
    assert.deepEqual(d.vars, ['--dur: .1s  [default, no @media]', '--ramp-blue: #0d99ff', '--brand: var(--ramp-blue) (= #0d99ff)', '--dur: 0s  [@media (prefers-reduced-motion: reduce)]']) // A-10; C7: the bare --dur, which also has an @media value, is labelled the default
  })

  test('A-10: the largest type style is kept past the 18-row cut', () => {
    assert.equal(d.type.length, 19) // A-10: 18 by weight, plus the largest
    assert.equal(d.type[18].value, 'Mona Sans · 28px/1.29 · 600 · ls 0 · div') // A-10: the 28px title, smallest by characters
    assert.equal(d.type[18].sample, 'Task title')
  })
})

describe('D6: regenerated baselines differ from loop 1 only as intended', () => {
  const v1 = (f) => readFileSync(join(BASE, 'v1', f), 'utf8')
  const now = (f) => readFileSync(join(BASE, f), 'utf8')
  /** Drops what U4/U5 add on purpose: type stacks, the icons summary, and the snap's new fields. */
  const strip = (d) => {
    for (const t of d.type) delete t.stack
    delete d.icons
    if (d.snap) for (const k of ['themeApplied', 'still']) delete d.snap[k]
    return d
  }
  const noStacks = (s) => s.replace(/\n## Font stacks[^\n]*\n(- [^\n]*\n)+\n/g, '')

  test('D6 / D7: M site digest.json of basic.html is loop 1\'s plus a stack on each type row', () => {
    const d = JSON.parse(now('digest.json'))
    assert.ok(d.type.every((t) => t.stack === 'Inter, system-ui, sans-serif')) // D7: the whole stack
    assert.deepEqual(strip(d), JSON.parse(v1('digest.json'))) // D6: every other value unchanged
  })

  test('D6: digest.md and site.out are loop 1\'s plus the Font stacks section', () => {
    assert.match(now('digest.md'), /## Font stacks[^\n]*\n- Inter, system-ui, sans-serif\n/) // D7
    assert.equal(noStacks(now('digest.md')), v1('digest.md')) // D6
    assert.equal(noStacks(now('site.out')), v1('site.out')) // D6
  })

  test('D6: explore snap output lists desktop-1.png (screen.png its alias) and the elements and icons files, otherwise loop 1\'s', () => {
    const out = now('walk-snap.out')
    assert.match(out, /\n<RUN>\/snaps\/01-home\/desktop-1\.png\n<RUN>\/snaps\/01-home\/screen\.png {2}\(a copy of desktop-1\.png\)\n/) // R-10: one naming scheme
    assert.match(out, /\nElements: <RUN>\/snaps\/01-home\/elements\.json \(3\) · icons: <RUN>\/snaps\/01-home\/icons\.json \(0\)\n$/) // R-06, R-07 (U5): the two new files
    assert.ok(out.startsWith(DATA_NOTE + '\n')) // S10: the snap's digest values print under the data line (batch-2 re-record)
    assert.equal(out.replace(DATA_NOTE + '\n', '').replace('<RUN>/snaps/01-home/desktop-1.png\n', '').replace('  (a copy of desktop-1.png)', '').replace(/Elements: [^\n]*\n$/, ''), v1('walk-snap.out')) // D6
  })

  test('D6: explore snap digest.json of basic.html is loop 1\'s plus the intended fields', () => {
    assert.deepEqual(strip(JSON.parse(now('walk-digest.json'))), JSON.parse(v1('walk-digest.json'))) // D6
  })
})
