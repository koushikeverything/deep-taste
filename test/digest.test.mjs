// R-02: the digest reports the values basic.html is built from. Specific values, not snapshots.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { FIX, fileUrl, json, m, needsChrome, tmp } from './helpers.mjs'

let d
before(() => {
  if (needsChrome) return
  const out = join(tmp(), 'site')
  const r = m(['site', fileUrl(join(FIX, 'basic.html')), out, '--themes', 'light'])
  if (r.code !== 0) {
    // --themes arrives in U6; until then run without it
    const r2 = m(['site', fileUrl(join(FIX, 'basic.html')), out])
    assert.equal(r2.code, 0, r2.err)
  }
  d = json(join(out, 'digest.json'))
})

test('R-02: body text style is Inter 15px/1.60 at 400, tracking -0.01em', { skip: needsChrome }, () => {
  assert.ok(d.type.some((t) => t.value.startsWith('Inter · 15px/1.60 · 400 · ls -0.010em')), JSON.stringify(d.type))
})
test('R-02: the heading is 500 at 44/46 (1.05), tracking -0.025em', { skip: needsChrome }, () => {
  assert.ok(d.type.some((t) => t.value === 'Inter · 44px/1.05 · 500 · ls -0.025em · h1'))
})
test('R-02: ground and ink', { skip: needsChrome }, () => {
  assert.equal(d.page.background, '#0b0b0c')
  assert.deepEqual(d.ink.map((i) => i.value).sort(), ['#0b0b0c', '#a1a1a1', '#ededed'])
})
test('R-02: radius 6px on the button, 10px on the panel; one hairline', { skip: needsChrome }, () => {
  assert.deepEqual(d.radius.map((r) => r.value + ' ' + r.sample), ['6px button', '10px div'])
  assert.deepEqual(d.lines.map((l) => l.value), ['1px #26262a'])
})
test('R-02: the button transition is background-color 120ms ease-out', { skip: needsChrome }, () => {
  assert.deepEqual(d.transitions.map((t) => t.value), ['background-color 0.12s ease-out'])
})
test('R-02: root variables are read from the stylesheet', { skip: needsChrome }, () => {
  assert.deepEqual(d.vars, ['--brand-ink: #ededed', '--brand-radius: 6px'])
})
