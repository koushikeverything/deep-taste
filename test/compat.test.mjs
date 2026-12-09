// R-06 / R-07: what must not change, and what the shipped folder may not contain.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { M, ROOT, SKILL } from './helpers.mjs'

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
const files = walk(SKILL)
const skillMd = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')

test('A-06 / S6: the shipped skill has no package.json and imports only node: built-ins or its own files', () => {
  assert.ok(!files.some((f) => /package(-lock)?\.json$|node_modules/.test(f)))
  for (const f of files.filter((f) => /\.m?js$/.test(f))) {
    for (const [, spec] of readFileSync(f, 'utf8').matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)) {
      assert.ok(spec.startsWith('node:') || spec.startsWith('./') || spec.startsWith('../'), `${relative(ROOT, f)} imports ${spec}`)
    }
  }
})

test('A-06: every original command keeps its usage, unchanged apart from new optional flags', () => {
  const r = spawnSync(process.execPath, [M], { encoding: 'utf8' })
  for (const u of ['image <file> <dir>', 'grid <file> <out.png>', 'crop <file> x,y,w,h <out.png> [--zoom 4]', 'pick <file> x,y [x,y …]', 'check <index.html> [<dir>]', 'shot <url|file[?query]> <out.png> [--w 1440] [--h 900] [--full]']) assert.ok(r.stdout.includes(u), u)
  assert.match(r.stdout, /site <url> <dir>/)
})

test('A-06: canvas.js, the template contract, is untouched', () => {
  const h = createHash('sha256').update(readFileSync(join(SKILL, 'canvas', 'canvas.js'))).digest('hex')
  assert.equal(h, '35759c6b900507021b887378082907c8a26b688e304df74776ad770574a80278')
})

test('A-07: SKILL.md links nothing outside its folder', () => {
  assert.doesNotMatch(skillMd, /\]\(\.\.\//)
})

test('R-06: SKILL.md stays under 500 lines', () => {
  assert.ok(skillMd.split('\n').length < 500, String(skillMd.split('\n').length))
})

test('R-06: frontmatter is portable-tier only, and name equals the folder', () => {
  const fm = skillMd.match(/^---\n([\s\S]*?)\n---/)[1]
  const keys = [...fm.matchAll(/^([a-z_-]+):/gm)].map((k) => k[1])
  for (const k of keys) assert.ok(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'].includes(k), k)
  assert.match(fm, /^name: deep-taste$/m)
  const desc = fm.match(/^description: '([\s\S]*?)'$/m)[1].replace(/''/g, "'")
  assert.ok(desc.length <= 1024, String(desc.length))
})

test('A-02: with no Chrome, Chrome tests are skipped, never failed', () => {
  const env = { ...process.env, DEEP_TASTE_TEST_NO_CHROME: '1' }
  delete env.NODE_TEST_CONTEXT // a child of the runner would otherwise report to it instead of printing
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', join(ROOT, 'test', 'image.test.mjs')], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /ℹ skipped 2/)
  assert.match(r.stdout, /ℹ fail 0/)
  assert.match(r.stdout, /No Chrome, Chromium, Edge or Brave found/)
})
