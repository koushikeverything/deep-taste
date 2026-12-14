// R-09 / S12: `M fonts <taste/slug>` ships open-licence fonts beside the canvas, against a local
// stand-in for Fontsource (test/server.mjs). No real network: DEEP_TASTE_FONTSOURCE_BASE points both
// bases at the fixture server, and the code refuses every other host.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, test } from 'node:test'
import { FIX, M, SKILL, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const WOFF2 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(60, 7)])
const VF = '/fontsource/fonts/inter:vf@5.3.2/latin-wght-normal.woff2'
let server

/** The fixture's Fontsource: Inter is OFL and variable; Söhne does not exist. */
const routes = (over = {}) => ({
  '/api/v1/fonts/inter': () => ({ type: 'application/json', body: JSON.stringify({ id: 'inter', family: 'Inter', subsets: ['latin'], weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], styles: ['normal'], defSubset: 'latin', variable: true, license: 'OFL-1.1', type: 'google', version: 'v21', source: 'https://github.com/google/fonts', npmVersion: '5.3.2', variants: {} }) }),
  '/api/v1/fonts/sohne': () => ({ status: 404, type: 'application/json', body: JSON.stringify({ status: 404, error: 'Not Found. Font does not exist.' }) }),
  [VF]: () => ({ type: 'font/woff2', body: WOFF2 }),
  ...over,
})

before(async () => {
  server = await serve({ routes: routes() })
})
after(() => server.close())

/** Runs `node measure.mjs fonts …` without blocking this process, so the fixture server answers. */
const fonts = (dir, env = {}, extra = []) =>
  new Promise((ok) => {
    const p = spawn(process.execPath, [M, 'fonts', dir, ...extra], { env: { ...process.env, DEEP_TASTE_FONTSOURCE_BASE: server.url, ...env } })
    let out = '', err = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    p.on('close', (code) => ok({ code, out, err }))
  })

const canvas = () => {
  const d = join(tmp(), 'fixture')
  mkdirSync(d)
  copyFileSync(join(FIX, 'canvas-fonts', 'index.html'), join(d, 'index.html'))
  return d
}

let ran
const firstRun = async () => {
  if (ran) return ran
  server.routes = routes()
  server.hits.length = 0
  const dir = canvas()
  const r = await fonts(dir)
  ran = { dir, r, hits: [...server.hits], html: readFileSync(join(dir, 'index.html'), 'utf8') }
  return ran
}

test('A-09: an OFL family is downloaded into fonts/ with its licence note', async () => {
  const { dir, r } = await firstRun()
  assert.equal(r.code, 0, r.out + r.err)
  assert.deepEqual(readdirSync(join(dir, 'fonts')).sort(), ['LICENSE-inter.txt', 'inter-latin-wght-normal.woff2']) // A-09 / S12: only the font and its licence, only in fonts/
  assert.ok(readFileSync(join(dir, 'fonts', 'inter-latin-wght-normal.woff2')).equals(WOFF2)) // A-09: the variable latin woff2, byte for byte
  const lic = readFileSync(join(dir, 'fonts', 'LICENSE-inter.txt'), 'utf8')
  assert.match(lic, /^Inter: OFL-1\.1\n/) // A-09: the licence, named
  assert.match(lic, /Source: https:\/\/github\.com\/google\/fonts/)
  assert.match(r.out, /Inter Variable \/ Inter: OFL-1\.1; fonts\/inter-latin-wght-normal\.woff2/)
})

test('A-09: the canvas gets a local @font-face before its :root, and the Google Fonts <link> goes', async () => {
  const { html, r } = await firstRun()
  const block = html.match(/<style data-taste-fonts>[\s\S]*?<\/style>/)?.[0] ?? ''
  for (const name of ['Inter Variable', 'Inter']) assert.ok(block.includes(`@font-face { font-family: "${name}"; src: url("fonts/inter-latin-wght-normal.woff2") format("woff2"); font-weight: 100 900;`), name) // A-09: wired to the local file, under every name the canvas uses
  assert.ok(html.indexOf('<style data-taste-fonts>') < html.indexOf('--taste-sans'), 'the @font-face block comes before the :root values') // R-09
  assert.doesNotMatch(html, /fonts\.googleapis\.com/) // R-09: the stylesheet link and its preconnect are gone
  assert.match(r.out, /Google Fonts <link> removed for Inter/)
})

test('A-09: a proprietary family is not downloaded, and its substitute goes on the Swaps: line', async () => {
  const { dir, r, hits, html } = await firstRun()
  assert.ok(hits.includes('/api/v1/fonts/sohne'), hits.join('\n')) // the licence was looked up
  assert.ok(!hits.some((h) => h.startsWith('/fontsource/') && /sohne/.test(h)), hits.join('\n')) // A-09: never downloaded
  assert.ok(!readdirSync(join(dir, 'fonts')).some((f) => /sohne/i.test(f)))
  assert.match(r.out, /Söhne: not on Fontsource: proprietary or unknown; not downloaded\. Open substitute: Inter Tight\./) // A-09: the substitute note
  assert.match(html, /\nSwaps: {4}Söhne → Inter Tight: Söhne is not open-licensed, so it is not shipped\n/) // A-09: written into the header, replacing "none"
})

test('A-09: -apple-system and the other system faces are skipped, never looked up', async () => {
  const { r, hits } = await firstRun()
  assert.match(r.out, /System faces \(-apple-system\): installed with the OS, nothing to ship\./) // A-09
  assert.ok(!hits.some((h) => /apple|blinkmac|segoe|system-ui/.test(h)), hits.join('\n'))
})

test('R-09: a second run keeps the files, writes one @font-face block and leaves Swaps: as it is', async () => {
  const { dir } = await firstRun()
  const r = await fonts(dir)
  assert.equal(r.code, 0, r.err)
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  assert.equal(html.split('<style data-taste-fonts>').length - 1, 1)
  assert.match(r.out, /already there/)
  assert.match(r.out, /Swaps: already names Söhne\./)
  assert.equal(html.split('Söhne → Inter Tight').length - 1, 1)
})

test('S12: a redirect to another host is refused, and nothing is written', async () => {
  server.routes = routes({ [VF]: () => ({ status: 302, type: 'text/plain', body: '', headers: { location: 'https://evil.example/inter.woff2' } }) })
  const dir = canvas()
  const r = await fonts(dir)
  server.routes = routes()
  assert.equal(r.code, 1) // S12: refused, not followed
  assert.match(r.err, /Refused a redirect from http:\/\/127\.0\.0\.1:\d+\/fontsource\/fonts\/inter:vf@5\.3\.2\/latin-wght-normal\.woff2 to https:\/\/evil\.example\/inter\.woff2/)
  assert.deepEqual(readdirSync(join(dir, 'fonts')), []) // S12: no file from the redirect
  assert.equal(readFileSync(join(dir, 'index.html'), 'utf8'), readFileSync(join(FIX, 'canvas-fonts', 'index.html'), 'utf8')) // the canvas is untouched
})

test('S12: a fonts/ that is a symlink is refused, and nothing is written through it', async () => {
  const dir = canvas()
  const outside = tmp('dt-outside-')
  symlinkSync(outside, join(dir, 'fonts'))
  const r = await fonts(dir)
  assert.equal(r.code, 1) // S12
  assert.match(r.err, /fonts is a symbolic link; refusing to write fonts through it/)
  assert.deepEqual(readdirSync(outside), []) // S12: nothing landed outside the taste folder
})

test('S12: DEEP_TASTE_FONTSOURCE_BASE anywhere but http://127.0.0.1:<port> is rejected before any request', async () => {
  for (const base of ['http://localhost:8080', 'https://api.fontsource.org.evil.example', 'http://127.0.0.1:80@evil.example', 'http://127.0.0.10:8080']) {
    server.hits.length = 0
    const r = await fonts(canvas(), { DEEP_TASTE_FONTSOURCE_BASE: base })
    assert.equal(r.code, 1, base) // S12: test-only override, loopback only
    assert.match(r.err, /DEEP_TASTE_FONTSOURCE_BASE=.* refused: it is for tests only and must be http:\/\/127\.0\.0\.1:<port>/, base)
    assert.deepEqual(server.hits, [], base)
  }
})

test('S12: allowedUrl accepts only the two Fontsource bases', async () => {
  const { allowedUrl } = await import(pathToFileURL(join(SKILL, 'lib', 'fonts.mjs')).href)
  const b = { api: 'https://api.fontsource.org/', cdn: 'https://cdn.jsdelivr.net/fontsource/' }
  assert.ok(allowedUrl('https://api.fontsource.org/v1/fonts/inter', b)) // S12
  assert.ok(allowedUrl('https://cdn.jsdelivr.net/fontsource/fonts/inter:vf@5.3.2/latin-wght-normal.woff2', b))
  for (const u of ['https://cdn.jsdelivr.net/npm/evil/x.woff2', 'http://api.fontsource.org/v1/fonts/inter', 'https://api.fontsource.org.evil.example/v1', 'https://user@api.fontsource.org/v1/fonts/inter', 'https://cdn.jsdelivr.net/fontsource/../npm/x']) assert.ok(!allowedUrl(u, b), u) // S12
})

test('R-09: names are normalised before the lookup (GeistSans, Mona Sans VF, Inter Variable), and Playfair Display stays itself', async () => {
  const { candidates, fontId } = await import(pathToFileURL(join(SKILL, 'lib', 'fonts.mjs')).href)
  assert.equal(candidates('GeistSans')[0], 'Geist') // R-09: bench Vercel #11
  assert.equal(candidates('"Mona Sans VF"')[0], 'Mona Sans') // R-09: bench GitHub #2
  assert.equal(candidates('InterVariable')[0], 'Inter')
  assert.deepEqual(candidates('Inter Display'), ['Inter Display', 'Inter'])
  assert.equal(candidates('Playfair Display')[0], 'Playfair Display') // tried as written first
  assert.equal(fontId('Söhne'), 'sohne')
  assert.equal(fontId('Source Code Pro'), 'source-code-pro')
  assert.equal(fontId('../etc'), 'etc')
})

test('R-09: the fonts usage line is listed', () => {
  assert.ok(existsSync(M))
  return new Promise((ok) => {
    const p = spawn(process.execPath, [M])
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('close', () => { assert.match(out, /\| fonts <taste\/slug> \[--run <R>\] \|/); assert.match(out, /check <index\.html> \[<dir>\] \[--run <R>\]/); ok(undefined) })
  })
})

test('F1: with --run, a family the app digest shows never rendered is skipped and said so; one that rendered is shipped', async () => {
  server.routes = routes()
  const run = tmp('dt-run-')
  const row = (value, rendered, webFont) => ({ value, weight: 100, screens: 3, rendered, webFont })
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: [{}, {}, {}], themes: { light: { screens: 3, type: [row('Inter Variable · 15px/1.47 · 400 · ls 0 · p', '.SF NS', false), row('Inter Variable · 32px/1.20 · 600 · ls 0 · h1', '.SF NS', false)] } } }))
  server.hits.length = 0
  const dir = canvas()
  const r = await fonts(dir, {}, ['--run', run])
  assert.equal(r.code, 0, r.out + r.err)
  assert.match(r.out, /Inter Variable[^\n]*: the app digest shows it never rendered \(the text drew in \.SF NS\); skipped, nothing downloaded\./) // F1: skipped, and said
  assert.ok(!server.hits.some((h) => /\/api\/v1\/fonts\/inter\b/.test(h)), server.hits.join('\n')) // F1: never looked up
  assert.ok(!existsSync(join(dir, 'fonts', 'inter-latin-wght-normal.woff2'))) // F1: nothing downloaded
  // the same family, drawn by its web font: shipped as before
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: [{}], themes: { light: { screens: 1, type: [row('Inter Variable · 15px/1.47 · 400 · ls 0 · p', 'Inter', true)] } } }))
  const dir2 = canvas()
  const r2 = await fonts(dir2, {}, ['--run', run])
  assert.equal(r2.code, 0, r2.out + r2.err)
  assert.doesNotMatch(r2.out, /never rendered/) // F1
  assert.ok(existsSync(join(dir2, 'fonts', 'inter-latin-wght-normal.woff2'))) // F1: a web font that rendered goes through M fonts
})

test('F1: an app digest from before rendered existed skips nothing', async () => {
  const { neverRendered } = await import(pathToFileURL(join(SKILL, 'lib', 'fonts.mjs')).href)
  const f = join(tmp('dt-run-'), 'app-digest.json')
  writeFileSync(f, JSON.stringify({ type: [{ value: 'Inter · 15px/1.47 · 400 · ls 0 · p', screens: 1 }] }))
  assert.equal(neverRendered(f)('Inter'), null) // F1: no rendered field, no verdict
  assert.equal(neverRendered(null)('Inter'), null)
})
