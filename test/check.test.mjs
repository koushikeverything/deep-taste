// R-02: check passes a good canvas and lists exactly the expected problems on a bad one.
// R-12: and its false positives from the bench stay fixed.
import assert from 'node:assert/strict'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { FIX, SKILL, m, needsChrome, tmp } from './helpers.mjs'

const problems = (out) => (out.split('\nFix:\n')[1] ?? '').split('\n\n')[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))

test('R-02: canvas-ok has no problems and shoots all 7 pieces', { skip: needsChrome }, () => {
  const r = m(['check', join(FIX, 'canvas-ok', 'index.html'), tmp()])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /· 7 items\nMeasured audit skipped: no app-digest\.json beside the canvas\..*\n\nNo problems\./) // A-12: still clean with the new checks; the audit says how to turn it on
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

// R-12 (check part): the bench's false positives pass, and the remote font link warns. Each case is
// canvas-ok with pieces added, so everything else about it is known to pass.
const withPieces = (pieces, head = '') => {
  const d = tmp()
  copyFileSync(join(FIX, 'canvas-ok', 'canvas.js'), join(d, 'canvas.js'))
  const html = readFileSync(join(FIX, 'canvas-ok', 'index.html'), 'utf8').replace('<script src="canvas.js"></script>', head + '<script src="canvas.js"></script>').replace('<script>\n  taste.setup', pieces + '\n<script>\n  taste.setup')
  writeFileSync(join(d, 'index.html'), html)
  return join(d, 'index.html')
}
const lookAt = (out) => (out.split('\nLook at:\n')[1] ?? '').split('\n\n')[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))

test('A-12: content that fits its data-h frame is not called cut off; content that does not still is', { skip: needsChrome }, () => {
  const f = withPieces(`
<template id="fits-padded" data-name="Layout · a padded body one card tall" data-w="480" data-h="200">
  <style>
    :host { display: block; height: 100%; background: var(--taste-ground); color: var(--taste-ink); font: 13px/18px var(--taste-sans); overflow: hidden; }
    .top { height: 40px; padding: 0 16px; display: flex; align-items: center; }
    .body { display: flex; height: calc(100% - 40px); padding: 0 6px 6px; gap: 6px; }
    .card { flex: 1; background: #fff; border-radius: 12px; box-shadow: 0 0 0 1px var(--taste-line); padding: 12px; }
  </style>
  <div class="top">Header</div><div class="body"><div class="card">Card content</div></div>
</template>
<template id="fits-overflow" data-name="Layout · a size label below its selection" data-w="480" data-h="200">
  <style>
    :host { display: block; position: relative; height: 100%; background: var(--taste-ground); color: var(--taste-ink); font: 12px/16px var(--taste-sans); overflow: hidden; }
    .sel { position: absolute; left: 40px; top: 40px; width: 200px; height: 80px; outline: 1px solid var(--taste-ink); }
    .size { position: absolute; left: 50%; bottom: -24px; transform: translateX(-50%); background: var(--taste-ink); color: #fff; padding: 0 4px; white-space: nowrap; }
  </style>
  <div class="sel"><span class="size">200 × 80</span></div>
</template>
<template id="cut-real" data-name="Layout · a list taller than its frame" data-w="360" data-h="100">
  <style>
    :host { display: block; height: 100%; background: var(--taste-ground); color: var(--taste-ink); font: 13px/18px var(--taste-sans); }
    ul { margin: 0; padding: 16px 24px; }
  </style>
  <ul><li>One</li><li>Two</li><li>Three</li><li>Four</li><li>Five</li><li>Six</li><li>Seven</li><li>Eight</li></ul>
</template>`)
  const r = m(['check', f, tmp()])
  assert.equal(r.code, 0, r.out)
  const w = lookAt(r.out)
  assert.ok(!w.some((x) => /^fits-padded: .*cut off/.test(x)), w.join('\n')) // A-12: ClickUp #14 (a padded body past the frame, nothing painted there)
  assert.ok(!w.some((x) => /^fits-overflow: .*cut off/.test(x)), w.join('\n')) // A-12: Figma #13 (a child outside its own box, inside the frame)
  assert.ok(w.includes('cut-real: content is taller than data-h=100 and is cut off.'), w.join('\n')) // A-12: a real cut-off still warns
})

test('A-12: a system font (SFMono-Regular, Segoe UI, Consolas, ui-monospace) is not called unloaded', { skip: needsChrome }, () => {
  const f = withPieces(`
<template id="code" data-name="Code · the platform's mono and sans" data-w="420">
  <style>
    :host { display: block; background: var(--taste-ground); color: var(--taste-ink); padding: 24px; }
    pre { margin: 0; font: 13px/20px SFMono-Regular, Menlo, Consolas, monospace; white-space: pre; }
    p { margin: 8px 0 0; font: 13px/20px "Segoe UI", -apple-system, sans-serif; }
    .c { font: 13px/20px Consolas, monospace; } .u { font: 13px/20px ui-monospace, monospace; }
  </style>
  <pre>const week = plan()</pre><p>Body text in the platform sans.</p><p class="c">Consolas line</p><p class="u">ui-monospace line</p>
</template>`)
  const r = m(['check', f, tmp()])
  assert.equal(r.code, 0, r.out) // A-12: Notion #9
  assert.doesNotMatch(r.out, /Font not loaded/)
})

test('A-12: an inline SVG xmlns, or one inside a data: URI, is not a remote load', { skip: needsChrome }, () => {
  const f = withPieces(`
<template id="glyphs" data-name="Icons · inline SVG and a data-URI chevron" data-w="360">
  <style>
    :host { display: block; background: var(--taste-ground); color: var(--taste-ink); padding: 24px; }
    .chev { display: inline-block; width: 16px; height: 16px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 6l4 4 4-4' fill='none' stroke='%23111'/%3E%3C/svg%3E"); }
    .mask { display: inline-block; width: 16px; height: 16px; background: currentColor; -webkit-mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg>"); mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg>"); }
  </style>
  <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="16" height="16" viewBox="0 0 16 16"><defs><path id="bar" d="M2 8h12" stroke="currentColor"/></defs><use xlink:href="#bar"/></svg>
  <span class="chev"></span><span class="mask"></span>
</template>`)
  const r = m(['check', f, tmp()])
  assert.equal(r.code, 0, r.out)
  assert.ok(!lookAt(r.out).some((x) => /loads http/.test(x)), r.out) // A-12: Notion #13
})

test('A-12: a remote font stylesheet <link> warns, with the advice to run M fonts (and an unloaded web font still fails)', { skip: needsChrome }, () => {
  // https on 127.0.0.1's closed port 9: no real network, refused at once
  const f = withPieces(`
<template id="web-face" data-name="Specimen · a face that never loads" data-w="360">
  <style>:host { display: block; background: var(--taste-ground); color: var(--taste-ink); padding: 24px; font: 15px/22px "Nonexistent Face", serif; }</style>
  <p>Set in a web face.</p>
</template>`, '<link rel="preconnect" href="https://127.0.0.1:9">\n<link rel="stylesheet" href="https://127.0.0.1:9/css2?family=Nonexistent+Face">\n')
  const r = m(['check', f, tmp()])
  const w = lookAt(r.out)
  assert.ok(w.some((x) => /^Remote font file \(<link> https:\/\/127\.0\.0\.1:9\/css2\?family=Nonexistent\+Face\): .*Run `M fonts .*`/.test(x)), w.join('\n')) // A-12: GitHub #7
  assert.equal(w.filter((x) => x.startsWith('Remote font')).length, 1) // the preconnect hint is not a font file
  assert.equal(r.code, 1) // the font check itself still works on a real web face
  assert.match(r.out, /- Font not loaded, falling back: Nonexistent Face \(in web-face\)\./)
})

test('A-12: canvas-ok, whose Google Fonts <link> is commented out, gets no remote-font warning', async () => {
  const { canvasChecks } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const ok = readFileSync(join(FIX, 'canvas-ok', 'index.html'), 'utf8')
  assert.deepEqual(canvasChecks({ html: ok, dir: 'taste/x' }).warnings, []) // A-12: a link inside <!-- --> loads nothing
  const live = ok.replace('<!-- <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500&display=swap"> -->', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500&display=swap">')
  assert.match(canvasChecks({ html: live, dir: 'taste/x' }).warnings.join('\n'), /^Remote font file \(<link> https:\/\/fonts\.googleapis\.com\/css2\?family=Inter\+Tight.*Run `M fonts taste\/x`/) // A-12: fonts.googleapis.com
})

test('B6: a ≤ 150 ms colour/background/border/opacity/box-shadow transition without keyframes needs no reduced-motion rule; a longer or moving one still does', { skip: needsChrome }, () => {
  const piece = (id, css) => `
<template id="${id}" data-name="Buttons · ${id}" data-w="320" data-h="120">
  <style>
    :host { display: block; height: 100%; background: var(--taste-ground); color: var(--taste-ink); font: 13px/18px var(--taste-sans); padding: 16px; }
    button { font: inherit; padding: 6px 12px; border-radius: 6px; border: 1px solid var(--taste-line); background: var(--taste-ground); ${css} }
    button:focus-visible { outline: 2px solid var(--taste-ink); }
  </style>
  <button>Save</button>
</template>`
  const f = withPieces(
    piece('tint', 'transition: color 80ms, background-color 0.08s ease-out, border-color 80ms, box-shadow 120ms, opacity .1s;') +
      piece('tint-split', 'transition-property: background-color, color; transition-duration: 150ms;') +
      piece('slow', 'transition: background-color 200ms;') +
      piece('moves', 'transition: transform 100ms;') +
      piece('all', 'transition: all 80ms;'),
  )
  const r = m(['check', f, tmp()])
  const got = problems(r.out).filter((p) => /prefers-reduced-motion/.test(p))
  assert.deepEqual(got.map((p) => p.split(':')[0]).sort(), ['all', 'moves', 'slow']) // B6: tint and tint-split pass; slow, transform and all still need the rule
})

test('U9 Figma #17: Swaps may wrap, one line per swap; each line over 130 characters is a problem, the others are not', { skip: needsChrome }, () => {
  const ok = '- Figma Sans → Inter: the closest open grotesk; same x-height, slightly wider at 11/16'
  const long = '- Figma Mono → JetBrains Mono: ' + 'a mono with the same narrow zero and the same width at 11px, read from the code panels and the layer names'.padEnd(110, '.')
  const d = tmp()
  copyFileSync(join(FIX, 'canvas-ok', 'canvas.js'), join(d, 'canvas.js'))
  const html = readFileSync(join(FIX, 'canvas-ok', 'index.html'), 'utf8').replace('Swaps:    none', `Swaps:    ${ok}\n          ${long}\n          - Inter → Inter: kept as it is, open`)
  writeFileSync(join(d, 'index.html'), html)
  const r = m(['check', join(d, 'index.html'), tmp()])
  const got = problems(r.out)
  assert.equal(got.filter((p) => /^Swaps line longer than one line/.test(p)).length, 1, r.out) // only the long one
  assert.ok(got.some((p) => p.startsWith(`Swaps line longer than one line (${long.length} chars, keep ≤ 130; one line per swap): Figma Mono`)), r.out)
})

test('A-09: text at the frame edge is judged in the piece\'s own px: a wide piece shown small is fine, text at its edge is not', { skip: needsChrome }, () => {
  const piece = (id, pad) => `<template id="${id}" data-name="${id}" data-w="6000" data-h="300"><div style="padding:${pad}px;font-size:16px">A line of words</div></template>`
  const look = lookAt(m(['check', withPieces(piece('far', 28) + piece('near', 0)), tmp()]).out).filter((l) => l.includes('touches the frame edge'))
  assert.deepEqual(look.map((l) => l.split(':')[0]), ['near'], look.join('\n'))
})
