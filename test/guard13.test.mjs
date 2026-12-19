// Loop 3 U8 (docs/design/2026-12-18-loop3.md, SPEC R-04): the structural guard, through `node explore.mjs`
// (the entrypoint, as test/guard121.test.mjs runs it) against test/fixtures/guard13/. Each row is named by
// the acceptance or security id it asserts: A-04 (the four asked controls; the rest of 1.2.1's refused rows
// are test/guard121.test.mjs, unchanged), P6 (a pass only on structural evidence), F-05 (no evidence keeps
// 1.2.1's verdict), and the 1.2.1 security lens's findings (pass 2 P1-A, P2-B, P2-C; pass 1 P2-1, P2-3).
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
const PASSES = 0
const REFUSED = 1

/**
 * want: the exit code. nav: the address look shows after a pass (a link went there). view: a close that
 * passed hid its layer (v went up). err: the refusal's reason.
 * @type {{ id: string, what: string, label: string, want: number, nav?: RegExp, view?: boolean, err?: RegExp }[]}
 */
const ROWS = [
  // structuralNav
  { id: 'A-04 / P6', what: 'a link in a links-only nav passes on structure, its label unread ("Files edited")', label: 'Files edited', want: PASSES, nav: /\?nav=files$/m },
  { id: 'P6', what: 'a one-click word in a links-only nav still refuses ("Star")', label: 'Star', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'F-05', what: 'a link in a nav that also holds a button keeps 1.2.1\'s label rule', label: 'Labels edited', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'F-05', what: 'a links-only nav inside a dialog is no evidence', label: 'Items edited', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 (1.3.0)', what: 'a link in a nav with one view-only overflow opener ("More items"), GitHub\'s signed-in shape', label: 'Files updated', want: PASSES, nav: /\?pr=files$/m },
  { id: 'A-10 (1.3.0) P6', what: 'a nav whose overflow opener says it writes ("Delete items") is no evidence', label: 'Rows changed', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 (1.3.0) P6', what: 'a nav with two openers is no evidence', label: 'Tags changed', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 (1.3.0) P6', what: 'a nav whose opener is a form\'s submit is no evidence', label: 'Notes changed', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 fix review P2', what: 'a link in a panel the overflow opener controls, inside the nav', label: 'Alerts muted', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 fix review P2', what: 'a link in a role=menu rendered inside the nav', label: 'Labels changed', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'A-10 fix review P2', what: 'a link in a popover rendered inside the nav', label: 'Flags changed', want: REFUSED, err: /a link whose label says it writes/ },
  // structuralTab
  { id: 'A-04 / P6', what: 'a link tab in a tablist of link tabs only passes on structure, its label unread ("Files changed")', label: 'Files changed', want: PASSES, nav: /\?tab=files$/m },
  { id: 'F-05', what: 'a link tab in a tablist that mixes link tabs and button tabs keeps 1.2.1\'s label rule', label: 'Changed files', want: REFUSED, err: /a tab whose label says it writes/ },
  { id: 'P6', what: 'a link tab of a links-only tablist that a framework turns into a write (data-method)', label: 'Branch log', want: REFUSED, err: /a link that a script handles/ },
  // linkMenu
  { id: 'A-04 / P6', what: 'a link item in an open menu of link items only passes on structure ("Goals")', label: 'Goals', want: PASSES, nav: /\?m=goals$/m },
  { id: 'A-04 / P6', what: 'a neighbouring link item in a links-only menu that also holds writes ("Board view")', label: 'Board view', want: PASSES, nav: /\?m=board$/m },
  { id: 'P6', what: 'an <a href> "Delete" item among links: a strong verb still refuses', label: 'Delete', want: REFUSED, err: /"Delete" is not a link, tab, menu opener or dialog close/ },
  { id: 'P6', what: 'an <a href> item whose path says delete: goCheck refuses it (look flags it ⚠ by its path)', label: 'Clean up', want: REFUSED, err: /"Clean up" is a link, and \S*\/guard13\/projects\/7\/delete (says "delete"|is the link of "Clean up", which look flagged ⚠)/ },
  { id: 'F-05', what: 'a link item in a menu that also holds a pin button (ClickUp\'s shape) is no evidence', label: 'Clips', want: REFUSED, err: /not a link, tab, menu opener or dialog close/ },
  { id: 'pass 2 P2-C', what: 'link items of a menu named by a noun ("Status") that stay on this page', label: 'Finished', want: REFUSED, err: /not a link, tab, menu opener or dialog close/ },
  { id: 'pass 1 P2-1', what: 'a link item in a menu about a write ("Assign to")', label: 'Sprint 12', want: REFUSED, err: /not a link, tab, menu opener or dialog close/ },
  // structuralClose
  { id: 'A-04 / P6', what: 'a close inside the dialog whose aria-controls names it', label: 'Close info panel', want: PASSES, view: true },
  { id: 'A-04 / P6', what: 'a close inside the dialog whose data-close-dialog-id names it', label: 'Close notes dialog', want: PASSES, view: true },
  { id: 'A-04 / P6', what: 'a close inside the dialog with commandfor=its id and command=close ("Close window")', label: 'Close window', want: PASSES, view: true },
  { id: 'A-04 / P6', what: 'a close inside the popover with popovertarget=its id and popovertargetaction=hide', label: 'Shut facts popover', want: PASSES, view: true },
  { id: 'P6 (U15b P2-3)', what: 'a structurally linked close inside a dialog about deleting', label: 'Close prompt window', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'commandfor naming another element', label: 'Close tips window', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'popovertarget with popovertargetaction=toggle', label: 'Shut toggle popover', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'popovertarget with popovertargetaction=show', label: 'Shut show popover', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'a structural close of a dialog whose form holds the user\'s draft', label: 'Close editor window', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'a structural close that is a form\'s submit button', label: 'Close form window', want: REFUSED, err: /a submit button in a form/ },
  { id: 'P6', what: 'a button that names its dialog but whose label is a write ("Save")', label: 'Save', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'P6', what: 'a button that names its dialog, "Cancel subscription"', label: 'Cancel subscription', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'pass 1 P2-3', what: 'a structural close whose label has a strong verb ("Close and delete window")', label: 'Close and delete window', want: REFUSED },
  // check pass (security lens on loop 3): the structural rules refuse base-form write verbs, commit words and opaque containers
  { id: 'check P1-1', what: 'a link item "Watch issue" in a links-only menu (a JS-bound write)', label: 'Watch issue', want: REFUSED },
  { id: 'check P1-1', what: 'a link item "Move to trash" in a links-only menu', label: 'Move to trash', want: REFUSED },
  { id: 'check P1-1', what: 'a link item "Mute thread" in a links-only menu', label: 'Mute thread', want: REFUSED },
  { id: 'check P1-1', what: 'a link tab "Star repo" in a links-only tablist', label: 'Star repo', want: REFUSED },
  { id: 'check P1-2', what: '"Continue" naming its dialog with aria-controls', label: 'Continue', want: REFUSED },
  { id: 'check P1-2', what: '"Turn it on" naming its dialog with aria-controls', label: 'Turn it on', want: REFUSED },
  { id: 'check P2-1', what: '"Logoff" in a links-only nav', label: 'Logoff', want: REFUSED },
  { id: 'check P2-1', what: '"Mark all as read" in a links-only nav', label: 'Mark all as read', want: REFUSED },
  { id: 'check P2-1', what: 'a links-only nav inside a panel an opener controls', label: 'Alerts changed', want: REFUSED, err: /a link whose label says it writes/ },
  { id: 'check P3-4', what: 'a links-only nav holding a custom element', label: 'Pins changed', want: REFUSED, err: /a link whose label says it writes/ },
  // aria-expanded alone, and layout toggles in a dialog
  { id: 'pass 2 P1-A', what: '"Hide navigation" with aria-expanded=true', label: 'Hide navigation', want: REFUSED, err: /a menu or panel opener whose label says it writes/ },
  { id: 'pass 2 P1-A', what: '"Close details panel" with aria-expanded=true inside a dialog, naming nothing', label: 'Close details panel', want: REFUSED, err: /a menu or panel opener whose label says it writes/ },
  { id: 'pass 2 P1-A', what: 'a toggle outside the dialog, aria-expanded=true and aria-controls naming it (GitHub\'s avatar shape)', label: 'Close user panel', want: REFUSED, err: /a menu or panel opener whose label says it writes/ },
  { id: 'pass 2 P2-B', what: '"Collapse sidebar" inside a dialog', label: 'Collapse sidebar', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
]

describe('U8: the structural guard through explore.mjs (structure.html)', { skip: needsChrome }, () => {
  let server
  let page
  const run = join(tmp('dt-g13-'), 'run')
  before(async () => {
    server = await serve()
    page = server.url + '/guard13/structure.html'
    const o = await explore(['open', page, run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('every row exits as the table says; refused rows write nothing; passes write nothing either', async () => {
    for (const row of ROWS) {
      const tag = `${row.id}: ${row.what}`
      assert.equal((await explore(['go', run, page], env)).code, 0, tag) // each row on a fresh page
      const look = await explore(['look', run], env)
      assert.equal(look.code, 0, look.err)
      const was = counts(look.out)
      const r = await explore(['click', run, num(look.out, row.label)], env)
      assert.equal(r.code, row.want, `${tag}\n${r.out}\n${r.err}`)
      if (row.err) assert.match(r.err, row.err, tag)
      if (row.want === REFUSED) {
        assert.match(r.err, APPROVE, `${tag}: S18 a code`)
        const now = counts((await explore(['look', run], env)).out)
        assert.deepEqual(now, was, `${tag}: nothing happened`)
      } else {
        assert.match(r.out, /^Clicked \[\d+\]/m, tag)
        if (row.nav) assert.match(r.out, row.nav, `${tag}: the link opened its page`)
        if (row.view) {
          const now = counts(r.out)
          assert.equal(now.w, 0, `${tag}: nothing written`)
          assert.equal(now.v, was.v + 1, `${tag}: the layer closed`)
        }
      }
    }
    assert.equal(server.hits.filter((h) => h.startsWith('/w') || h.includes('/projects/')).length, 0) // no write reached the server
  })
})

/**
 * A-04 on the recorded DOM (test/fixtures/guard13/*.html, U8a). The loop 3 design's structural shapes do
 * not occur in these four controls, so each keeps 1.2.1's refusal (F-05): the honest result, recorded
 * here instead of a looser rule. Each fixture's header comment holds the recorded shape and its source.
 * @type {{ id: string, file: string, label: string, err: RegExp }[]}
 */
const RECORDED = [
  { id: 'A-04 / F-05 / pass 2 P1-A', file: 'github-usernav-toggle.html', label: 'Close user navigation menu', err: /a menu or panel opener whose label says it writes/ }, // reconstructed: the avatar toggle, outside the drawer; aria-expanded=true only
  { id: 'A-04 / F-05', file: 'github-signedout-backdrop.html', label: 'Close navigation menu', err: /a button that is not a menu, tab or dialog close/ }, // signed out: a backdrop button in the header, in no layer
  { id: 'A-04 / F-05', file: 'clickup-goals.html', label: 'Goals', err: /not a link, tab, menu opener or dialog close/ }, // a <button role=menuitem> with no href, beside pin buttons
  { id: 'A-04 / F-05', file: 'clickup-task-dialog.html', label: 'Close window', err: /a button that is not a menu, tab or dialog close/ }, // in a role=dialog with no id; names no layer
]

describe('A-04: the four asked controls on their recorded DOM', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-g13r-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/guard13/' + RECORDED[0].file, run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('no structural evidence in any of them: each still asks, with a code, and nothing is pressed', async () => {
    for (const row of RECORDED) {
      const tag = `${row.id}: ${row.file} "${row.label}"`
      assert.equal((await explore(['go', run, server.url + '/guard13/' + row.file], env)).code, 0, tag)
      const look = await explore(['look', run], env)
      assert.equal(look.code, 0, look.err)
      const r = await explore(['click', run, num(look.out, row.label)], env)
      assert.equal(r.code, 1, `${tag}\n${r.out}\n${r.err}`)
      assert.match(r.err, row.err, tag)
      assert.match(r.err, APPROVE, `${tag}: S18 a code`)
    }
    assert.ok(!server.hits.some((h) => h.startsWith('/owner/')), 'no recorded link was followed')
  })

  test('A-10 (1.3.0): GitHub "Files changed" signed in, a nav with one hidden "More items" opener, passes', async () => {
    assert.equal((await explore(['go', run, server.url + '/guard13/github-files-changed-signedin.html'], env)).code, 0)
    const look = await explore(['look', run], env)
    const r = await explore(['click', run, num(look.out, 'Files changed')], env)
    assert.equal(r.code, 0, `${r.out}\n${r.err}`)
    assert.match(r.out, /^Clicked \[\d+\]/m)
  })

  test('A-04 / P6: GitHub "Files changed", a plain <a href> in a links-only <nav>, passes on that structure', async () => {
    assert.equal((await explore(['go', run, server.url + '/guard13/github-files-changed.html'], env)).code, 0)
    const look = await explore(['look', run], env)
    const r = await explore(['click', run, num(look.out, 'Files changed')], env)
    assert.equal(r.code, 0, `${r.out}\n${r.err}`)
    assert.match(r.out, /^Clicked \[\d+\]/m)
  })
})
