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

// ---- 1.4.2 (A-09, second run): the right file of an open family, and a substitute chosen by its letters ----
const faceRow = (family, over = {}) => ({ family, weight: 400, italic: false, opsz: false, pages: 1, m: { lower: 535, upper: 681, digits: 592, x: 546, cap: 728, stem: 90, thin: 80, serif: 100, mono: false }, ...over })
const runWith = (faces) => { const d = tmp('dt-run-'); writeFileSync(join(d, 'app-digest.json'), JSON.stringify({ screens: [{}], site: { faces } })); return d }
const INTER = JSON.stringify({ id: 'inter', family: 'Inter', weights: [400, 700], styles: ['normal', 'italic'], variable: true, license: 'OFL-1.1', npmVersion: '5.3.2', source: 'https://github.com/google/fonts', variants: {} })
const vf = (axis, style = 'normal') => `/fontsource/fonts/inter:vf@5.3.2/latin-${axis}-${style}.woff2`
const woff = () => ({ type: 'font/woff2', body: WOFF2 })
const woffs = (dir) => readdirSync(join(dir, 'fonts')).filter((f) => f.endsWith('.woff2')).sort()

test('A-09: a face the site draws with optical sizes gets the file that has them; one drawn without does not', async () => {
  server.routes = routes({ '/api/v1/fonts/inter': () => ({ type: 'application/json', body: INTER }), [vf('opsz')]: woff })
  const a = canvas(), b = canvas(), c = canvas()
  assert.equal((await fonts(a, {}, ['--run', runWith([faceRow('Inter Variable', { opsz: true })])])).code, 0)
  assert.deepEqual(woffs(a), ['inter-latin-opsz-normal.woff2'])
  await fonts(b, {}, ['--run', runWith([faceRow('Inter Variable')])])
  assert.deepEqual(woffs(b), ['inter-latin-wght-normal.woff2'])
  // a family with no such file (404) falls back to the weight axis
  server.routes = routes({ '/api/v1/fonts/inter': () => ({ type: 'application/json', body: INTER }) })
  await fonts(c, {}, ['--run', runWith([faceRow('Inter Variable', { opsz: true })])])
  assert.deepEqual(woffs(c), ['inter-latin-wght-normal.woff2'])
  server.routes = routes()
})

test('A-09: the italic file comes when the canvas sets italics, unless the site never sets this face in one', async () => {
  server.routes = routes({ '/api/v1/fonts/inter': () => ({ type: 'application/json', body: INTER }), [vf('wght', 'italic')]: woff })
  const italic = () => { const d = canvas(), f = join(d, 'index.html'); writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<style>.deck{font-style:italic}</style></head>')); return d }
  const a = italic(), b = italic(), c = canvas()
  const r = await fonts(a)
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(woffs(a), ['inter-latin-wght-italic.woff2', 'inter-latin-wght-normal.woff2'])
  assert.match(readFileSync(join(a, 'index.html'), 'utf8'), /inter-latin-wght-italic\.woff2"\) format\("woff2"\); font-weight: 400 700; font-style: italic;/)
  await fonts(b, {}, ['--run', runWith([faceRow('Inter Variable', { italic: false })])])
  assert.deepEqual(woffs(b), ['inter-latin-wght-normal.woff2'])
  await fonts(c)
  assert.deepEqual(woffs(c), ['inter-latin-wght-normal.woff2'])
  server.routes = routes()
})

test('A-09: a closed face gets the open one built most like it: a serif for a serif, a mono for a mono, by width and contrast', async () => {
  const { closestFace, candidates } = await import(join(SKILL, 'lib', 'fonts.mjs'))
  const m = faceRow('x').m
  assert.equal(closestFace(m, 400).name, 'Inter')
  const table = JSON.parse(readFileSync(join(SKILL, 'lib', 'facetable.json'), 'utf8'))
  const serif = closestFace({ ...m, serif: 290, thin: 18, stem: 100, lower: 500 }, 400), mono = closestFace({ ...m, mono: true, lower: 600, upper: 600, digits: 600 }, 400)
  assert.ok(table[serif.name][400].serif > 130 && !table[serif.name][400].mono, serif.name)
  assert.ok(table[mono.name][400].mono, mono.name)
  assert.equal(closestFace({ lower: 1 }, 400), null)
  server.routes = routes()
  const dir = canvas()
  const r = await fonts(dir, {}, ['--run', runWith([faceRow('Söhne', { m: { ...m, serif: 268, thin: 60, stem: 120, lower: 559, upper: 693, digits: 552, x: 555, cap: 743 } })])])
  assert.match(r.out, /Söhne: [^\n]*Open substitute: Merriweather \(closest by its measured letters; next: [^)\n]+\)\./)
  assert.deepEqual(candidates('__Inter_Tight_d65c78')[0], 'Inter Tight') // next/font's own name
  assert.ok(candidates('interHeading').includes('inter'))
})

test('A-09: a closed family that is only a fallback is not swapped', async () => {
  server.routes = routes({ '/api/v1/fonts/avenir': () => ({ status: 404, body: '{}' }) })
  const dir = canvas(), f = join(dir, 'index.html')
  writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<style>.x{font-family:Inter, Avenir, sans-serif}</style></head>'))
  const r = await fonts(dir)
  assert.match(r.out, /Avenir: not open, and only named as a fallback/)
  assert.doesNotMatch(readFileSync(f, 'utf8'), /Avenir →/)
  server.routes = routes()
})

test('A-09: a site\'s own name for an open family ("interHeading") is that family, drawn, with its own file', async () => {
  server.routes = routes({ '/api/v1/fonts/interheading': () => ({ status: 404, body: '{}' }), '/api/v1/fonts/inter': () => ({ type: 'application/json', body: INTER }), [vf('opsz')]: woff })
  const run = tmp('dt-run-'), dir = canvas(), f = join(dir, 'index.html')
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: [{}], type: [{ value: 'interHeading · 56px', rendered: 'Inter Variable', webFont: true }], site: { faces: [faceRow('Inter Variable'), faceRow('interHeading', { opsz: true })] } }))
  writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<style>h9{font-family:interHeading,sans-serif}</style></head>'))
  const r = await fonts(dir, {}, ['--run', run])
  assert.match(r.out, /interHeading: OFL-1\.1; fonts\/inter-latin-opsz-normal\.woff2/)
  assert.match(readFileSync(f, 'utf8'), /font-family: "interHeading"; src: url\("fonts\/inter-latin-opsz-normal\.woff2"\)/)
  assert.match(r.out, /Inter Variable[^\n]*inter-latin-wght-normal/)
  server.routes = routes()
})

test('A-09: an italic at some weights only (or none to be had) never costs the family its upright; no file without its licence', async () => {
  const meta = JSON.stringify({ id: 'caslon', family: 'Caslon', weights: [400, 700], styles: ['normal', 'italic'], variable: false, license: 'OFL-1.1', npmVersion: '5.0.0', source: 'https://github.com/google/fonts', variants: {} })
  const at = (w, s) => `/fontsource/fonts/caslon@5.0.0/latin-${w}-${s}.woff2`
  const make = () => { const d = canvas(), f = join(d, 'index.html'); writeFileSync(f, '<!doctype html><html><head><style>:root{--taste-a:1px}</style></head><body><template id="a"><style>p{font-family:Caslon,serif;font-weight:400}b{font-weight:700}</style><p><em>x</em><b>y</b></p></template></body></html>'); return d }
  const base = { '/api/v1/fonts/caslon': () => ({ type: 'application/json', body: meta }), [at(400, 'normal')]: woff, [at(700, 'normal')]: woff }
  server.routes = routes({ ...base, [at(400, 'italic')]: woff })
  const a = make(), r = await fonts(a)
  assert.equal(r.code, 0, r.out + r.err)
  assert.deepEqual(woffs(a), ['caslon-latin-400-italic.woff2', 'caslon-latin-400-normal.woff2', 'caslon-latin-700-normal.woff2'])
  server.routes = routes({ ...base, [at(400, 'italic')]: woff, [at(700, 'italic')]: () => ({ status: 500, body: '' }) })
  const b = make(), q = await fonts(b)
  assert.equal(q.code, 0, q.out + q.err)
  assert.match(q.out, /Caslon: its italic could not be fetched/)
  assert.deepEqual(woffs(b), ['caslon-latin-400-normal.woff2', 'caslon-latin-700-normal.woff2'])
  assert.ok(existsSync(join(b, 'fonts', 'LICENSE-caslon.txt')))
  // an upright that fails part-way leaves nothing behind
  server.routes = routes({ ...base, [at(700, 'normal')]: () => ({ status: 500, body: '' }) })
  const c = make(), z = await fonts(c)
  assert.match(z.out, /download failed/)
  assert.deepEqual(woffs(c), [])
  server.routes = routes()
})

test('A-09: odd names from a page neither stop the run nor pass for one another', async () => {
  const { candidates, families } = await import(join(SKILL, 'lib', 'fonts.mjs'))
  assert.equal(candidates('____abcdef').length, 1)
  assert.ok(families(['"____abcdef", serif']).ship.size)
  server.routes = routes({ '/api/v1/fonts/avenir': () => ({ status: 404, body: '{}' }) })
  const serif = { m: { ...faceRow('x').m, serif: 268, thin: 60, stem: 120, lower: 559, upper: 693, digits: 552, x: 555, cap: 743 } }
  const dir = canvas(), f = join(dir, 'index.html')
  writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<style>.x{font-family:"华文",sans-serif}</style></head>'))
  const r = await fonts(dir, {}, ['--run', runWith([faceRow('____abcdef'), faceRow(''), faceRow('ヒラギノ', serif)])])
  assert.equal(r.code, 0, r.out + r.err)
  assert.doesNotMatch(r.out, /华文: [^\n]*closest by its measured letters/)
  server.routes = routes()
})

test('A-09: a closed family that drew the text of a skipped one is swapped, though no stack starts with it', async () => {
  server.routes = routes({ '/api/v1/fonts/avenir': () => ({ status: 404, body: '{}' }) })
  const run = tmp('dt-run-'), dir = canvas(), f = join(dir, 'index.html')
  writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ screens: [{}], type: [{ value: 'Foo Sans · 16px', rendered: 'Avenir', webFont: true }] }))
  writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<style>.x{font-family:"Foo Sans", Avenir, sans-serif}</style></head>'))
  const r = await fonts(dir, {}, ['--run', run])
  assert.match(r.out, /Foo Sans: the app digest shows it never rendered/)
  assert.match(r.out, /Avenir: not on Fontsource[^\n]*Open substitute/)
  server.routes = routes()
})
