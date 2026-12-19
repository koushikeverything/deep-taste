// R-07b, A-08 (loop 3 U6): component kinds in elements.json (table, bar, code), through the real
// `explore.mjs snap`, and their screen counts in the app digest (merge.mjs:componentsOf).
import assert from 'node:assert/strict'
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

describe('components.html through explore.mjs snap', { skip: needsChrome }, () => {
  let server
  let els
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  const run = join(tmp('dt-components-'), 'run')
  before(async () => {
    server = await serve({ root: 'regions' })
    const o = await explore(['open', server.url + '/components.html', run], env)
    assert.equal(o.code, 0, o.err)
    const s = await explore(['snap', run, 'readme', '--still'], env)
    assert.equal(s.code, 0, s.err)
    els = json(join(run, 'snaps', '01-readme', 'elements.json'))
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })
  const comp = (k) => els.filter((e) => e.component === k)

  test('A-08 table: recorded with its header cells\' text-align', () => {
    const [t] = comp('table')
    assert.equal(t.kind, 'table')
    assert.equal(t.headAlign, 'center') // A-08: the centred table headers every side missed
    assert.deepEqual(t.headAligns, ['center', 'center', 'left'])
    assert.deepEqual([t.cols, t.rows], [3, 3])
  })

  test('A-08 bar: a segmented language bar, its segments and shares; a one-colour bar is not one', () => {
    const bars = comp('bar')
    assert.equal(bars.length, 1)
    assert.deepEqual(bars[0].box.slice(2), [296, 8])
    assert.deepEqual(bars[0].segments, [{ fill: '#3178c6', share: 0.7 }, { fill: '#f1e05a', share: 0.2 }, { fill: '#e34c26', share: 0.1 }])
  })

  test('R-07b code: a pre block with its fill and line count', () => {
    const [c] = comp('code')
    assert.equal(c.kind, 'code')
    assert.equal(c.fill, '#f6f8fa')
    assert.equal(c.radius, '6px')
    assert.equal(c.lines, 2)
  })

  test('R-09 components follow the content landmark; rows are still recorded', () => {
    assert.equal(els[0].kind, 'main')
    assert.deepEqual(els.slice(1, 4).map((e) => e.component).sort(), ['bar', 'code', 'table'])
    assert.ok(els.some((e) => e.kind === 'tr'))
  })

  test('R-07b merge: app-digest.json components and an app-digest.md line', async () => {
    const r = await explore(['merge', run])
    assert.equal(r.code, 0, r.err)
    const app = json(join(run, 'app-digest.json'))
    assert.deepEqual(app.components.map((c) => [c.kind, c.screens, c.N]), [['bar', 1, 1], ['code', 1, 1], ['table', 1, 1]])
    const md = readFileSync(join(run, 'app-digest.md'), 'utf8')
    assert.match(md, /^- table · 1 on 1\/1 screens · header cells center · 01-readme$/m)
    assert.match(md, /^- bar · 1 on 1\/1 screens · 8px tall · 3 segments · 01-readme$/m)
  })
})

test('R-07b componentsOf counts screens per kind; components are never shell', async () => {
  const run = join(tmp('dt-merge-comp-'), 'run')
  cpSync(join(FIX, 'run-merge', 'snaps'), join(run, 'snaps'), { recursive: true })
  const table = { role: 'table', kind: 'table', component: 'table', label: 'Name Size', box: [264, 200, 600, 120], headAlign: 'center', headAligns: ['center'], cols: 2, rows: 3, fill: null, radius: null }
  const bar = { role: null, kind: 'bar', component: 'bar', label: '', box: [1100, 400, 296, 8], segments: [{ fill: '#3178c6', share: 0.7 }, { fill: '#f1e05a', share: 0.3 }], fill: null, radius: '6px' }
  const add = { '01-inbox': [table, bar], '02-board': [table], '03-settings': [table], '04-inbox-dark': [{ ...table, headAlign: 'left' }] }
  for (const [d, list] of Object.entries(add)) {
    const f = join(run, 'snaps', d, 'elements.json')
    writeFileSync(f, JSON.stringify([...json(f), ...list]))
  }
  const r = await explore(['merge', run])
  assert.equal(r.code, 0, r.err)
  const app = json(join(run, 'app-digest.json'))
  const t = app.components.find((c) => c.kind === 'table')
  assert.deepEqual([t.screens, t.N, t.count, t.headAlign], [4, 5, 4, 'center'])
  assert.deepEqual(t.snaps, ['01-inbox', '02-board', '03-settings', '04-inbox-dark'])
  const b = app.components.find((c) => c.kind === 'bar')
  assert.deepEqual([b.screens, b.height, b.segments, b.radius], [1, 8, 2, 6 + 'px'])
  assert.ok(!app.shell.some((s) => s.kind === 'table')) // a table on 3 of 3 light screens is not shell
})
