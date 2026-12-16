// A-01: the module split changes nothing the agent can see. Outputs are compared byte for byte with
// test/baseline/, which the unmodified measure.mjs wrote (two identical runs, 2026-12-09).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { BASE, FIX, ROOT, SKILL, M, m, needsChrome, tmp, fileUrl, unrendered } from './helpers.mjs'

const norm = (s, out) => s.split(out).join('<OUT>').split(ROOT).join('<ROOT>')
const base = (f) => readFileSync(join(BASE, f), 'utf8')
const hashes = Object.fromEntries(base('png.sha256').trim().split('\n').map((l) => l.split(/\s+/).reverse()))
const sizes = JSON.parse(base('png.sizes.json'))
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
// PNG width × height from the IHDR chunk
const size = (f) => { const b = readFileSync(f); return b.readUInt32BE(16) + '×' + b.readUInt32BE(20) }

test('A-01: measure.mjs still exports the 11 names explore.mjs and pane-probes.src.mjs import', async () => {
  const mod = await import(pathToFileURL(M).href)
  for (const n of ['findChrome', 'sleep', 'timeout', 'evaluate', 'screenshot', 'viewport', 'hoverShots', 'digestMarkdown', 'SETTLE', 'DIGEST', 'CONSENT']) assert.ok(n in mod, n)
  for (const n of ['SETTLE', 'DIGEST', 'CONSENT']) assert.equal(typeof mod[n], 'string', n)
})

test('A-01: explore.mjs loads and prints its usage', () => {
  const r = spawnSync(process.execPath, [join(SKILL, 'explore.mjs')], { encoding: 'utf8' })
  assert.match(r.stdout, /node explore\.mjs open <url> <run>/)
})

test('A-01: pane-probes.src.mjs regenerates pane-probes.js byte-identical', () => {
  const before = readFileSync(join(SKILL, 'pane-probes.js'))
  const r = spawnSync(process.execPath, [join(SKILL, 'pane-probes.src.mjs')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(readFileSync(join(SKILL, 'pane-probes.js')).equals(before))
})

test('A-01: site on basic.html — digest.json, digest.md, stdout and every PNG match the baseline', { skip: needsChrome }, () => {
  const out = join(tmp(), 'site')
  const r = m(['site', fileUrl(join(FIX, 'basic.html')), out, '--themes', 'light']) // the dark pass (U6) only adds output
  assert.equal(r.code, 0, r.err)
  // F1: compared without the machine-dependent rendered-font fields (the baselines predate them)
  assert.equal(unrendered(norm(readFileSync(join(out, 'digest.json'), 'utf8'), out)), base('digest.json'))
  assert.equal(unrendered(norm(readFileSync(join(out, 'digest.md'), 'utf8'), out)), base('digest.md'))
  assert.equal(unrendered(norm(r.out + r.err, out)), base('site.out'))
  // every PNG the original wrote is still written, byte for byte (state-*.png are new, from U7);
  // hover-1-hover.png only by size: its bytes vary between runs on identical code (baseline README)
  const bySize = ['site/hover-1-hover.png']
  for (const k of Object.keys(hashes).filter((k) => k.startsWith('site/'))) {
    if (bySize.includes(k)) assert.equal(size(join(out, k.slice(5))), sizes[k], k)
    else assert.equal(sha(join(out, k.slice(5))), hashes[k], k)
  }
})

test('A-01: image on palette.png — palette.json, stdout and grid.png match the baseline', { skip: needsChrome }, () => {
  const out = join(tmp(), 'image')
  const r = m(['image', join(FIX, 'palette.png'), out])
  assert.equal(r.code, 0, r.err)
  assert.equal(norm(readFileSync(join(out, 'palette.json'), 'utf8'), out), base('palette.json'))
  assert.equal(norm(r.out + r.err, out), base('image.out'))
  assert.equal(sha(join(out, 'grid.png')), hashes['image/grid.png'])
})

for (const [name, code] of [['ok', 0], ['bad', 1]]) {
  test(`A-01: check on canvas-${name} — same problems, warnings, exit code and piece shots`, { skip: needsChrome }, () => {
    const out = join(tmp(), name)
    const r = m(['check', join(FIX, `canvas-${name}`, 'index.html'), out])
    assert.equal(r.code, code)
    assert.equal(norm(r.out + r.err, out), base(`${name}.out`))
    // Piece shots with gradients and blur vary between runs of the UNMODIFIED code (observed
    // 2026-12-09: signature.png flips between two renders), so shots compare by name and size.
    const shots = readdirSync(out).filter((f) => f.endsWith('.png')).sort()
    assert.deepEqual(shots, Object.keys(hashes).filter((k) => k.startsWith(name + '/')).map((k) => k.slice(name.length + 1)).sort())
    for (const f of shots) assert.equal(size(join(out, f)), sizes[`${name}/` + f], f)
  })
}
