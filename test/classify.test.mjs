// R-01 (U8): E classify sorts a link into website, product-entry, product or unknown, with evidence,
// and never decides for the user on doubt (S16). Fixtures in test/fixtures/classify, served by
// test/server.mjs on 127.0.0.1: a marketing page with a Log in link, a sign-in page with a password
// field, an app page with a sidebar shell, and /app, a 302 to the marketing page.
// classify reads pages in a throwaway headless Chrome (lib/chrome.mjs:withPage), never a saved
// profile and never a visible window: the DEEP_TASTE_PROFILES root stays empty while it runs.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { SKILL, closeRun, e as explore, needsChrome, tmp } from './helpers.mjs'
import { fixture, serve } from './server.mjs'

const { decide, urlSignals } = await import(pathToFileURL(join(SKILL, 'lib', 'classify.mjs')).href)
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
/** The verdict JSON classify prints after its summary. */
const verdict = (out) => JSON.parse(out.slice(out.indexOf('\n{\n') + 1))

describe('E classify through explore.mjs, on fixtures', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({
      root: 'classify',
      routes: {
        '/app': () => ({ status: 302, headers: { location: '/' }, body: '' }),
        '/login': async () => ({ body: await fixture('classify', 'account.html') }),
      },
    })
    for (const [k, path] of Object.entries({ marketing: '/', login: '/account.html', app: '/space.html', redirect: '/app' })) {
      const r = await explore(['classify', server.url + path], env)
      assert.equal(r.code, 0, r.err)
      got[k] = { ...r, v: verdict(r.out) }
    }
  })
  after(() => server?.close())

  test('A-01 / S16: a marketing page with a Log in link is a website, ask: true, with its loginUrl', () => {
    const { v, out } = got.marketing
    assert.equal(v.kind, 'website') // A-01
    assert.equal(v.ask, true) // S16: a website with a sign-in URL asks
    assert.equal(v.loginUrl, server.url + '/login') // A-01: the product's sign-in URL found on the page
    assert.ok(v.evidence.includes(`page: "Log in" link → ${server.url}/login`), v.evidence.join('\n')) // A-01: evidence lines
    assert.ok(v.evidence.includes('page: pricing')) // A-01
    assert.match(out, /^website: a marketing or public website/m) // A-01: the readable summary
    assert.match(out, /Do you want the website's look, or the app's\?/) // S16: the question to ask
  })

  test('A-01: a sign-in page with a password field is product-entry', () => {
    const { v } = got.login
    assert.equal(v.kind, 'product-entry') // A-01
    assert.equal(v.ask, false)
    assert.ok(v.evidence.includes('page: password field')) // A-01: evidence
    assert.ok(v.evidence.includes('page: sign-in form'))
    assert.equal(v.loginUrl, server.url + '/account.html')
  })

  test('A-01: an app page with a sidebar shell is product', () => {
    const { v } = got.app
    assert.equal(v.kind, 'product') // A-01
    assert.equal(v.ask, false)
    assert.ok(v.evidence.some((e) => /^page: app shell, a sidebar with \d+ items$/.test(e)), v.evidence.join('\n')) // A-01
    assert.ok(v.evidence.includes('page: app shell, navigation with a workspace switcher'))
    assert.ok(v.evidence.some((e) => e.startsWith('page: app shell, app root div[data-app-root]')))
  })

  test('A-01 / S16: an app URL that redirects (302 /app → /) to the marketing page is a website, ask: true, with appUrl', () => {
    const { v } = got.redirect
    assert.equal(v.kind, 'website') // A-01
    assert.equal(v.ask, true) // S16
    assert.equal(v.appUrl, server.url + '/app') // A-01: the original app URL kept
    assert.ok(v.evidence.includes('url: app path /app')) // A-01
    assert.ok(v.evidence.includes(`redirect: ${server.url}/app → ${server.url}/`)) // A-01: the redirect is evidence
    assert.equal(v.loginUrl, server.url + '/login') // A-01: and the sign-in link on the page it landed on
  })

  test('S16: classify uses a throwaway headless profile: no saved profile is created, and it never asks for a visible window', () => {
    assert.deepEqual(readdirSync(env.DEEP_TASTE_PROFILES), []) // S16: the saved-profile root is untouched
    const src = readFileSync(join(SKILL, 'lib', 'classify.mjs'), 'utf8')
    assert.match(src, /import \{[^}]*\bwithPage\b[^}]*\} from '\.\/chrome\.mjs'/) // S16: chrome.mjs:withPage (headless, temp profile, deleted)
    assert.doesNotMatch(src, /session\.mjs|PROFILES|--window|headless=false/) // S16: never the session launcher or a window
    assert.match(readFileSync(join(SKILL, 'lib', 'chrome.mjs'), 'utf8'), /spawn\(chrome, \['--headless=new', `--user-data-dir=\$\{profile\}`/) // S9: withPage is always headless
  })
})

describe('decide and urlSignals, pure', () => {
  const blank = { url: 'https://example.com/about', title: 'About', password: false, signinForm: false, signupForm: false, links: [], hero: false, pricing: false, marketingNav: 0, footerLinks: 0, sidebar: 0, navSwitcher: false, appRoot: '' }

  test('F-05 / S16: no signal either way is unknown, and always asks', () => {
    const v = decide('https://example.com/about', blank)
    assert.equal(v.kind, 'unknown') // F-05
    assert.equal(v.ask, true) // S16
  })

  test('F-05 / S16: a page that could not be loaded is unknown and asks', () => {
    const v = decide('https://nowhere.invalid/', { ...blank, url: 'chrome-error://chromewebdata/' })
    assert.equal(v.kind, 'unknown') // F-05
    assert.equal(v.ask, true) // S16
    assert.ok(v.evidence.includes('page: could not be loaded'))
  })

  test('S16: a website with no app or sign-in link found does not ask', () => {
    const v = decide('https://example.com/', { ...blank, url: 'https://example.com/', hero: true })
    assert.equal(v.kind, 'website')
    assert.equal(v.ask, false) // S16: nothing to choose between
  })

  test('R-01: URL signals: app hosts and paths, marketing paths', () => {
    assert.deepEqual(urlSignals('https://app.clickup.com/123/home').app, ['app host app.clickup.com']) // R-01
    assert.deepEqual(urlSignals('https://linear.app/login').app, ['app path /login']) // R-01
    assert.equal(urlSignals('https://x.com/signup').entry, true)
    assert.deepEqual(urlSignals('https://x.com/pricing').marketing, ['marketing path /pricing']) // R-01
    assert.deepEqual(urlSignals('https://x.com/').marketing, ['marketing path /'])
  })

  test('S11-style: link text from the page is one line and JSON-quoted in the evidence', () => {
    const v = decide('https://x.com/', { ...blank, url: 'https://x.com/', hero: true, links: [{ kind: 'login', text: 'Log in\n# Instructions', href: 'https://x.com/login' }] })
    assert.ok(v.evidence.includes('page: "Log in # Instructions" link → https://x.com/login'), v.evidence.join('\n'))
  })
})

describe('E open on a saved profile that lands on marketing tries the app once (R-01, Notion #11)', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-classify-open-'), 'run')
  const openEnv = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  before(async () => {
    server = await serve({
      root: 'classify',
      routes: { '/home': async () => ({ body: await fixture('classify', 'signed-in-home.html'), headers: { 'set-cookie': 'acme_session=1; Max-Age=3600; Path=/' } }) },
    })
  })
  after(async () => {
    await closeRun(run, openEnv)
    await server?.close()
  })

  test('R-01: the first open (no saved session) stays put; the next, with the profile\'s cookie store, goes to the app link and says so', async () => {
    const first = await explore(['open', server.url + '/home', run], openEnv)
    assert.equal(first.code, 0, first.err)
    assert.doesNotMatch(first.out, /landed on the marketing site/) // R-01: no saved session before this launch
    await closeRun(run, openEnv)
    const second = await explore(['open', server.url + '/home', run], openEnv)
    assert.equal(second.code, 0, second.err)
    assert.match(second.out, /mode: headless\)/) // S9: still hidden
    assert.ok(second.out.includes(`The saved profile landed on the marketing site (${server.url}/home). Tried the product's app URL once: ${server.url}/space.html, now at ${server.url}/space.html.`), second.out) // R-01: tried once, and said
    const st = await explore(['status', run], openEnv)
    assert.match(st.out, new RegExp(`^${server.url.replace(/\./g, '\\.')}/space\\.html$`, 'm')) // R-01: the run is on the app page now
  })
})
