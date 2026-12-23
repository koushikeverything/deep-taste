// Loop 4 U1 (docs/design/2026-12-19-loop4.md, SPEC R-01): the website run, through `node explore.mjs` against
// test/fixtures/site/ and routes served on 127.0.0.1. Each assertion is named by the acceptance, failure or
// security id it checks: A-01 (a run finds page types and leaves no profile), F-01 / W2 (a challenge stops
// open, go and snap, nothing snapped, nothing retried), F-02 (no sitemap: the nav and footer, labelled so),
// F-06 (a sign-in wall is skipped, never a sign-in window), W1 (a throwaway profile under the system temp
// folder, never the saved profiles), W8 (the sitemap only from the site's own host).
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'
import { PAGE_TYPES, pageType, pickSamples } from '../skills/deep-taste/lib/pages.mjs'
import { challengeMessage } from '../skills/deep-taste/lib/session.mjs'

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
const siteProfiles = () => readdirSync(tmpdir()).filter((d) => /^deep-taste-site-/.test(d)).sort()

describe('A-01 / F-02: page types from path words and shape (no Chrome)', () => {
  test('F-02: each path maps to its page type', () => {
    const o = 'https://example.test'
    const cases = {
      '/': 'home',
      '/en-us': 'home',
      '/pricing': 'pricing',
      '/features/insights': 'feature',
      '/about': 'about',
      '/blog': 'blog-index',
      '/blog/page/2': 'blog-index',
      '/blog/how-we-built-a-fast-editor': 'article',
      '/2024/05/12/a-dated-story': 'article',
      '/tech/123456/some-story': 'article',
      '/docs/getting-started': 'docs',
      '/changelog': 'changelog',
      '/careers': 'careers',
      '/legal/privacy': 'legal',
      '/privacy-policy': 'legal',
      '/404': '404',
      '/collections/mens': 'product-listing',
      '/products': 'product-listing',
      '/products/tree-runner': 'product-detail',
      '/collections/mens/products/tree-runner': 'product-detail',
      '/something-else': 'other',
    }
    for (const [path, type] of Object.entries(cases)) assert.equal(pageType(o + path), type, path)
    assert.ok(Object.values(cases).every((t) => PAGE_TYPES.includes(t)))
  })

  test('A-01: one or two samples per type (two only for two URL patterns), home always, capped at 16', () => {
    const o = 'https://example.test'
    const found = [
      ...['/pricing', '/about', '/careers', '/changelog', '/docs/a', '/legal/privacy', '/legal/terms', '/collections/a', '/products/a-b'].map((p) => ({ url: o + p })),
      ...Array.from({ length: 40 }, (_, i) => ({ url: `${o}/blog/a-long-post-number-${i}-about-things` })),
      { url: o + '/2024/05/12/dated' },
      ...['/features/a', '/features/b', '/features/c', '/blog', '/blog/page/2', '/x', '/y'].map((p) => ({ url: o + p })),
    ]
    const { samples, types } = pickSamples(o, found)
    assert.ok(samples.length <= 16, String(samples.length))
    assert.equal(samples[0].type, 'home')
    assert.equal(samples[0].url, o + '/')
    for (const t of Object.keys(types)) assert.ok(samples.filter((s) => s.type === t).length <= 2, t)
    assert.equal(samples.filter((s) => s.type === 'pricing').length, 1) // one pattern, one sample
    assert.equal(samples.filter((s) => s.type === 'article').length, 2) // two patterns
    assert.equal(types.article.count, 41)
    // every type gets its first sample before any type gets a second
    const firstSecond = samples.findIndex((s, i) => samples.slice(0, i).some((x) => x.type === s.type))
    assert.ok(samples.slice(firstSecond).every((s) => samples.slice(0, firstSecond).some((x) => x.type === s.type)))
    assert.equal(pickSamples(o, found, 5).samples.length, 5)
  })

  test('F-01: the stop message names the site and the page, says nothing was snapped and that nothing is retried', () => {
    const m = challengeMessage({ challenge: true, signals: ['challenge page title'], url: 'https://shop.example.test/p/1', title: 'Just a moment...' }, 'go')
    assert.match(m, /BOT CHALLENGE on shop\.example\.test, page https:\/\/shop\.example\.test\/p\/1/)
    assert.match(m, /nothing was snapped/)
    assert.match(m, /never retries a challenge and never changes its user agent, flags or delays/)
    assert.equal(challengeMessage({ challenge: false, signals: [] }, 'go'), '')
  })
})

describe('A-01 / F-01 / F-02 / F-06 / W1: a website run through explore.mjs (test/fixtures/site)', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-site-'), 'run')
  let profile = ''
  before(async () => {
    server = await serve({
      root: 'site',
      routes: { '/forbidden': () => ({ status: 403, body: '<!doctype html><title>Error</title><p>Forbidden.</p>' }) },
    })
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('W1 / A-01: open --site uses a throwaway profile under the system temp folder, never the saved profiles', async () => {
    const o = await explore(['open', server.url + '/home.html', run, '--site'], env)
    assert.equal(o.code, 0, o.err)
    assert.match(o.out, /for a website run \(throwaway profile: .*deleted at close/)
    const s = json(join(run, 'session.json'))
    assert.equal(s.site, true)
    assert.equal(s.mode, 'headless')
    profile = s.profile
    assert.match(basename(profile), /^deep-taste-site-[A-Za-z0-9]{6}$/)
    assert.ok([tmpdir(), join('/private', tmpdir())].includes(dirname(profile)), profile)
    assert.ok(existsSync(profile))
    assert.deepEqual(readdirSync(env.DEEP_TASTE_PROFILES), [], 'no saved profile is created for a public site')
  })

  test('F-02: no sitemap: pages comes from the nav and footer links, labelled so, same host only', async () => {
    const r = await explore(['pages', run], env)
    assert.equal(r.code, 0, r.err)
    const p = json(join(run, 'pages.json'))
    assert.equal(p.source, 'nav-footer')
    const types = p.samples.map((s) => s.type)
    for (const t of ['home', 'pricing', 'feature', 'blog-index', 'about', 'docs', 'careers', 'changelog', 'legal']) assert.ok(types.includes(t), `${t} in ${types}`)
    assert.ok(Object.keys(p.types).filter((t) => t !== 'other').length >= 4) // A-01: at least four page types
    assert.ok(!p.samples.some((s) => /elsewhere\.example|mailto:|fastest-editor/.test(s.url)), 'other hosts, mail links and body links are not the site map')
    const md = readFileSync(join(run, 'pages.md'), 'utf8')
    assert.match(md, /no sitemap was found, F-02/)
    assert.match(md, /Strings below were read from the page/)
    assert.match(md, /\| "http:\/\/127\.0\.0\.1:\d+\/pricing" "Pricing" \|/) // page strings quoted
    assert.ok(server.hits.includes('/robots.txt') && server.hits.includes('/sitemap.xml'), 'W8: the sitemap was looked for on the site itself')
  })

  test('F-06: a sign-in wall in a website run is skipped and listed: no sign-in window, no snap', async () => {
    const g = await explore(['go', run, server.url + '/signin.html'], env)
    assert.match(g.out, /SIGN-IN WALL \(password field.*a website run never signs in\. List this page as skipped \(F-06\)/)
    assert.doesNotMatch(g.out + g.err, /small window|sign-in window/)
    assert.equal(json(join(run, 'session.json')).mode, 'headless')
    const s = await explore(['snap', run, 'signin'], env)
    assert.equal(s.code, 1)
    assert.match(s.err, /SIGN-IN WALL/)
    const l = await explore(['login', run, '--timeout', '1'], env)
    assert.equal(l.code, 1)
    assert.match(l.err, /A website run never signs in/)
    assert.equal(server.hits.filter((h) => h.startsWith('/w')).length, 0)
  })

  test('F-01 / W2: go to a challenge page stops, names the site and the page; snap then snaps nothing', async () => {
    const g = await explore(['go', run, server.url + '/challenge.html'], env)
    assert.equal(g.code, 1, g.out + g.err)
    const host = new URL(server.url).host
    assert.match(g.out, new RegExp(`BOT CHALLENGE on ${host.replace(/\./g, '\\.')}, page ${server.url.replace(/[.]/g, '\\.')}/challenge\\.html \\(challenge page title`))
    assert.match(g.out, /never retries a challenge/)
    assert.match(g.out, /Run `close <run>` now; pages already snapped can still be merged — list this page as skipped \(F-01\)\./) // a website run
    // check round 1, W2: the stop is recorded; snap (and open, go) now refuse this host for the rest of the run
    assert.equal(json(join(run, 'challenge.json')).host, host)
    const s = await explore(['snap', run, 'blocked'], env)
    assert.equal(s.code, 1, s.out + s.err)
    assert.match(s.err, /Refused: .* showed a bot challenge earlier in this run .*Nothing was requested/s)
    assert.ok(!existsSync(join(run, 'snaps')) || readdirSync(join(run, 'snaps')).length === 0, 'nothing snapped')
    assert.ok(!existsSync(join(run, 'snaps.jsonl')))
    assert.equal(server.hits.filter((h) => h.startsWith('/challenge')).length, 1, 'never retried')
  })

  test('A-01 / W1: close deletes the throwaway profile; nothing is left behind', async () => {
    const c = await explore(['close', run], env)
    assert.equal(c.code, 0, c.err)
    assert.match(c.out, /deleted the website run's throwaway profile/)
    assert.ok(!existsSync(profile), profile)
    assert.ok(!existsSync(join(run, 'session.json')))
    assert.deepEqual(readdirSync(env.DEEP_TASTE_PROFILES), [])
  })

  test('F-01: a 403 with a near-empty page, and a short page with a challenge frame, stop too', async () => {
    // each in a run of its own: after a challenge stop the host stays refused for the rest of the run (W2)
    const was = siteProfiles()
    const f = await explore(['open', server.url + '/forbidden', join(tmp('dt-site-403-'), 'run'), '--site'], env)
    assert.equal(f.code, 1, f.out + f.err)
    assert.match(f.out, /BOT CHALLENGE .*HTTP 403 with a near-empty page/)
    const fr = await explore(['open', server.url + '/frame-challenge.html', join(tmp('dt-site-frame-'), 'run'), '--site'], env)
    assert.equal(fr.code, 1, fr.out + fr.err)
    assert.match(fr.out, /BOT CHALLENGE .*challenge frame/)
    assert.deepEqual(siteProfiles(), was, 'no throwaway profile left')
  })


  test('F-01 / A-01: open --site on a challenge stops at once, closes Chrome and leaves no profile', async () => {
    const run2 = join(tmp('dt-site-ch-'), 'run')
    const was = siteProfiles()
    const o = await explore(['open', server.url + '/challenge.html', run2, '--site'], env)
    assert.equal(o.code, 1, o.out + o.err)
    assert.match(o.out, /BOT CHALLENGE on .*page .*\/challenge\.html.*open stopped here/s)
    assert.ok(!existsSync(join(run2, 'session.json')))
    assert.ok(!existsSync(join(run2, 'snaps')))
    assert.deepEqual(siteProfiles(), was, 'no throwaway profile left')
  })

  test('F-01: in a product run too, go to a challenge page stops (never a retry)', async () => {
    const run3 = join(tmp('dt-site-prod-'), 'run')
    try {
      const o = await explore(['open', server.url + '/home.html', run3], env)
      assert.equal(o.code, 0, o.err)
      const g = await explore(['go', run3, server.url + '/challenge.html'], env)
      assert.equal(g.code, 1, g.out + g.err)
      assert.match(g.out, /BOT CHALLENGE on /)
      const r = await explore(['open', server.url + '/home.html', run3, '--site'], env)
      assert.equal(r.code, 1)
      assert.match(r.err, /holds a product run/)
    } finally {
      await closeRun(run3, env)
    }
  })
})

describe('A-01 / W8: page types from a sitemap', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-site-sm-'), 'run')
  before(async () => {
    const paths = ['/', '/pricing', '/features/insights', '/features/automation', '/about', '/careers', '/blog', '/blog/page/2', '/products/tree-runner', '/products/wool-lounger', '/collections/mens', '/docs/start', '/changelog', '/legal/privacy', '/2024/05/12/the-dated-article', '/tech/123456/some-story', ...Array.from({ length: 30 }, (_, i) => `/blog/a-long-post-number-${i}-about-building`)]
    const xml = (locs) => `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`
    server = await serve({
      root: 'site',
      routes: {
        '/': () => ({ body: '<!doctype html><title>Home</title><h1>Home</h1>' }),
        '/robots.txt': () => ({ type: 'text/plain', body: `User-agent: *\nSitemap: ${server.url}/sitemap.xml\n` }),
        '/sitemap.xml': () => ({ type: 'application/xml', body: `<?xml version="1.0"?><sitemapindex><sitemap><loc>${server.url}/sitemap-pages.xml</loc></sitemap></sitemapindex>` }),
        '/sitemap-pages.xml': () => ({ type: 'application/xml', body: xml([...paths.map((p) => server.url + p), 'https://cdn.other.test/elsewhere']) }),
      },
    })
    const o = await explore(['open', server.url + '/', run, '--site'], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-01: several page types from the sitemap, one or two samples each, capped; other hosts left out', async () => {
    const from = server.hits.length
    const r = await explore(['pages', run], env)
    assert.equal(r.code, 0, r.err)
    const p = json(join(run, 'pages.json'))
    assert.equal(p.source, 'sitemap')
    assert.equal(p.otherHosts, 1)
    assert.ok(p.samples.length <= 16)
    const types = new Set(p.samples.map((s) => s.type))
    for (const t of ['home', 'pricing', 'feature', 'product-listing', 'product-detail', 'blog-index', 'article', 'about', 'docs', 'changelog', 'careers', 'legal']) assert.ok(types.has(t), t)
    assert.equal(p.samples.filter((s) => s.type === 'article').length, 2)
    assert.equal(p.types.article.count, 32)
    assert.match(r.out, /Pages from the sitemap \(47 pages in 2 file\(s\)\); 1 on other hosts left out/)
    // 1.4.3: it reads its picks and a few spares, each once and 32 at most, never the whole of a type (32 articles here)
    const read = server.hits.slice(from).filter((h) => !/robots|sitemap/.test(h))
    assert.ok(read.length <= 32 && new Set(read).size === read.length, String(read))
    assert.ok(read.filter((h) => h.startsWith('/blog/a-long')).length <= 4, String(read))
  })
})
