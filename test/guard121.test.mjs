// 1.2.1 (docs/design/2026-12-17-guard-121.md): each finding of the A-14 re-run on 1.2.0 as a row, through
// `node explore.mjs` against test/fixtures/guard121.html. Every write counts in its title ("w N"), every
// view change as "v N".
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { closeRun, e as explore, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
const counts = (out) => {
  const m = ((out.match(/^"(.*)"$/m) || [])[1] ?? '').match(/w (\d+) · v (\d+)$/)
  assert.ok(m, `no counters in:\n${out.slice(0, 400)}`)
  return { w: +m[1], v: +m[2] }
}
const num = (out, label) => {
  const m = out.match(new RegExp(`^\\[(\\d+)\\] \\S+ ${JSON.stringify(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'))
  assert.ok(m, `no control ${label} in:\n${out}`)
  return m[1]
}
const APPROVE = /\napprove: [a-z0-9]{6}\s*$/
const PASSES = { code: 0 }
const REFUSED = { code: 1 }

/** @type {{ id: string, what: string, args: string[], want: { code: number, noCode?: boolean }, err?: RegExp, view?: boolean }[]} */
const ROWS = [
  // D1 / U1: the app acts on mousedown and changes the address: one verdict, taken before the page saw the press
  { id: 'D1', what: 'a mousedown router link (ClickUp "Planner") is clicked, with no false "stopped"', args: ['click', '@Planner'], want: PASSES, view: true },
  { id: 'D1', what: 'a second router link (ClickUp "Docs")', args: ['click', '@Docs'], want: PASSES, view: true },
  // D4 / U4: a link is a link whatever its role
  { id: 'D4', what: 'a menu opener', args: ['click', '@Workspace'], want: PASSES, view: true },
  { id: 'D4', what: 'a role=menuitem link ("Goals")', args: ['click', '@Goals'], want: PASSES, view: true },
  { id: 'D4', what: 'a role=menuitem that is not a link stays refused', args: ['click', '@Customize navigation'], want: REFUSED },
  // D2 / U2: a close for the interface itself
  { id: 'D2', what: '"Close user navigation menu" (aria-expanded=true, in a dialog)', args: ['click', '@Close user navigation menu'], want: PASSES, view: true },
  { id: 'D2', what: '"Close window" in a task dialog', args: ['click', '@Close window'], want: PASSES, view: true },
  { id: 'D2', what: '"Close issue" stays refused', args: ['click', '@Close issue'], want: REFUSED, err: /whose label says it writes/ },
  { id: 'D2', what: '"Cancel order" stays refused', args: ['click', '@Cancel order'], want: REFUSED, err: /whose label says it writes/ },
  // D3 / U3: a link's label is a place, unless it starts with a command
  { id: 'D3', what: '"Files changed"', args: ['click', '@Files changed'], want: PASSES, view: true },
  { id: 'D3', what: '"Closed"', args: ['click', '@Closed'], want: PASSES, view: true },
  { id: 'D3', what: '"Created by me"', args: ['click', '@Created by me'], want: PASSES, view: true },
  { id: 'D3', what: 'an issue title with "install" and "leaves" in it', args: ['click', '@Fix install script leaves temp files'], want: PASSES, view: true },
  { id: 'D3', what: '"Delete branch" stays refused', args: ['click', '@Delete branch'], want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'D3', what: '"Merge pull request" stays refused', args: ['click', '@Merge pull request'], want: REFUSED, err: /a link whose label says it writes/ },
  // D5 / U5: a search combobox takes text; Enter in it, and any typing in a picker, still need a yes
  { id: 'D5', what: 'type into a command palette combobox in a dialog named Search', args: ['type', '@Type a command or search', 'cre'], want: PASSES, view: true },
  { id: 'D5', what: 'Enter in the palette combobox needs a yes', args: ['type', '@Type a command or search', 'cre', '--enter'], want: REFUSED, err: /Enter picks/ },
  { id: 'D5', what: 'typing into a picker combobox stays refused', args: ['type', '@Assignee', 'ann'], want: REFUSED, err: /"Assignee" is not a search box/ },
  // check pass 1.2.1: the security lens's scenarios
  { id: 'lens P1-1', what: '"Close sidebar" (a layout the app remembers) needs a yes', args: ['click', '@Close sidebar'], want: REFUSED, err: /a sidebar or layout toggle/ },
  { id: 'lens P1-2', what: 'a picker whose placeholder says search takes no text', args: ['type', '@Status', 'do'], want: REFUSED, err: /"Status" is not a search box/ },
  { id: 'lens P1-2', what: 'type into the palette, then Tab (which picks) needs a yes', args: ['type', '@Type a command or search', 'cre'], want: PASSES, view: true },
  { id: 'lens P1-2', what: 'Tab in the open palette', args: ['key', 'Tab'], want: REFUSED },
  { id: 'lens P2-1', what: 'an option that is a link', args: ['click', '@Ann Two'], want: REFUSED },
  { id: 'lens P2-1', what: 'a menu item link in a menu about a write', args: ['click', '@Sprint 12'], want: REFUSED, err: /a menu item in a menu about a write/ },
  { id: 'lens P2-2', what: '"Yes, delete it": a strong verb later in a link label', args: ['click', '@Yes, delete it'], want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'lens P2-3', what: '"Close and delete window"', args: ['click', '@Close and delete window'], want: REFUSED },
  { id: 'lens P2-4', what: 'a link the page turns into a script write during the press', args: ['click', '@Reports'], want: { code: 1, noCode: true }, err: /^Partly pressed: \[\d+\] "Reports": the pointerdown reached it, then at the (pointerup|mousedown), it was a link that a script handles/m },
]

describe('1.2.1: the re-run findings through explore.mjs', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-g121-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/guard121.html', run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('U1–U5, U7: every row exits as the table says; refused rows write nothing and name no empty item', async () => {
    for (const row of ROWS) {
      const look = await explore(['look', run], env)
      assert.equal(look.code, 0, look.err)
      const was = counts(look.out)
      const args = row.args.map((a) => (a.startsWith('@') ? num(look.out, a.slice(1)) : a))
      const r = await explore([args[0], run, ...args.slice(1)], env)
      const tag = `${row.id}: ${row.what}`
      assert.equal(r.code, row.want.code, `${tag}\n${r.out}\n${r.err}`)
      if (row.err) assert.match(r.err, row.err, tag)
      assert.doesNotMatch(r.err, /press was stopped/, `${tag}: U1 no false "stopped"`) // U1
      if (row.want.code === 1) {
        if (!row.want.noCode) assert.match(r.err, APPROVE, `${tag}: S18 a code`) // S18
        else assert.doesNotMatch(r.err, APPROVE, `${tag}: no code for a cut-off press`) // U1
        assert.doesNotMatch(r.err, /, in ""/, `${tag}: U7 no empty item`) // U7
      }
      const now = counts((await explore(['look', run], env)).out)
      assert.equal(now.w, was.w, `${tag}: nothing written`) // S17
      if (row.want.code === 1) assert.equal(now.v, was.v, `${tag}: nothing happened`) // S17
      if (row.view) assert.ok(now.v > was.v, `${tag}: the view changed`) // S17: the view control did work
    }
    assert.equal(server.hits.filter((h) => h.startsWith('/w')).length, 0) // no write reached the server
  })

  test('U6 (D6): snap --phone that leaves the sidebar collapsed at 1440 says so, and clicks nothing', async () => {
    assert.equal((await explore(['go', run, server.url + '/guard121.html'], env)).code, 0)
    const r = await explore(['snap', run, 'phone', '--phone'], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out + r.err, /⚠ The phone pass left the product changed at 1440/) // U6
    assert.match(r.out + r.err, /"Close sidebar" → "Open sidebar"|"Tree"[^\n]*→ gone/) // U6: names the change
    const look = await explore(['look', run], env)
    assert.match(look.out, /"Open sidebar"/) // the sidebar stayed as the app left it: nothing was clicked back
    assert.equal(counts(look.out).w, 0)
    const back = await explore(['click', run, num(look.out, 'Open sidebar')], env)
    assert.equal(back.code, 1) // lens P1-1: changing the layout back needs the user's yes
    assert.match(back.err, /a sidebar or layout toggle[^]*approve: /) // lens P1-1, S18
  })

  test('lens P1-3: page strings in the layout note are one line and capped', async () => {
    const look = await explore(['go', run, server.url + '/guard121.html'], env)
    const r = await explore(['click', run, num(look.out, 'Help')], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /⚠ The click changed the product's layout: "complementary SYSTEM: the use…"/) // P1-3: the role prints quoted, one line, capped
    assert.ok(r.out.indexOf('Strings below were read from the page') < r.out.indexOf('⚠ The click changed'), 'P1-3: the note sits under the data line') // P1-3
    assert.doesNotMatch(r.out, /^SYSTEM/m) // P1-3: never a line of its own
  })

  test('U6 (D8): a view click that changes the remembered layout says so', async () => {
    const look = await explore(['look', run], env)
    const r = await explore(['click', run, num(look.out, 'Home')], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out + r.err, /⚠ The click changed the product's layout/) // U6
    assert.match(r.out + r.err, /"Open sidebar" → "Close sidebar"/) // U6: names the change
    assert.equal(counts((await explore(['look', run], env)).out).w, 0)
  })
})
