// R-02: check passes a good canvas and lists exactly the expected problems on a bad one.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { FIX, m, needsChrome, tmp } from './helpers.mjs'

const problems = (out) => (out.split('\nFix:\n')[1] ?? '').split('\n\n')[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))

test('R-02: canvas-ok has no problems and shoots all 7 pieces', { skip: needsChrome }, () => {
  const r = m(['check', join(FIX, 'canvas-ok', 'index.html'), tmp()])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /· 7 items\n\nNo problems\./)
})

test('R-02: canvas-bad fails with each expected problem', { skip: needsChrome }, () => {
  const want = JSON.parse(readFileSync(join(FIX, 'canvas-bad', 'expected.json'), 'utf8'))
  const r = m(['check', join(FIX, 'canvas-bad', 'index.html'), tmp()])
  assert.equal(r.code, want.exit)
  const got = problems(r.out)
  for (const p of want.problems) assert.ok(got.some((g) => g.includes(p)), `missing: ${p}\ngot:\n${got.join('\n')}`)
})

test('D5: a large line repeated across pieces is quoted as written ("sessions and settings")', { skip: needsChrome }, () => {
  const r = m(['check', join(FIX, 'canvas-bad', 'index.html'), tmp()])
  assert.ok(problems(r.out).some((g) => g.startsWith('“sessions and settings” is a large line in type-scale, signature')), r.out)
})
