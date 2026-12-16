// R-03: a dark theme is measured when the page has one, and nothing extra is written when it doesn't.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { BASE, FIX, ROOT, fileUrl, json, m, needsChrome, tmp, unrendered } from './helpers.mjs'

const runs = {}
before(() => {
  if (needsChrome) return
  for (const name of ['dark', 'basic']) {
    const out = join(tmp(), name)
    runs[name] = { ...m(['site', fileUrl(join(FIX, `${name}.html`)), out]), dir: out }
    assert.equal(runs[name].code, 0, runs[name].err)
  }
})

test('A-03: dark.html — digest.json stays light, digest.dark.json holds the dark values', { skip: needsChrome }, () => {
  const out = runs.dark.dir
  const light = json(join(out, 'digest.json')), dark = json(join(out, 'digest.dark.json'))
  assert.equal(light.page.background, '#fafaf9')
  assert.equal(dark.page.background, '#0b0b0c')
  assert.equal(light.ink[0].value, '#111111')
  assert.equal(dark.ink[0].value, '#ededed')
  assert.ok(dark.vars.includes('--accent: #3b82f6  [@media (prefers-color-scheme: dark)]')) // R-10 (U4): a root var from @media carries its media text
})

test('A-03: dark.html — digest.diff.md lists the variables and colours that change', { skip: needsChrome }, () => {
  const diff = readFileSync(join(runs.dark.dir, 'digest.diff.md'), 'utf8')
  for (const line of ['- --ground: #fafaf9 → #0b0b0c', '- --ink: #111111 → #ededed', '- --line: #e7e5e4 → #26262a', '- --accent: #2563eb → #3b82f6', '- #fafaf9 → #0b0b0c']) assert.ok(diff.includes(line), line + '\n' + diff)
  assert.ok(existsSync(join(runs.dark.dir, 'desktop-dark-1.png')))
  assert.ok(existsSync(join(runs.dark.dir, 'digest.dark.md')))
})

test('A-03 / F-02: basic.html (one theme) — the message is printed and no dark file is written', { skip: needsChrome }, () => {
  assert.match(runs.basic.out, /no dark theme detected/)
  assert.deepEqual(readdirSync(runs.basic.dir).filter((f) => /dark|diff/.test(f)), [])
})

test('F-07: --themes must include light; anything else is refused with the reason', () => {
  const r = m(['site', 'file:///nowhere.html', tmp(), '--themes', 'dark'])
  assert.equal(r.code, 1)
  assert.match(r.err, /--themes takes "light" or "light,dark"/)
})

test('R-03: --themes light skips the dark pass entirely', { skip: needsChrome }, () => {
  const out = join(tmp(), 'light-only')
  const r = m(['site', fileUrl(join(FIX, 'dark.html')), out, '--themes', 'light'])
  assert.equal(r.code, 0, r.err)
  assert.doesNotMatch(r.out, /no dark theme detected|Light → dark/)
  assert.deepEqual(readdirSync(out).filter((f) => /dark|diff/.test(f)), [])
})

test('A-01 / R-06: with the dark pass on (the default), digest.json is still byte-identical to the baseline', { skip: needsChrome }, () => {
  const got = unrendered(readFileSync(join(runs.basic.dir, 'digest.json'), 'utf8').split(ROOT).join('<ROOT>')) // F1: without rendered
  assert.equal(got, readFileSync(join(BASE, 'digest.json'), 'utf8'))
})
