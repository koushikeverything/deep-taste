// R-05: the canvas's --taste-* values as DTCG 2025.10 tokens and a Tailwind v4 theme.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { before, test } from 'node:test'
import { FIX, ROOT, SKILL, json, m, tmp } from './helpers.mjs'

let dir, run
before(() => {
  dir = join(tmp(), 'acme')
  mkdirSync(dir)
  copyFileSync(join(FIX, 'canvas-tokens', 'index.html'), join(dir, 'index.html'))
  // S3: CHROME_PATH pointing nowhere changes nothing: tokens never starts a browser
  run = m(['tokens', join(dir, 'index.html')], { env: { ...process.env, CHROME_PATH: '/nonexistent' } })
  assert.equal(run.code, 0, run.err)
})

const declared = () => [...readFileSync(join(FIX, 'canvas-tokens', 'index.html'), 'utf8').split('@media')[0].matchAll(/(--taste-[\w-]+)\s*:/g)].map((x) => x[1])

test('S4: writes exactly the four files beside the canvas, and nothing else', () => {
  assert.deepEqual(readdirSync(dir).sort(), ['index.html', 'tailwind.theme.css', 'taste.resolver.json', 'tokens.dark.json', 'tokens.json'])
})

test('A-05: tokens.json parses and every typeable --taste-* value appears exactly once', () => {
  const t = json(join(dir, 'tokens.json')).taste
  const names = declared().map((n) => n.slice('--taste-'.length)).filter((n) => n !== 'tracking')
  assert.deepEqual(Object.keys(t).sort(), [...new Set(names)].sort())
  assert.equal(names.length, new Set(names).size)
})

test('A-05: values follow DTCG 2025.10 shapes', () => {
  const t = json(join(dir, 'tokens.json')).taste
  assert.deepEqual(t.ink, { $type: 'color', $value: { colorSpace: 'srgb', components: [0.0667, 0.0667, 0.0667], hex: '#111111' } })
  assert.deepEqual(t['ink-soft'].$value.alpha, 0.6)
  assert.deepEqual(t.accent.$value, { colorSpace: 'oklch', components: [0.62, 0.19, 259] })
  assert.deepEqual(t.focus, { $type: 'color', $value: '{taste.accent}' })
  assert.deepEqual(t.sans, { $type: 'fontFamily', $value: ['Inter Tight', 'system-ui', 'sans-serif'] })
  assert.deepEqual(t.radius, { $type: 'dimension', $value: { value: 6, unit: 'px' } })
  assert.deepEqual(t['radius-lg'].$value, { value: 0.75, unit: 'rem' })
  assert.deepEqual(t.ease, { $type: 'cubicBezier', $value: [0.2, 0.8, 0.2, 1] })
  assert.deepEqual(t.fast, { $type: 'duration', $value: { value: 120, unit: 'ms' } })
  assert.deepEqual(t['weight-strong'], { $type: 'number', $value: 500 })
})

test('F-05 (amended): a value DTCG cannot type is left out and named, with the reason', () => {
  assert.ok(!('tracking' in json(join(dir, 'tokens.json')).taste))
  assert.match(run.out, /- --taste-tracking: -0\.01em — em lengths have no DTCG unit/)
})

test('A-05: dark values that change go to tokens.dark.json, tied together by a 2025.10 resolver', () => {
  const d = json(join(dir, 'tokens.dark.json')).taste
  assert.deepEqual(Object.keys(d).sort(), ['accent', 'ground', 'ink', 'line']) // --taste-radius is the same in dark: not repeated
  assert.deepEqual(d.line.$value, { colorSpace: 'srgb', components: [1, 1, 1], hex: '#ffffff', alpha: 0.08 })
  const r = json(join(dir, 'taste.resolver.json'))
  assert.equal(r.version, '2025.10')
  assert.deepEqual(r.modifiers.theme.contexts.dark, [{ $ref: 'tokens.dark.json' }])
  assert.equal(r.modifiers.theme.default, 'light')
  assert.deepEqual(r.resolutionOrder, [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/theme' }])
})

test('A-05: tailwind.theme.css has every --taste-* once in :root, the dark block, and @theme inline mappings', () => {
  const css = readFileSync(join(dir, 'tailwind.theme.css'), 'utf8')
  const root = css.split('@media')[0]
  for (const n of new Set(declared())) assert.equal(root.split(`${n}:`).length - 1, 1, n)
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{\n {2}:root \{\n {4}--taste-ground: #0b0b0c;/)
  for (const l of ['--color-ink: var(--taste-ink);', '--font-sans: var(--taste-sans);', '--radius-taste: var(--taste-radius);', '--ease-taste: var(--taste-ease);', '--font-weight-strong: var(--taste-weight-strong);']) assert.ok(css.includes(l), l)
})

test('A-05: a Tailwind v4 build using tailwind.theme.css succeeds and its utilities follow the variables', () => {
  const cli = join(ROOT, 'node_modules', '.bin', 'tailwindcss')
  if (!existsSync(cli)) return assert.fail('Tailwind is a dev dependency: run npm install first')
  mkdirSync(join(ROOT, '.tmp'), { recursive: true })
  const w = mkdtempSync(join(ROOT, '.tmp', 'tw-'))
  copyFileSync(join(dir, 'tailwind.theme.css'), join(w, 'tailwind.theme.css'))
  writeFileSync(join(w, 'page.html'), '<div class="bg-ground text-ink rounded-taste font-sans ease-taste font-strong border-line"></div>')
  writeFileSync(join(w, 'in.css'), '@import "tailwindcss";\n@import "./tailwind.theme.css";\n@source "./page.html";\n')
  const r = spawnSync(cli, ['-i', join(w, 'in.css'), '-o', join(w, 'out.css')], { cwd: w, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const out = readFileSync(join(w, 'out.css'), 'utf8')
  for (const rule of ['background-color: var(--taste-ground)', 'color: var(--taste-ink)', 'border-radius: var(--taste-radius)', 'font-family: var(--taste-sans)', 'font-weight: var(--taste-weight-strong)']) assert.ok(out.includes(rule), rule)
  assert.match(out, /@media \(prefers-color-scheme: dark\)[\s\S]*--taste-ink: #ededed/)
})

test('F-05: a canvas with no --taste-* values is refused with what was expected', () => {
  const d = tmp()
  writeFileSync(join(d, 'index.html'), '<!doctype html><head><style>:root { --canvas: #eee; }</style></head><body></body>')
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 1)
  assert.match(r.err, /No --taste-\* values in :root of .*; step 2 of SKILL\.md puts them there\./)
  assert.deepEqual(readdirSync(d), ['index.html'])
})

test('S3: lib/tokens.mjs cannot start a browser or reach the network', () => {
  const src = readFileSync(join(SKILL, 'lib', 'tokens.mjs'), 'utf8')
  const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((x) => x[1]).sort()
  assert.deepEqual(imports, ['node:fs', 'node:path'])
  assert.doesNotMatch(src, /\bfetch\(|withPage|child_process/)
})

const canvas = (css) => {
  const d = join(tmp(), 'c')
  mkdirSync(d)
  writeFileSync(join(d, 'index.html'), `<!doctype html><html><head><style>${css}</style></head><body></body></html>`)
  return d
}

test('F-05: an @import, @charset or @layer statement before :root does not hide its values', () => {
  const d = canvas('@charset "utf-8"; @import url("https://fonts.googleapis.com/css2?family=Inter"); @layer base, ui; :root { --taste-ink: #111111; --taste-radius: 6px }')
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(Object.keys(json(join(d, 'tokens.json')).taste).sort(), ['ink', 'radius'])
})

test('F-05: --taste-* values outside a top-level :root are named as misplaced, not as missing', () => {
  const d = canvas('@layer base { :root { --taste-ink: #111111 } }')
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 1)
  assert.match(r.err + r.out, /Found --taste-\* declarations .* but not in a top-level :root/)
})

test('S4: a value that could load or inject CSS (url(), at-rules, braces, backslashes) is refused and named', () => {
  const d = canvas(':root { --taste-ink: #111111; --taste-bg: url(https://evil.example/x.png); --taste-hack: red\;}')
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 0, r.err)
  assert.ok(!readFileSync(join(d, 'tailwind.theme.css'), 'utf8').includes('evil.example'))
  assert.ok(!JSON.stringify(json(join(d, 'tokens.json'))).includes('evil.example'))
  assert.match(r.out, /--taste-bg: url\(https:\/\/evil\.example\/x\.png\) — refused/)
})

test('S4: an output file that is a symbolic link is refused, and nothing is written through it', () => {
  const d = canvas(':root { --taste-ink: #111111 }')
  const outside = join(tmp(), 'outside.json')
  writeFileSync(outside, 'untouched')
  symlinkSync(outside, join(d, 'tokens.json'))
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 1)
  assert.match(r.err + r.out, /is a symbolic link; refusing to write through it/)
  assert.equal(readFileSync(outside, 'utf8'), 'untouched')
})

test('F-05 (amended): a colour keyword or a bare number under a font-ish name is left out, not typed as a font', async () => {
  const { typeOf } = await import(pathToFileURL(join(SKILL, 'lib', 'tokens.mjs')).href)
  for (const [n, v] of [['text', 'white'], ['body-muted', 'gray'], ['heading', '600']]) assert.ok('skip' in typeOf(n, v), `${n}: ${v}`)
  assert.deepEqual(typeOf('sans', 'Inter'), { $type: 'fontFamily', $value: 'Inter' })
  assert.deepEqual(typeOf('weight-strong', '600'), { $type: 'number', $value: 600 })
})
