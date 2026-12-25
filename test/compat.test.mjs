// R-06 / R-07: what must not change, and what the shipped folder may not contain.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { FIX, M, ROOT, SKILL, m, tmp } from './helpers.mjs'

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
const files = walk(SKILL)
const skillMd = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')

/** Every module specifier in a source: static import/export … from, bare import '…', dynamic import('…'), require('…'). @param {string} src */
const specifiers = (src) => [
  ...[...src.matchAll(/^\s*(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
  ...[...src.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
  ...[...src.matchAll(/\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g)].map((m) => m[1]),
  ...[...src.matchAll(/\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g)].map((m) => m[1]),
]

test('A-06 / S6: the shipped skill has no package.json and imports only node: built-ins or its own files', () => {
  assert.ok(!files.some((f) => /package(-lock)?\.json$|node_modules/.test(f)))
  let n = 0
  for (const f of files.filter((f) => /\.m?js$/.test(f))) {
    for (const spec of specifiers(readFileSync(f, 'utf8'))) {
      n++
      assert.ok(spec.startsWith('node:') || spec.startsWith('./') || spec.startsWith('../'), `S6: ${relative(ROOT, f)} imports ${spec}`) // S6: no package import, static or dynamic
      if (spec.startsWith('node:')) continue
      const to = resolve(dirname(f), spec)
      assert.ok(to.startsWith(SKILL + sep), `S6: ${relative(ROOT, f)} imports ${spec}, outside the skill folder`) // S6 / A-07: every relative import stays inside the folder
    }
  }
  assert.ok(n > 20, String(n)) // the scan sees the imports
  assert.deepEqual(specifiers("const a = await import('left-pad'); const b = require(\"x\")\nimport y from '../../z.mjs'"), ['../../z.mjs', 'left-pad', 'x']) // S6: the matcher catches dynamic import and require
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

test("A-13: the description is the design doc's verbatim, version 1.5.1, and every reference link resolves inside the folder", () => {
  const fm = skillMd.match(/^---\n([\s\S]*?)\n---/)[1]
  const line = fm.match(/^description: '[\s\S]*?'$/m)[0]
  // A-13: triggering is designed, not edited in build. The design doc lives only in the private
  // process repo; the public release leaves docs/ out, so there the comparison has nothing to read.
  // loop 5 U12: the description comes from the loop 5 design (its length is held by the R-06 test above)
  const designPath = join(ROOT, 'docs', 'design', '2026-12-24-loop5.md')
  if (existsSync(designPath)) assert.ok(readFileSync(designPath, 'utf8').includes(line), 'description differs from docs/design/2026-12-24-loop5.md') // A-13
  assert.match(fm, /version: "1\.5\.1"/) // A-13
  for (const doc of ['SKILL.md', join('references', 'walk.md'), join('references', 'website.md'), join('references', 'motion.md')]) {
    const src = readFileSync(join(SKILL, doc), 'utf8')
    assert.doesNotMatch(src, /\]\(\.\.\//, doc) // A-07: nothing outside the folder
    for (const [, href] of src.matchAll(/\]\(((?:references|page|canvas|lib)\/[^)#\s]+)\)/g)) assert.ok(existsSync(join(SKILL, href)), `${doc} → ${href}`) // A-07
    // A-07: every markdown link that is not http(s) or a #fragment is relative and resolves inside the folder
    for (const [, raw] of src.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      if (/^(https?:|mailto:|#)/i.test(raw)) continue
      const href = raw.replace(/#.*$/, '')
      assert.ok(!isAbsolute(href) && !/^[a-z]+:/i.test(href) && !href.startsWith('~'), `A-07: ${doc} links an absolute path: ${raw}`) // A-07
      const to = resolve(dirname(join(SKILL, doc)), href)
      assert.ok(to.startsWith(SKILL + sep) && existsSync(to), `A-07: ${doc} → ${raw}`) // A-07: inside the folder, and there
    }
  }
  assert.match(skillMd, /\]\(references\/walk\.md\)/) // A-13: the walk detail is one link away
  assert.match(skillMd, /\]\(references\/website\.md\)/) // R-12: the website canvas detail is one link away
})

test('A-03: printed and thrown messages use plain commands, never the E / R shorthand of SKILL.md', () => {
  let n = 0
  for (const f of files.filter((f) => /\.m?js$/.test(f) && !f.includes(`${sep}canvas${sep}`))) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return // comments may use the shorthand
        if (!/console\.(log|error|warn)|new Error|throw|['"`]/.test(line)) return
        n++
        assert.doesNotMatch(line, /\\?`E /, `A-03: ${relative(ROOT, f)}:${i + 1} says \`E …\``) // A-03: "docs <product-url> <run>", not "E docs"
        assert.doesNotMatch(line, / R\\?`/, `A-03: ${relative(ROOT, f)}:${i + 1} says … R\``) // A-03: "<run>", not R
      })
  }
  assert.ok(n > 100, String(n))
  const walkSrc = readFileSync(join(SKILL, 'lib', 'walk.mjs'), 'utf8')
  assert.match(walkSrc, /nothing to snap here\. Wait for the user to finish signing in, then run: login <run>/) // A-02: the identity-provider refusal names the next step
})

test('S3: walk.mjs and session.mjs never print a label, href or title without quote() or clean()', () => {
  for (const f of ['walk.mjs', 'session.mjs']) {
    const src = readFileSync(join(SKILL, 'lib', f), 'utf8')
    for (const [m] of src.matchAll(/\$\{[^{}]*\b(?:k|owner|f|fix|e|st|last|l|page)\.(?:label|href|title)\b[^{}]*\}/g)) assert.match(m, /\b(quote|clean|lab)\(/, `S3: ${f} interpolates ${m} unquoted`) // S3
    assert.doesNotMatch(src, /"\$\{k\.label\}"/, `S3: ${f}`) // S3: the old hand-quoted label
  }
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

test('F-08: a browser that dies at once fails with a message, not a hang', () => {
  const fake = join(tmp(), 'chrome')
  writeFileSync(fake, '#!/bin/sh\nexit 3\n')
  chmodSync(fake, 0o755)
  const t = Date.now()
  const r = m(['site', `file://${join(FIX, 'web', 'home.html')}`, join(tmp(), 'x'), '--themes', 'light'], { env: { ...process.env, CHROME_PATH: fake }, timeout: 60_000 })
  assert.equal(r.code, 1, r.err)
  assert.match(r.err + r.out, /Chrome at .* (exited|closed its DevTools pipe|did not answer)/)
  assert.ok(Date.now() - t < 40_000)
})

test('R-06: frontmatter declares what the skill needs (compatibility)', () => {
  assert.match(readFileSync(join(SKILL, 'SKILL.md'), 'utf8').split('---')[1], /^compatibility: '.*Node 18\+.*Chromium-based browser/m)
})

test('F-10: run through a symlinked skill folder (how ~/.claude/skills links to a clone), measure.mjs still runs', () => {
  const link = join(tmp(), 'deep-taste')
  symlinkSync(SKILL, link)
  const r = spawnSync(process.execPath, [join(link, 'measure.mjs')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /node measure\.mjs site <url> <dir>/)
})

test('T5: the built-in-browser opt-in is strict: only on the user\'s explicit ask, single screens, ground rules restated, nothing enforces them', () => {
  const walkMd = readFileSync(join(SKILL, 'references', 'walk.md'), 'utf8').replace(/\s+/g, ' ')
  const sk = skillMd.replace(/\s+/g, ' ')
  const pane = walkMd.slice(walkMd.indexOf("## Using an agent's built-in browser"))
  assert.match(pane, /Only when the user explicitly asks for it\. When `E` can't run, tell the user why and ask; never switch on your own\./) // T5
  assert.doesNotMatch(walkMd, /or when `E` can't run/) // T5: no automatic fallback
  assert.match(pane, /single screens only, never to walk the whole product/) // T5
  assert.match(pane, /read-only, the user signs in, never type credentials, never press a write control\. Nothing enforces them in that browser/) // T5: rules restated, and unenforced
  assert.match(pane, /ask the user before any click that could change something/) // T5
  assert.match(pane, /save it under `R`/) // T5: screenshots under R
  const without = sk.slice(sk.indexOf('## Without Chrome'), sk.indexOf('## The canvas'))
  assert.match(without, /Tell the user it can't run and ask\. Only if the user explicitly asks/) // T5
  assert.match(without, /single screens only/) // T5
  assert.match(without, /nothing enforces them in that browser, so ask before any click that could change something/) // T5
  assert.doesNotMatch(without, /walk the product with it the same way/) // T5
  assert.match(walkMd, /Never `go` or `open` the URL of a control `E` refused/) // T5 / S8, P2-2: open is guarded like go
})

test('loop 5 (R-01): the first step of the skill leads a question about motion to the recorder, and building with a taste names it', () => {
  const s = readFileSync(join(SKILL, 'SKILL.md'), 'utf8'), part = (/** @type {string} */ h) => s.slice(s.indexOf(h), s.indexOf('\n## ', s.indexOf(h) + 4))
  assert.match(part('## 0. '), /E motion R/); assert.match(part('## 1W. '), /recorded on websites only/); assert.match(part('## Building with a taste'), /motion\.js/)
})
