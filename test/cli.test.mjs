// explore.mjs's own CLI rules, before any command runs: where a run folder may live (~ expanded,
// never inside a git work tree: S4, writes only where told, and the run's screenshots stay out of
// repositories) and which commands need Node 22+. No Chrome and no network.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { E, ROOT, e as explore, tmp } from './helpers.mjs'

const cli = await import(pathToFileURL(E).href)
const MAP = '| Area | Where | States to see | Source | Status |\n| --- | --- | --- | --- | --- |\n| "Projects" | "/projects" |  | docs | unvisited |\n'

test('S4: coverage "~/…" resolves the run under the home folder', async () => {
  const home = tmp('dt-home-')
  mkdirSync(join(home, 'runs', 'acme'), { recursive: true })
  writeFileSync(join(home, 'runs', 'acme', 'map.md'), MAP)
  const r = await explore(['coverage', '~/runs/acme'], { HOME: home, DEEP_TASTE_PROFILES: tmp('dt-profiles-') })
  assert.equal(r.code, 0, r.err) // S4: ~ expanded, the map found under HOME
  assert.match(r.out, /^Coverage: 0% of 1 modules/m) // S4
})

test('S4: a run folder inside a git work tree is refused, with why and the folder to use instead', async () => {
  const repo = join(tmp('dt-repo-'), 'project')
  mkdirSync(join(repo, '.git'), { recursive: true })
  const home = tmp('dt-home-')
  // the OS temp dir is exempt (tests live there); point TMPDIR elsewhere so the fake repo counts
  const env = { HOME: home, TMPDIR: tmp('dt-elsewhere-'), DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  for (const args of [['coverage', join(repo, 'runs', 'acme')], ['docs', 'http://127.0.0.1:9/', join(repo, 'acme')]]) {
    const r = await explore(args, env)
    assert.equal(r.code, 1, r.out) // S4: refused
    assert.match(r.err, /is inside a git work tree \(.*project\): screenshots of the user's account stay out of repositories\./) // S4: says why
    assert.ok(r.err.includes(join(home, '.cache', 'deep-taste', 'runs', 'acme')), r.err) // S4: and the expanded folder to use
  }
})

test('S4: gitTreeOf finds a .git on the way up, and never counts the temp dir', () => {
  const repo = join(tmp('dt-repo-'), 'project')
  mkdirSync(join(repo, '.git'), { recursive: true })
  assert.equal(cli.gitTreeOf(join(repo, 'a', 'b')), null) // S4: under the OS temp dir: exempt (tests)
  assert.equal(cli.gitTreeOf(join(ROOT, 'runs', 'acme')), ROOT) // S4: this checkout is a work tree (a .git file or folder), found from a folder not yet made
  assert.equal(cli.expandHome('~'), process.env.HOME) // S4
  assert.equal(cli.expandHome('~/x/y'), join(process.env.HOME ?? '', 'x', 'y')) // S4
  assert.equal(cli.expandHome('/abs/~/x'), '/abs/~/x') // S4: only a leading ~
})

test('A-02: nodeTooOld refuses Chrome commands below Node 22 with the existing message, and nothing else', () => {
  for (const cmd of ['open', 'login', 'look', 'click', 'snap', 'states', 'status', 'close']) {
    assert.match(cli.nodeTooOld(cmd, '20.11.1'), /^explore\.mjs needs Node 22\+ \(it uses the built-in WebSocket\)\. This is Node 20\.11\.1\.$/) // A-02: before Chrome is spawned
    assert.equal(cli.nodeTooOld(cmd, '22.0.0'), null) // A-02
    assert.equal(cli.nodeTooOld(cmd, '24.3.0'), null) // A-02
  }
  for (const cmd of ['classify', 'docs', 'coverage', 'sitemap', 'merge', undefined]) assert.equal(cli.nodeTooOld(cmd, '18.20.0'), null) // A-02: these run on Node 18
})
