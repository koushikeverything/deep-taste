// R-02: the palette of a generated image with known shares (60 / 30 / 10).
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { FIX, json, m, needsChrome, tmp } from './helpers.mjs'

test('R-02: palette.png gives #0b0b0c 60%, #3b82f6 30%, #f5f5f4 10%, and a grid.png', { skip: needsChrome }, () => {
  const out = join(tmp(), 'image')
  const r = m(['image', join(FIX, 'palette.png'), out])
  assert.equal(r.code, 0, r.err)
  const p = json(join(out, 'palette.json'))
  assert.deepEqual(p.palette.map((c) => [c.hex, c.share]), [['#0b0b0c', 60], ['#3b82f6', 30], ['#f5f5f4', 10]])
  assert.equal(p.dark, 60)
  assert.ok(existsSync(join(out, 'grid.png')))
})

test('R-02: pick returns the exact colour at a point', { skip: needsChrome }, () => {
  const r = m(['pick', join(FIX, 'palette.png'), '50,10', '50,95'])
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /50,10 {2}#0b0b0c/)
  assert.match(r.out, /50,95 {2}#f5f5f4/)
})
