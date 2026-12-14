// R-03 (U7): E coverage compares R/map.md with R/snaps.jsonl. No Chrome and no network: the run
// folders are written by the test (one by E docs against the local fixture server).
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { SKILL, e as explore, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { coverageSummary, parseMap, pathMatch } = await import(pathToFileURL(join(SKILL, 'lib', 'coverage.mjs')).href)
const { DATA_NOTE } = await import(pathToFileURL(join(SKILL, 'lib', 'digest-format.mjs')).href)
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }

const MAP = `# Map of acme.test
${DATA_NOTE}

| Area | Where | States to see | Source | Status |
| --- | --- | --- | --- | --- |
| "Projects" | "/projects" · "Sidebar → Projects" | list, empty | docs: 4 articles (zendesk), e.g. "Create a project" | unvisited |
| "Members & access" | "Settings → Members" |  | docs: 2 articles (zendesk), e.g. "Invite members" | unvisited |
| "Billing" | "Settings → Billing" |  | docs: 2 articles (zendesk), e.g. "Plans" | unvisited |
| "Inbox" | "/inbox" |  | docs: 3 articles (llms.txt), e.g. "Triage" | snap 03 |
| "Reports \\| exports" |  |  | docs: 1 article (sitemap), e.g. "Weekly" | unvisited |
`
// snap 01 matches Projects by its URL path, snap 02 Members & access by its name (the Where entry),
// Inbox is visited by its Status cell; Billing and Reports stay unvisited.
const SNAPS = [
  { index: 1, name: 'project list · empty', url: 'https://app.acme.test/projects/42', title: 'Projects' },
  { index: 2, name: 'settings members', url: 'https://app.acme.test/s/team', title: 'Team' },
  { index: 3, name: 'inbox', url: 'https://app.acme.test/inbox', title: 'Inbox' },
]
const runWith = (map, snaps = SNAPS) => {
  const run = join(tmp('dt-cov-'), 'run')
  mkdirSync(run, { recursive: true })
  if (map !== null) writeFileSync(join(run, 'map.md'), map)
  writeFileSync(join(run, 'snaps.jsonl'), snaps.map((s) => JSON.stringify(s)).join('\n') + '\n')
  return run
}

test('A-03: coverage on a run with 3 of 5 modules snapped reports 60% and lists the 2 unvisited in map order', async () => {
  const run = runWith(MAP)
  const r = await explore(['coverage', run], env)
  assert.equal(r.code, 0, r.err)
  assert.ok(r.out.startsWith(DATA_NOTE)) // S11: map strings are data
  assert.match(r.out, /^Coverage: 60% of 5 modules \(3 visited, 0 skipped, 2 unvisited\)\.$/m) // A-03: 60%
  assert.match(r.out, /^Next unvisited, in map order:\n1\. "Billing" · "Settings → Billing"\n2\. "Reports \| exports"$/m) // A-03: the 2 unvisited, in order
  assert.match(r.out, /^- "Projects" \(snap 01\)$/m) // R-03: matched by URL path
  assert.match(r.out, /^- "Members & access" \(snap 02\)$/m) // R-03: matched by snap name against Where
  assert.match(r.out, /^- "Inbox" \(snap 03\)$/m) // R-03: the Status cell names a snap
})

test('R-03: coverageSummary(run) returns { rows, visited, skipped, unvisited, pct, next, bareSkips } for E merge to reuse', () => {
  const c = coverageSummary(runWith(MAP))
  assert.deepEqual(Object.keys(c), ['rows', 'visited', 'skipped', 'unvisited', 'pct', 'next', 'bareSkips']) // R-03
  assert.equal(c.rows.length, 5)
  assert.deepEqual([c.visited, c.skipped, c.unvisited, c.pct], [3, 0, 2, 60]) // A-03
  assert.deepEqual(c.next.map((r) => r.area), ['Billing', 'Reports | exports']) // A-03: unquoted, \| unescaped
  assert.deepEqual(c.rows.map((r) => r.state), ['visited', 'visited', 'unvisited', 'visited', 'unvisited'])
})

test('R-03: "same as snap N" counts as visited and "skipped: <reason>" as skipped, with the reason shown', async () => {
  const map = MAP.replace('| "Billing" | "Settings → Billing" |  | docs: 2 articles (zendesk), e.g. "Plans" | unvisited |', '| "Billing" | "Settings → Billing" |  | docs | skipped: paid plan only |').replace('e.g. "Weekly" | unvisited |', 'e.g. "Weekly" | same as snap 02 |')
  const run = runWith(map)
  const c = coverageSummary(run)
  assert.deepEqual([c.visited, c.skipped, c.unvisited, c.pct], [4, 1, 0, 100]) // R-03: (visited + skipped) / rows
  const r = await explore(['coverage', run], env)
  assert.match(r.out, /^Skipped:\n- "Billing" \(skipped: paid plan only\)$/m) // R-03: skipped with its reason
  assert.match(r.out, /^Every module is visited or skipped\.$/m)
})

test('A-03: a bare "skipped" with no reason is not counted: the row stays unvisited and the output says why', async () => {
  const map = MAP.replace('| "Billing" | "Settings → Billing" |  | docs: 2 articles (zendesk), e.g. "Plans" | unvisited |', '| "Billing" | "Settings → Billing" |  | docs | skipped |').replace('e.g. "Weekly" | unvisited |', 'e.g. "Weekly" | skipped:  |')
  const run = runWith(map)
  const c = coverageSummary(run)
  assert.deepEqual([c.visited, c.skipped, c.unvisited, c.pct], [3, 0, 2, 60]) // A-03: neither counts as skipped
  assert.deepEqual(c.bareSkips.map((r) => r.area), ['Billing', 'Reports | exports']) // A-03
  const r = await explore(['coverage', run], env)
  assert.match(r.out, /^Note: 2 row\(s\) say "skipped" with no reason and are not counted as skipped: "Billing", "Reports \| exports"\. Write `skipped: <reason>`/m) // A-03: the note
  assert.doesNotMatch(r.out, /^Skipped:/m) // A-03
})

test('A-03: a snap matches a row on whole words only: Area "Time" is not visited by "timeline view"', () => {
  const map = '| Area | Where | States to see | Source | Status |\n| --- | --- | --- | --- | --- |\n| Time |  |  | docs | unvisited |\n| Plan |  |  | docs | unvisited |\n| Goals |  |  | docs | unvisited |\n'
  const snaps = [
    { index: 1, name: 'timeline view', url: 'https://app.acme.test/timeline' },
    { index: 2, name: 'planner · week', url: 'https://app.acme.test/planning' },
    { index: 3, name: 'goals · list', url: 'https://app.acme.test/g/1' },
  ]
  const c = coverageSummary(runWith(map, snaps))
  assert.deepEqual(c.rows.map((r) => [r.area, r.state]), [['Time', 'unvisited'], ['Plan', 'unvisited'], ['Goals', 'visited']]) // A-03: "timeline"/"planner"/"planning" are other words; "goals" is the word
})

test('F-12: coverage with no map.md exits 1 and says how to make one', async () => {
  const run = runWith(null)
  const r = await explore(['coverage', run], env)
  assert.equal(r.code, 1) // F-12
  assert.ok(r.err.includes("Run `docs <product-url> <run>` first, or write `map.md` in the run folder from the app's navigation."), r.err) // F-12: the message, no E/R shorthand
  assert.throws(() => coverageSummary(run), /No map\.md/) // F-12: the exported function too
})

test('R-03: a map.md seeded by E docs parses to one row per section, all unvisited before any snap', async () => {
  const llms = ['# Acme', '## Getting started', '- [Welcome](/docs/a)', '## Projects', '- [Create](/docs/b)', '- [Archive](/docs/c)'].join('\n')
  const server = await serve({ root: 'docs-server', routes: { '/llms.txt': () => ({ type: 'text/plain', body: llms }), '/robots.txt': () => ({ status: 404, body: '' }) } })
  try {
    const run = join(tmp('dt-cov-'), 'run')
    const d = await explore(['docs', server.url + '/', run], env)
    assert.equal(d.code, 0, d.err)
    const c = coverageSummary(run)
    assert.deepEqual(c.rows.map((r) => r.area), ['Getting started', 'Projects']) // R-03: docs order
    assert.deepEqual([c.visited, c.unvisited, c.pct], [0, 2, 0])
    writeFileSync(join(run, 'snaps.jsonl'), JSON.stringify({ index: 1, name: 'projects · list', url: server.url + '/p' }) + '\n')
    assert.equal(coverageSummary(run).pct, 50) // R-03: a snap named after the area visits it
  } finally {
    await server.close()
  }
})

test('R-03: parseMap reads hand-written rows too (unquoted cells, extra spaces)', () => {
  const rows = parseMap('| Area | Where | States to see | Source | Status |\n|---|---|---|---|---|\n| Projects list | /projects · sidebar "Projects" | list | help: /articles/123 | snap 07, 08 |\n')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].area, 'Projects list')
  assert.deepEqual(rows[0].where, ['/projects', 'sidebar "Projects"'])
  assert.equal(rows[0].status, 'snap 07, 08')
})

test('B5: the Where cell splits on ·, commas and semicolons, and each part matches on whole words', () => {
  const rows = parseMap('| Area | Where | States | Source | Status |\n| --- | --- | --- | --- | --- |\n| Pull requests | Repo tabs → Pull requests, /pulls; "Files changed" · Checks |  | docs | unvisited |\n| Notes | Notebook | | docs | unvisited |\n')
  assert.deepEqual(rows[0].where, ['Repo tabs → Pull requests', '/pulls', 'Files changed', 'Checks']) // B5
  const c = coverageSummary(runWith('| Area | Where | States | Source | Status |\n| --- | --- | --- | --- | --- |\n| PRs | Sidebar, files changed; diff |  | docs | unvisited |\n| Notes | note |  | docs | unvisited |\n', [
    { index: 1, name: 'pull request · files changed', url: 'https://x.test/a' },
    { index: 2, name: 'notebook list', url: 'https://x.test/notebooks' },
  ]))
  assert.deepEqual(c.rows.map((r) => [r.area, r.state]), [['PRs', 'visited'], ['Notes', 'unvisited']]) // B5: "files changed" matched as a part; "note" is not "notebook"
})

test('C5: a Where path matches a contiguous run of segments anywhere in the URL path', () => {
  const segs = (u) => new URL(u).pathname.toLowerCase().split('/').filter(Boolean)
  assert.equal(pathMatch('/v/g', segs('https://app.acme.io/9012345/v/g/abc')), true) // C5: anywhere
  assert.equal(pathMatch('/v/g', segs('https://app.acme.io/v/x/g')), false) // C5: contiguous
  assert.equal(pathMatch('/cli/…/changes', segs('https://github.com/cli/cli/pull/15335/changes')), true) // C5: … stands for segments in between
  assert.equal(pathMatch('/settings', segs('https://x.test/settings/profile')), true) // the old prefix match still holds
  assert.equal(pathMatch('/set', segs('https://x.test/settings')), false) // whole segments only
  const c = coverageSummary(runWith('| Area | Where | States | Source | Status |\n| --- | --- | --- | --- | --- |\n| Lists | /v/l |  | docs | unvisited |\n| PR files | /cli/cli/pull/15335 · /…/changes |  | docs | unvisited |\n', [
    { index: 1, name: 'one', url: 'https://app.acme.io/9012345/v/l/6-901' },
    { index: 2, name: 'two', url: 'https://github.com/cli/cli/pull/15335/changes' },
  ]))
  assert.deepEqual(c.rows.map((r) => r.state), ['visited', 'visited']) // C5
})

test('C5: a skip reason with parentheses is shown whole', async () => {
  const reason = 'skipped: paid plan (Business tier and up, not in this account; the docs show it under Settings (Admin) only) and it needs real customer data'
  const run = runWith(MAP.replace('e.g. "Plans" | unvisited |', `e.g. "Plans" | ${reason} |`))
  const r = await explore(['coverage', run], env)
  assert.ok(r.out.includes(`- "Billing" (${reason})`), r.out) // C5: not cut at 120 characters or at a parenthesis
})
