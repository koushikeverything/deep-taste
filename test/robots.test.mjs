// A-09 (1.4.0 website benchmark): pages of a site were read before anyone saw that its robots.txt bars Claude;
// ordinary article addresses were refused as if they were write actions; a refused go was followed by a snap
// of the page before it. Each case here failed on 1.4.0.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, closeRun, e as explore, m, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { barredFor, parseRobots, pathMatches, runBar } = await import(join(SKILL, 'lib', 'robots.mjs'))
const { goCheck } = await import(join(SKILL, 'lib', 'urlguard.mjs'))
const at = (text, path) => barredFor(parseRobots(text), 'https://news.test' + path)

describe('robots.txt rules (no Chrome)', () => {
  test('a group naming Claude bars it, whatever * says; other bots\' groups do not count', () => {
    assert.equal(at('User-agent: *\nDisallow: /search\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /', '/a'), 'claudebot')
    assert.equal(at('User-agent: GPTBot\nDisallow: /', '/a'), null)
    assert.equal(at('User-Agent: *\r\nDisallow: /wp-admin/\r\nAllow: /wp-admin/admin-ajax.php', '/wp-admin/x'), '*')
    assert.equal(at('User-agent: *\nDisallow: /wp-admin/', '/2025/a-story'), null)
    assert.equal(at('User-agent: *\nDisallow:', '/a'), null)
    assert.equal(at('User-agent: *\nDisallow: /\n\nUser-agent: Claude-User\nAllow: /', '/a'), null)
  })
  test('the longest rule wins, allow wins a tie, * and $ work, comments are dropped', () => {
    assert.equal(at('User-agent: * # all\nDisallow: /shop # no\nAllow: /shop/public', '/shop/public/1'), null)
    assert.equal(at('User-agent: *\nDisallow: /a\nAllow: /a', '/a'), null)
    assert.ok(pathMatches('/*.pdf$', '/files/x.pdf'))
    assert.ok(!pathMatches('/*.pdf$', '/files/x.pdf?v=1'))
    assert.ok(pathMatches('/*?sort=', '/list?sort=up'))
    assert.ok(!pathMatches('/a$', '/ab'))
  })
})

describe('robots.txt from a hostile or a broken site (no Chrome)', () => {
  test('one spelling: an escaped or a non-ASCII path meets its rule', () => {
    assert.equal(at('User-agent: *\nDisallow: /private/', '/%70rivate/a'), '*')
    assert.equal(at('User-agent: *\nDisallow: /s\u00f8k', '/s%c3%b8k'), '*')
  })
  test('long lines and huge groups are read in well under a second', () => {
    const t = Date.now()
    parseRobots('User-agent: *\nDisallow: a' + ' '.repeat(1e6) + 'b')
    parseRobots('#'.repeat(5e5) + '\u2028x')
    parseRobots('User-agent: *\n'.repeat(9000) + 'Disallow: /x\n'.repeat(9000))
    assert.ok(Date.now() - t < 1000, String(Date.now() - t))
  })
  test('a robots.txt that answers 503 in mid-run bars the page', async () => {
    const s = await serve({ routes: { '/robots.txt': () => ({ status: 503, type: 'text/plain', body: '' }) } })
    const bar = await runBar(tmp(), s.url + '/')
    await s.close()
    assert.match(String(bar(s.url + '/x')), /could not be read \(503\)/)
  })
})

describe('the link guard of a website run (no Chrome)', () => {
  const o = 'https://studio.test'
  const refused = (p, refs = []) => goCheck(o + p, refs, { site: true }).refuse
  test('ordinary page addresses pass in a website run', () => {
    for (const p of ['/post/ai-agents', '/blog/new-hq', '/posts', '/products/mens-tree-runner-like-water', '/reports/2025', '/release-notes', '/order-of-things', '/share-your-story', '/news/a-new-way-to-pay-for-science']) assert.equal(refused(p), null, p)
  })
  test('addresses that act are still refused, and a product run is as strict as before', () => {
    for (const p of ['/logout', '/account/delete', '/cart/add', '/add-to-cart/12', '/unsubscribe', '/sign-out', '/checkout', '/x?action=delete', '/cancelSubscription', '/one-click-unsubscribe/abc', '/confirm-your-email-address/abc']) assert.ok(refused(p), p)
    assert.ok(goCheck(o + '/post/ai-agents', []).refuse)
  })
  test('a flagged link counts only when its label acts', () => {
    const ref = (label) => [{ n: 1, label, href: o + '/x', writes: true }]
    assert.equal(refused('/x', ref('Read the post')), null)
    assert.ok(refused('/x', ref('Delete workspace')))
  })
})

describe('a website run held to robots.txt', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-robots-'), 'run')
  const page = (t) => () => ({ body: `<!doctype html><title>${t}</title><h1>${t}</h1><p>Text</p><a href="/private/a">Private</a><a href="/open">Open</a> <a href="/private/b" onclick="event.preventDefault();fetch('/private/b');history.pushState({},'','/private/b')">Quietly</a>` })
  let once = 0
  let robots = 'User-agent: *\nDisallow: /private/\n'
  before(async () => {
    server = await serve({ root: 'web', routes: { '/robots.txt': () => ({ type: 'text/plain', body: robots }), '/': page('Home'), '/open': page('Open'), '/post/ai-agents': page('Story'), '/private/a': page('Private'), '/private/c': page('Mine'), '/hop': () => ({ status: 302, body: '', headers: { location: '/private/a' } }), '/slow': async () => { await new Promise((r) => setTimeout(r, 3500)); return { body: '<!doctype html><title>Slow</title><h1>Slow</h1><p>Plain words</p>' } }, '/slow-wall': async () => { await new Promise((r) => setTimeout(r, 3500)); return { status: 403, body: '<!doctype html><title>Just a moment...</title><h1>Checking your browser before accessing the site.</h1><script src="/cdn-cgi/challenge-platform/x.js"></script>' } }, '/bar': () => ({ body: '<!doctype html><title>Bar</title><style>body{margin:0;height:3000px}header{position:fixed;inset:0 0 auto;height:80px;background:#f00}</style><header></header><h1 style="padding-top:200px">Bar</h1><script>addEventListener("scroll",()=>document.querySelector("header").remove(),{once:true})</script>' }), '/once': () => ({ body: once++ ? '<!doctype html><title>Just a moment...</title><h1>Checking your browser before accessing the site.</h1><script src="/cdn-cgi/challenge-platform/x.js"></script>' : '<!doctype html><title>Home</title><h1>Home</h1><p>Plain words</p>' }) } })
  })
  after(async () => { await closeRun(run, env); await server.close() })
  const e = (...a) => explore(a, env)

  test('open and M site stop before any page is read when the site bars Claude', async () => {
    robots = 'User-agent: Claude-User\nDisallow: /\n'
    const r = await e('open', server.url + '/', run, '--site')
    assert.equal(r.code, 1)
    assert.match(r.out + r.err, /robots\.txt bars claude-user/)
    const s = (await new Promise((ok) => import('node:child_process').then(({ execFile }) => execFile(process.execPath, [join(SKILL, 'measure.mjs'), 'site', server.url + '/', tmp()], (err, out, er) => ok({ code: err ? 1 : 0, all: out + er })))))
    assert.equal(s.code, 1)
    assert.match(s.all, /approve: \w{6}/)
    const k = await e('classify', server.url + '/')
    assert.match(k.out, /from the address alone, no page read/)
    const { execFile } = await import('node:child_process')
    const shot = await new Promise((ok) => execFile(process.execPath, [join(SKILL, 'measure.mjs'), 'shot', server.url + '/', join(tmp(), 'x.png')], (err, out, er) => ok(out + er)))
    assert.match(shot, /robots\.txt bars/)
    assert.deepEqual([...new Set(server.hits)], ['/robots.txt'])
    robots = 'User-agent: *\nDisallow: /private/\n'
  })

  test('go: a story opens, a barred page does not, and a click cannot reach it either', async () => {
    const o = await e('open', server.url + '/', run, '--site')
    assert.equal(o.code, 0, o.out + o.err)
    const story = await e('go', run, '/post/ai-agents')
    assert.equal(story.code, 0, story.err)
    const no = await e('go', run, '/private/a')
    assert.equal(no.code, 1)
    assert.match(no.err, /robots\.txt bars automated readers from "?\/private\/a/)
    await e('look', run)
    const click = await e('click', run, 'Private')
    assert.match(click.out + click.err, /robots\.txt bars/)
    assert.ok(!server.hits.includes('/private/a'), server.hits.join(' '))
  })

  test('a script link that fetches a barred page and changes the address is not clicked', async () => {
    assert.equal((await e('go', run, '/open')).code, 0)
    const r = await e('click', run, 'Quietly')
    assert.match(r.err, /Not clicked: .*robots\.txt bars/)
    assert.ok(!server.hits.includes('/private/b'))
  })

  test('an approved barred page opens and snaps with --widths; no other barred page does', async () => {
    const no = await e('go', run, '/private/c')
    const code = /approve: (\w{6})/.exec(no.err)[1]
    assert.equal((await e('go', run, '/private/c', '--ok', code)).code, 0)
    const s = await e('snap', run, 'mine', '--widths')
    assert.equal(s.code, 0, s.err)
    assert.equal((await e('go', run, '/private/a')).code, 1)
    rmSync(join(run, 'snaps'), { recursive: true })
  })

  test('a redirect to a barred page stops a fresh open, and M site; nothing is kept', async () => {
    const other = join(tmp('dt-robots-'), 'run')
    const r = await e('open', server.url + '/hop', other, '--site')
    assert.equal(r.code, 1)
    assert.match(r.out, /led to another page\..*robots\.txt bars/)
    const out = tmp()
    const { execFile } = await import('node:child_process')
    const s = await new Promise((ok) => execFile(process.execPath, [join(SKILL, 'measure.mjs'), 'site', server.url + '/hop', out], (err, o, er) => ok(o + er)))
    assert.match(s, /led to another page/)
    assert.deepEqual(readdirSync(out), [])
  })

  test('F-01: a site slow to answer is waited for: the blank page Chrome starts on is never taken for it', async () => {
    const c = join(tmp('dt-robots-'), 'run'), d = join(tmp('dt-robots-'), 'run')
    try {
      const s = await e('open', server.url + '/slow', c, '--site')
      assert.match(s.out, /"Slow"/, s.out + s.err)
      const w = await e('open', server.url + '/slow-wall', d, '--site')
      assert.equal(w.code, 1, w.out)
      assert.match(w.out, /BOT CHALLENGE/)
    } finally { await closeRun(c, env); await closeRun(d, env) }
  })

  test('A-09: a header that hides on scroll is in the first slice: it is taken before the scroll', async () => {
    const c = join(tmp('dt-robots-'), 'run')
    try {
      assert.equal((await e('open', server.url + '/bar', c, '--site')).code, 0)
      const s = await e('snap', c, 'home')
      assert.equal(s.code, 0, s.err)
      assert.match(m(['pick', join(c, 'snaps', '01-home', 'desktop-1.png'), '700,20']).out, /#ff0000/i)
    } finally { await closeRun(c, env) }
  })

  test('W2: a challenge on the dark reload stops the snap and is recorded', async () => {
    const c = join(tmp('dt-robots-'), 'run')
    try {
      assert.equal((await e('open', server.url + '/once', c, '--site')).code, 0)
      const s = await e('snap', c, 'home', '--theme', 'dark', '--still')
      assert.equal(s.code, 1, s.out)
      assert.ok(existsSync(join(c, 'challenge.json')))
      assert.deepEqual(readdirSync(join(c, 'snaps')), [])
    } finally { await closeRun(c, env) }
  })

  test('snap refuses after a go that did not arrive, until a look; snap numbers are never reused', async () => {
    await e('go', run, '/private/a')
    const no = await e('snap', run, 'private', '--still')
    assert.equal(no.code, 1)
    assert.match(no.err, /last go did not arrive/)
    assert.ok(!existsSync(join(run, 'snaps')) || !readdirSync(join(run, 'snaps')).length)
    const empty = await e('go', run, '')
    assert.equal(empty.code, 1)
    assert.match(empty.out + empty.err, /go needs a URL/)
    await e('look', run)
    assert.equal((await e('snap', run, 'one', '--still')).code, 0)
    assert.equal((await e('snap', run, 'two', '--still')).code, 0)
    rmSync(join(run, 'snaps', '01-one'), { recursive: true })
    assert.equal((await e('snap', run, 'three', '--still')).code, 0)
    assert.deepEqual(readdirSync(join(run, 'snaps')).sort(), ['02-two', '03-three'])
  })
})
