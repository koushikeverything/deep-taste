// R-05: the canvas's --taste-* values as DTCG 2025.10 tokens and a Tailwind v4 theme.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { before, test } from 'node:test'
import { FIX, ROOT, SKILL, json, m, tmp, track } from './helpers.mjs'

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
  const w = track(mkdtempSync(join(ROOT, '.tmp', 'tw-')))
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

// U12 (R-05): layered shadows as DTCG 2025.10 shadow tokens (designtokens.org/tr/2025.10/format/
// §Shadow, read 2026-12-14): $value an object or an array of objects with color, offsetX, offsetY,
// blur, spread and an optional inset.
const shadowCanvas = () =>
  canvas(`:root {
    --taste-ink: #111111;
    --taste-shadow-card: 0 1px 2px rgba(0, 0, 0, 0.08), inset 0 0 0 1px #e7e5e4;
    --taste-shadow-ring: 0 0 #0000, 0 0 0 0 rgba(0, 0, 0, 0), 0 0 0 1px rgb(0 0 0 / 8%);
    --taste-shadow-menu: rgba(0, 0, 0, 0.1) 0px 4px 12px 0px, rgba(0, 0, 0, 0.04) 0px 0px 0px 0.0625rem;
    --taste-shadow-glow: 0 0 1em var(--taste-ink);
  }
  @media (prefers-color-scheme: dark) { :root { --taste-shadow-card: 0 1px 2px rgba(0, 0, 0, 0.5), inset 0 0 0 1px #2a2a2a; } }`)
let sh
const shadows = () => {
  if (sh) return sh
  const d = shadowCanvas()
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 0, r.err)
  return (sh = { d, r, t: json(join(d, 'tokens.json')).taste })
}
const px = (value) => ({ value, unit: 'px' })
/** A DTCG 2025.10 shadow object: the five required members, dimensions in px or rem, inset boolean if present. */
const validShadow = (o) =>
  ['color', 'offsetX', 'offsetY', 'blur', 'spread'].every((k) => k in o) &&
  ['offsetX', 'offsetY', 'blur', 'spread'].every((k) => typeof o[k].value === 'number' && ['px', 'rem'].includes(o[k].unit)) &&
  ['srgb', 'oklch'].includes(o.color.colorSpace) && Array.isArray(o.color.components) &&
  (!('inset' in o) || typeof o.inset === 'boolean') &&
  Object.keys(o).every((k) => ['color', 'offsetX', 'offsetY', 'blur', 'spread', 'inset'].includes(k))

test('A-05: a two-layer shadow with an inset layer becomes a valid DTCG shadow array', () => {
  const { t } = shadows()
  assert.equal(t['shadow-card'].$type, 'shadow') // A-05: the DTCG shadow type
  assert.ok(Array.isArray(t['shadow-card'].$value) && t['shadow-card'].$value.length === 2) // A-05: layered → array, in order
  assert.ok(t['shadow-card'].$value.every(validShadow), JSON.stringify(t['shadow-card'])) // A-05: every object has DTCG's required members
  assert.deepEqual(t['shadow-card'].$value, [
    { color: { colorSpace: 'srgb', components: [0, 0, 0], hex: '#000000', alpha: 0.08 }, offsetX: px(0), offsetY: px(1), blur: px(2), spread: px(0) },
    { color: { colorSpace: 'srgb', components: [0.9059, 0.898, 0.8941], hex: '#e7e5e4' }, offsetX: px(0), offsetY: px(0), blur: px(0), spread: px(1), inset: true }, // A-05: the inset layer keeps inset: true
  ])
})

test('A-05: transparent 0 0 0 0 layers are dropped, and a single layer is an object, not an array', () => {
  const { t } = shadows()
  assert.deepEqual(t['shadow-ring'], { $type: 'shadow', $value: { color: { colorSpace: 'srgb', components: [0, 0, 0], hex: '#000000', alpha: 0.08 }, offsetX: px(0), offsetY: px(0), blur: px(0), spread: px(1) } }) // A-05
})

test('A-05: a computed-order shadow (colour first, rem lengths) types too', () => {
  const v = shadows().t['shadow-menu'].$value
  assert.ok(v.every(validShadow))
  assert.deepEqual(v[1].spread, { value: 0.0625, unit: 'rem' }) // A-05: rem kept as rem
})

test('F-05: a shadow DTCG cannot hold stays in the not-exported list, with the reason', () => {
  const { t, r } = shadows()
  assert.ok(!('shadow-glow' in t))
  assert.match(r.out, /- --taste-shadow-glow: 0 0 1em var\(--taste-ink\) — a shadow DTCG 2025\.10 cannot hold/) // F-05: as before, named
})

test('A-05: a dark shadow override goes to tokens.dark.json as a shadow array', () => {
  const d = json(join(shadows().d, 'tokens.dark.json')).taste
  assert.deepEqual(Object.keys(d), ['shadow-card'])
  assert.equal(d['shadow-card'].$type, 'shadow')
  assert.ok(d['shadow-card'].$value.length === 2 && d['shadow-card'].$value.every(validShadow))
  assert.equal(d['shadow-card'].$value[0].color.alpha, 0.5)
})

test('A-05: Tailwind gets --shadow-<name> in @theme inline, and a v4 build makes shadow-card from it', () => {
  const { d } = shadows()
  const css = readFileSync(join(d, 'tailwind.theme.css'), 'utf8')
  for (const l of ['--shadow-card: var(--taste-shadow-card);', '--shadow-ring: var(--taste-shadow-ring);', '--shadow-menu: var(--taste-shadow-menu);']) assert.ok(css.includes(l), l) // A-05
  assert.ok(!css.includes('--shadow-glow:'), 'an unexported value gets no theme variable')
  const cli = join(ROOT, 'node_modules', '.bin', 'tailwindcss')
  if (!existsSync(cli)) return assert.fail('Tailwind is a dev dependency: run npm install first')
  mkdirSync(join(ROOT, '.tmp'), { recursive: true })
  const w = track(mkdtempSync(join(ROOT, '.tmp', 'tw-')))
  copyFileSync(join(d, 'tailwind.theme.css'), join(w, 'tailwind.theme.css'))
  writeFileSync(join(w, 'page.html'), '<div class="shadow-card"></div>')
  writeFileSync(join(w, 'in.css'), '@import "tailwindcss";\n@import "./tailwind.theme.css";\n@source "./page.html";\n')
  const b = spawnSync(cli, ['-i', join(w, 'in.css'), '-o', join(w, 'out.css')], { cwd: w, encoding: 'utf8' })
  assert.equal(b.status, 0, b.stderr)
  assert.match(readFileSync(join(w, 'out.css'), 'utf8'), /\.shadow-card \{[^}]*var\(--taste-shadow-card\)/) // A-05: the utility follows the canvas variable
})

// loop 4 U9 (R-05, R-12): fluid type sizes. A website canvas writes --taste-text-<role>: clamp(…) from the
// digest's fit; tokens.json keeps the expression as a string dimension marked fluid under $extensions, and
// Tailwind gets it as is, in its font-size namespace (--text-<role>).
let fl
const fluid = () => {
  if (fl) return fl
  const d = canvas(':root { --taste-ink: #111111; --taste-text-display: clamp(40px, 1.2rem + 4.5vw, 96px); --taste-text-h2: min(4vw, 48px); --taste-text-body: 17px; --taste-text-lead: calc(1rem + 0.5vw); --taste-text-bad: clamp(1px, url(x.png), 2px) }')
  const r = m(['tokens', join(d, 'index.html')])
  assert.equal(r.code, 0, r.err)
  return (fl = { d, r, t: json(join(d, 'tokens.json')).taste, css: readFileSync(join(d, 'tailwind.theme.css'), 'utf8') })
}

test('R-05 R-12: a clamp(), min() or calc() --taste-text-* is a string dimension marked fluid', () => {
  const { t } = fluid()
  assert.deepEqual(t['text-display'], { $type: 'dimension', $value: 'clamp(40px, 1.2rem + 4.5vw, 96px)', $extensions: { 'dev.deep-taste': { fluid: true } } }) // R-05: kept as written
  assert.equal(t['text-h2'].$value, 'min(4vw, 48px)') // R-05: min() too
  assert.equal(t['text-lead'].$value, 'calc(1rem + 0.5vw)') // R-05: calc() too
  assert.deepEqual(t['text-body'], { $type: 'dimension', $value: { value: 17, unit: 'px' } }) // R-12: a fixed size stays a plain dimension, no extension
  assert.ok(!('text-bad' in t)) // S4: url() inside a clamp is refused before typing
})

test('R-12: Tailwind gets the fluid sizes as written, under --text-<role>, and a v4 build makes text-display from it', () => {
  const { d, css } = fluid()
  assert.match(css, /^ {2}--taste-text-display: clamp\(40px, 1\.2rem \+ 4\.5vw, 96px\);$/m) // R-12: passed through
  for (const l of ['--text-display: var(--taste-text-display);', '--text-h2: var(--taste-text-h2);', '--text-body: var(--taste-text-body);']) assert.ok(css.includes(l), l) // R-12
  const cli = join(ROOT, 'node_modules', '.bin', 'tailwindcss')
  if (!existsSync(cli)) return assert.fail('Tailwind is a dev dependency: run npm install first')
  mkdirSync(join(ROOT, '.tmp'), { recursive: true })
  const w = track(mkdtempSync(join(ROOT, '.tmp', 'tw-')))
  copyFileSync(join(d, 'tailwind.theme.css'), join(w, 'tailwind.theme.css'))
  writeFileSync(join(w, 'page.html'), '<h1 class="text-display"></h1>')
  writeFileSync(join(w, 'in.css'), '@import "tailwindcss";\n@import "./tailwind.theme.css";\n@source "./page.html";\n')
  const b = spawnSync(cli, ['-i', join(w, 'in.css'), '-o', join(w, 'out.css')], { cwd: w, encoding: 'utf8' })
  assert.equal(b.status, 0, b.stderr)
  assert.match(readFileSync(join(w, 'out.css'), 'utf8'), /\.text-display \{[^}]*font-size: var\(--taste-text-display\)/) // R-12: the utility follows the fluid variable
})
