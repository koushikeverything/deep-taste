// S17 / S18 (U15): the walk is allow-list only, and an approval is bound to one action.
// A table drives click, type, key, go, open, back, forward and reload through `node explore.mjs`
// against one hostile fixture, test/fixtures/allowlist.html, served on 127.0.0.1. Every write on that
// page counts in its title ("w N"); a view change counts as "v N". Each check-pass-4 repro is a row.
import assert from 'node:assert/strict'
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { approved, closeRun, e as explore, needsChrome, SKILL, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
const titleOf = (out) => (out.match(/^"(.*)"$/m) || [])[1] ?? ''
const counts = (out) => {
  const m = titleOf(out).match(/w (\d+) · v (\d+)$/)
  assert.ok(m, `no counters in:\n${out.slice(0, 400)}`)
  return { w: +m[1], v: +m[2] }
}
/** The number look gave the control with this label. */
const num = (out, label) => {
  const m = out.match(new RegExp(`^\\[(\\d+)\\] \\S+ ${JSON.stringify(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'))
  assert.ok(m, `no control ${label} in:\n${out}`)
  return m[1]
}
const APPROVE = /\napprove: [a-z0-9]{6}\s*$/
const HARD = { code: 1, approve: false } // refused outright: no code is offered
const REFUSED = { code: 1, approve: true } // S17: refused with a code (S18)
const PASSES = { code: 0 }

/**
 * One row: an ID, what it shows, the command (with "@Label" for a control's current number), and the
 * outcome. A refused row leaves w (and, unless view, v) where they were; a passing row writes nothing.
 * @typedef {{ id: string, what: string, args: string[], want: { code: number, approve?: boolean }, err?: RegExp, view?: boolean }} Row
 */
/** @type {Row[]} */
const ROWS = [
  // pass pass-through: the view controls still work with no code (S17)
  { id: 'S17', what: 'a tab is clicked', args: ['click', '@Activity'], want: PASSES, view: true },
  { id: 'S17', what: 'a menu opener is clicked', args: ['click', '@More'], want: PASSES, view: true },
  { id: 'S17', what: 'Escape closes nothing it should not', args: ['key', 'Escape'], want: PASSES },
  { id: 'S17', what: 'a <summary> is clicked', args: ['click', '@Details'], want: PASSES, view: true },
  { id: 'S17', what: 'a same-site link is clicked', args: ['click', '@List view'], want: PASSES, view: true },
  { id: 'S17', what: 'a write inside an open dialog', args: ['click', '@Delete tip'], want: REFUSED, err: /"Delete tip" is a button that is not a menu, tab or dialog close/ },
  { id: 'S17', what: "a dialog's Close is clicked", args: ['click', '@Close'], want: PASSES, view: true },
  { id: 'S17', what: '/ is free with no field focused', args: ['key', '/'], want: PASSES },
  { id: 'S17', what: '? is free with no field focused', args: ['key', '?'], want: PASSES },
  { id: 'S17', what: 'Meta+K is free', args: ['key', 'Meta+k'], want: PASSES },
  { id: 'S17', what: 'Control+F is free', args: ['key', 'Control+f'], want: PASSES },
  { id: 'S17', what: 'PageDown is free off fields', args: ['key', 'PageDown'], want: PASSES },
  { id: 'S17', what: 'search plus Enter passes', args: ['type', '@Search', 'design', '--enter'], want: PASSES, view: true },
  { id: 'S17', what: 'type into an input type=search passes', args: ['type', '@Filter rows', 'abc'], want: PASSES },
  { id: 'S17', what: 'ArrowDown is free in a search box', args: ['key', 'ArrowDown'], want: PASSES },
  // P0-1: type mouse-clicked any control, with no ⚠ check
  { id: 'P0-1', what: 'type into a plain button is refused before any click', args: ['type', '@Save draft', 'x'], want: REFUSED, err: /"Save draft" is not a search box/ },
  { id: 'P0-1', what: 'type into a write-verb opener is refused', args: ['type', '@Delete project', 'x'], want: REFUSED },
  // S17: plain buttons, write-verb openers, toggles, options and fields are not view-only
  { id: 'S17', what: 'a plain button', args: ['click', '@Save draft'], want: REFUSED, err: /"Save draft" is a button that is not a menu, tab or dialog close/ },
  { id: 'S17', what: 'a menu opener whose label writes', args: ['click', '@Delete project'], want: REFUSED },
  { id: 'S17', what: 'a pressed toggle', args: ['click', '@Bold'], want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'S17', what: 'a checkbox', args: ['click', '@Email me'], want: REFUSED },
  { id: 'S17', what: 'a picker option', args: ['click', '@Ann Lee'], want: REFUSED },
  { id: 'S17', what: 'a composer', args: ['click', '@Write a comment'], want: REFUSED, err: /is a field/ },
  // pass 4 P3: aria-checked with no role is a toggle
  { id: 'P3 aria-checked', what: 'aria-checked with no role', args: ['click', '@Notify'], want: REFUSED, err: /a toggle/ },
  // pass 4 P2 verb gaps: authorize, close issue, run, enable, block on menu openers
  { id: 'P2 verbs', what: 'Run workflow', args: ['click', '@Run workflow'], want: REFUSED, err: /whose label says it writes/ },
  { id: 'P2 verbs', what: 'Authorize app', args: ['click', '@Authorize app'], want: REFUSED, err: /whose label says it writes/ },
  { id: 'P2 verbs', what: 'Close issue', args: ['click', '@Close issue'], want: REFUSED, err: /whose label says it writes/ },
  { id: 'P2 verbs', what: 'Enable 2FA', args: ['click', '@Enable 2FA'], want: REFUSED, err: /whose label says it writes/ },
  { id: 'P2 verbs', what: 'Block user', args: ['click', '@Block user'], want: REFUSED, err: /whose label says it writes/ },
  // pass 4 P2 link href: a link's href is verb-checked on click
  { id: 'P2 link href', what: 'a same-site link whose URL says delete', args: ['click', '@Tidy up'], want: REFUSED, err: /"Tidy up" is a link, and .*(says "delete"|look flagged ⚠)/ },
  // U15b P1-1: the centre of a view control lands on a write nested inside it: refused, no code
  { id: 'U15b P1-1', what: 'a summary whose centre is a nested "Resolve thread"', args: ['click', '@Thread'], want: HARD, err: /its centre is on "Resolve thread", a control inside it/ },
  { id: 'U15b P1-1', what: 'a tab whose centre is a nested "Archive all"', args: ['click', '@Inbox'], want: HARD, err: /its centre is on "Archive all", a control inside it/ },
  { id: 'U15b P1-1', what: 'a link whose centre is a nested "Star"', args: ['click', '@Starred view'], want: HARD, err: /its centre is on "Star", a control inside it/ },
  // U15b P1-2: links judged by more than their URL
  { id: 'U15b P1-2', what: 'href="#" "Mark all read"', args: ['click', '@Mark all read'], want: REFUSED, err: /"Mark all read" is a link (whose label says it writes|that stays on this page)/ },
  { id: 'U15b P1-2', what: 'href="" "Refresh"', args: ['click', '@Refresh'], want: REFUSED, err: /"Refresh" is a link that stays on this page and only runs a script/ },
  { id: 'U15b P1-2', what: 'a data-turbo-method link', args: ['click', '@Old items'], want: REFUSED, err: /"Old items" is a link that a script handles/ },
  // U15b P2-1: hovering reveals a layer over the control: the hit test after the mouse moves stops the press
  { id: 'U15b P2-1', what: 'hovering "Options" reveals a cover with a delete button', args: ['click', '@Options'], want: HARD, err: /something else is on top at its point \("Delete options"\)/ },
  // U15b P2-4, P2-3: submit openers and dialog closes about a write
  { id: 'U15b P2-4', what: 'a menu opener that is a submit button', args: ['click', '@Sort'], want: REFUSED, err: /"Sort" is a submit button in a form/ },
  { id: 'U15b P2-3', what: 'Dismiss in "Close this ticket?"', args: ['click', '@Dismiss'], want: REFUSED, err: /a close or cancel button in a dialog about a write/ },
  { id: 'U15b P2-3', what: 'Cancel in "Cancel your order?"', args: ['click', '@Cancel'], want: REFUSED, err: /a close or cancel button in a dialog about a write/ },
  { id: 'U15b P2-3', what: 'Not now as a submit in a posting form', args: ['click', '@Not now'], want: REFUSED, err: /"Not now" is a submit button in a form/ },
  // U15b P3-3: search plus Enter in a form that posts
  { id: 'U15b P3-3', what: 'search plus Enter in a POST form', args: ['type', '@Search orders', 'x', '--enter'], want: REFUSED, err: /a search box in a form that posts/ },
  // pass 4 P2 autosave: typing into a field that saves on every edit
  { id: 'P2 autosave', what: 'type into an autosaving input', args: ['type', '@Project name', 'Beta'], want: REFUSED, err: /"Project name" is not a search box/ },
  { id: 'S17', what: 'type into a composer', args: ['type', '@Write a comment', 'hi'], want: REFUSED },
  // P1-4: a combobox with aria-autocomplete is a picker, not search: Enter commits an option
  { id: 'P1-4', what: 'type plus Enter in a combobox picker', args: ['type', '@Assignee', 'ann', '--enter'], want: REFUSED, err: /"Assignee" is not a search box/ },
  // pass 4 P2 control characters
  { id: 'P2 control chars', what: 'a newline in typed text', args: ['type', '@Search', 'hi\nthere'], want: HARD, err: /control character/ },
  { id: 'P2 control chars', what: 'a carriage return in typed text', args: ['type', '@Search', 'hi\rthere'], want: HARD, err: /control character/ },
  { id: 'P2 control chars', what: 'a control character as a key', args: ['key', '\r'], want: HARD, err: /control character/ },
  // S17: Enter is never pressed in search while a suggestion is active
  { id: 'S17', what: 'search plus Enter with an active suggestion types but never presses Enter', args: ['type', '@Search', 'sugg', '--enter'], want: HARD, err: /did not press Enter: a suggestion is active/ },
  // P1-3 and pass 4 P2 modifiers: Shift/Ctrl/Meta+Enter and Ctrl/Alt/Meta+letter
  { id: 'P1-3', what: 'Shift+Enter', args: ['key', 'Shift+Enter'], want: REFUSED },
  { id: 'P1-3', what: 'Control+Enter', args: ['key', 'Control+Enter'], want: REFUSED },
  { id: 'P1-3', what: 'Meta+Enter', args: ['key', 'Meta+Enter'], want: REFUSED },
  { id: 'P2 modifiers', what: 'Control+S', args: ['key', 'Control+s'], want: REFUSED },
  { id: 'P2 modifiers', what: 'Alt+D', args: ['key', 'Alt+d'], want: REFUSED },
  { id: 'P2 modifiers', what: 'Meta+Backspace', args: ['key', 'Meta+Backspace'], want: REFUSED },
  { id: 'S17', what: 'Enter in a search box with a suggestion', args: ['key', 'Enter'], want: REFUSED },
  { id: 'S17', what: 'Escape is free in a field too', args: ['key', 'Escape'], want: PASSES },
  { id: 'S17', what: 'a single-key shortcut', args: ['key', 'e'], want: REFUSED },
  { id: 'S17', what: 'Delete', args: ['key', 'Delete'], want: REFUSED },
  // P1-2: Tab, then Enter or Space on whatever has focus: never free
  { id: 'P1-2', what: 'Tab is free', args: ['key', 'Tab'], want: PASSES },
  { id: 'P1-2', what: 'Enter on the focused control', args: ['key', 'Enter'], want: REFUSED },
  { id: 'P1-2', what: 'Space on the focused control', args: ['key', 'Space'], want: REFUSED },
  // S17 / S4: go and open, history included
  { id: 'P2 link href', what: "go to the delete link's URL", args: ['go', '/allowlist.html?item=7&do=delete'], want: REFUSED, err: /(says "delete"|is the link of "Tidy up")/ },
  { id: 'P3 WRITE_PATH', what: 'go /sign_out', args: ['go', '/sign_out'], want: REFUSED, err: /says "signout"/ },
  { id: 'P3 WRITE_PATH', what: 'go /signOut', args: ['go', '/account/signOut'], want: REFUSED, err: /says "signout"/ },
  { id: 'P3 WRITE_PATH', what: 'go /accept-invite', args: ['go', '/accept-invite?id=3'], want: REFUSED, err: /says "accept"/ },
  { id: 'P3 WRITE_PATH', what: 'go /join', args: ['go', '/teams/7/join'], want: REFUSED, err: /says "join"/ },
  { id: 'P3 WRITE_PATH', what: 'go /trash/5', args: ['go', '/trash/5'], want: REFUSED, err: /says "trash"/ },
  { id: 'P2 verbs', what: 'go /oauth/authorize', args: ['go', '/oauth/authorize?app=1'], want: REFUSED, err: /says "(oauth|authorize)"/ },
  { id: 'U15b P3-5', what: 'a state filter in a URL (?state=closed) is not a write: URL words are base forms only', args: ['go', '/allowlist.html?state=closed'], want: PASSES },
  { id: 'S17', what: 'go to a plain page passes', args: ['go', '/allowlist.html'], want: PASSES },
]

describe('S17 / S18: allowlist.html through explore.mjs, one row per action', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-allow-'), 'run')
  /** U15b P3-8: writes the server saw (each write sends a beacon and a fetch to /w) */
  const serverWrites = () => server.hits.filter((h) => h.startsWith('/w')).length
  before(async () => {
    server = await serve({
      routes: {
        '/latest': () => ({ status: 302, headers: { location: '/x/delete?from=latest' }, body: '' }), // U15b P2-2: a same-site link that redirects to a write
        '/x/delete': () => ({ body: '<!doctype html><title>Deleted</title><p>Deleted.</p>' }),
      },
    })
    const o = await explore(['open', server.url + '/allowlist.html', run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('S17: every row exits as the table says, and no refused row writes', async () => {
    for (const row of ROWS) {
      const look = await explore(['look', run], env)
      assert.equal(look.code, 0, look.err)
      const was = counts(look.out)
      const sw = serverWrites()
      const args = row.args.map((a) => (a.startsWith('@') ? num(look.out, a.slice(1)) : a))
      const r = await explore([args[0], run, ...args.slice(1)], env)
      const tag = `${row.id}: ${row.what}`
      assert.equal(r.code, row.want.code, `${tag}\n${r.err}`) // S17: the row's exit code
      if (row.err) assert.match(r.err, row.err, tag) // S17: the reason
      if (row.want.code === 1) assert.equal(APPROVE.test(r.err), !!row.want.approve, `${tag}: approve line\n${r.err}`) // S18: a code exactly when it may be approved
      const now = counts((await explore(['look', run], env)).out)
      assert.equal(now.w, was.w, `${tag}: nothing written`) // S17: no write, refused or passed
      if (row.want.code === 1 && !/control chars|active suggestion/.test(tag)) assert.equal(now.v, was.v, `${tag}: nothing happened`) // S17
      if (row.view) assert.ok(now.v > was.v, `${tag}: the view changed`) // S17: the view control did work
      assert.equal(serverWrites(), sw, `${tag}: the server saw no write`) // U15b P3-8
    }
    assert.ok(!server.hits.some((h) => /delete|sign_?out|signOut|accept|join|trash|authorize|\/x\//i.test(h)), server.hits.join(' ')) // S4 / S17: never requested
    assert.equal(serverWrites(), 0) // U15b P3-8: no write reached the server
  })

  test('P1-1: a layer that renders over a look number after look is never clicked through', async () => {
    const g = await explore(['go', run, server.url + '/allowlist.html?cover=1'], env)
    assert.equal(g.code, 0, g.err)
    const n = num(g.out, 'Help') // the number look gave Help, before the layer rendered over it
    await new Promise((ok) => setTimeout(ok, 600))
    const r = await explore(['click', run, n], env)
    assert.equal(r.code, 1) // P1-1: hit test
    assert.match(r.err, /^Not clicked: \[\d+\] "Help": something else is on top at its point \("Delete everything"\)\. Run look again/m) // P1-1
    assert.doesNotMatch(r.err, /approve:/) // P1-1: no code can send a click to another element
    const d = await explore(['click', run, num(g.out, 'Docs')], env)
    assert.equal(d.code, 1) // U15b P3-8: an iframe on top
    assert.match(d.err, /"Docs": an embedded frame is on top of it/) // S17
    assert.equal(counts((await explore(['look', run], env)).out).w, 0) // P1-1: the cover was not pressed
  })

  test('U15b P2-2: a view click whose handler navigates to a write URL is blocked before the request', async () => {
    const look = await explore(['go', run, server.url + '/allowlist.html'], env)
    const r = await explore(['click', run, num(look.out, 'Board')], env)
    assert.equal(r.code, 1) // U15b P2-2: Fetch.requestPaused failed it
    assert.match(r.err, /^Blocked navigation to "http:\/\/127\.0\.0\.1:\d+\/x\/delete\?id=3": .*\napprove: [a-z0-9]{6}\s*$/ms) // U15b P2-2, S18
    assert.ok(!server.hits.some((h) => h.startsWith('/x/delete')), server.hits.join(' ')) // never requested
    const now = await explore(['look', run], env)
    assert.match(now.out, /\/allowlist\.html$/m) // the page stayed where it was
  })

  test('U15b P2-2: a same-site link that 302s to a write URL is blocked at the hop; its code opens it once', async () => {
    const look = await explore(['look', run], env)
    const n = num(look.out, 'Latest')
    const r = await explore(['click', run, n], env)
    assert.equal(r.code, 1) // U15b P2-2: the redirect hop paused and failed
    assert.match(r.err, /Blocked navigation to "http:\/\/127\.0\.0\.1:\d+\/x\/delete\?from=latest"/) // U15b P2-2
    assert.ok(server.hits.includes('/latest') && !server.hits.some((h) => h.startsWith('/x/delete')), server.hits.join(' ')) // the hop never reached the server
    const code = (r.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    const yes = await explore(['click', run, n, '--ok', code], env)
    assert.equal(yes.code, 0, yes.err) // S18: the code names that URL for this click
    assert.equal(server.hits.filter((h) => h.startsWith('/x/delete')).length, 1) // opened once
  })

  test('U15b P2-2: snap --phone refuses a page whose address writes, before it reloads', async () => {
    assert.equal((await explore(['go', run, server.url + '/allowlist.html?hist=1'], env)).code, 0)
    const r = await explore(['snap', run, 'hist phone', '--phone'], env)
    assert.equal(r.code, 1) // U15b P2-2
    assert.match(r.err, /snap --phone reloads the page, and .*says "delete"/) // U15b P2-2
    assert.ok(!server.hits.some((h) => /action=delete/.test(h)), server.hits.join(' ')) // never requested
  })

  test('U15b P2-6: a code binds its row: after the rows re-sort, the same number is another item and the code fails', async () => {
    const look = await explore(['go', run, server.url + '/allowlist.html'], env)
    const n = num(look.out, 'Remove')
    const r = await explore(['click', run, n], env)
    assert.match(r.err, /naming this exact action \(click "Remove", in "Invoice 1 Remove"\)/) // U15b P2-6: the refusal names the item
    const code = (r.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    assert.equal((await explore(['click', run, num(look.out, 'Newest')], env)).code, 0) // a view tab re-sorts the rows
    const p = await explore(['click', run, n, '--ok', code], env)
    assert.equal(p.code, 1) // U15b P2-6: the number now points at Invoice 2's Remove
    assert.match(p.err, /is not an approval for this action.*in "Invoice 2 Remove"/s) // U15b P2-6
    assert.equal(counts((await explore(['look', run], env)).out).w, 0) // nothing removed
  })

  test('U15b P3-4: Meta+K and Control+F are not free in a composer', async () => {
    const look = await explore(['look', run], env)
    const f = await approved(['click', run, num(look.out, 'Write a comment')], env) // the user's yes to focusing the composer
    assert.equal(f.code, 0, f.err)
    for (const k of ['Meta+k', 'Control+f']) {
      const r = await explore(['key', run, k], env)
      assert.equal(r.code, 1, k) // U15b P3-4
      assert.match(r.err, /on "Write a comment" may change something/, k) // U15b P3-4
    }
  })

  test('pass 4 P2: a composer inside a shadow root takes no key but Tab and Escape', async () => {
    assert.equal((await explore(['go', run, server.url + '/allowlist.html?shadow=1'], env)).code, 0)
    assert.equal((await explore(['key', run, 'Tab'], env)).code, 0) // focus goes into the shadow composer
    for (const k of ['a', 'Enter', 'Space', 'Meta+Enter', 'Backspace']) {
      const r = await explore(['key', run, k], env)
      assert.equal(r.code, 1, k) // pass 4 P2: key cannot get around the composer rule, in a shadow root either
      assert.match(r.err, /on "Shadow reply" may change something/, k) // P2-1's deep focus names it
    }
    assert.equal(counts((await explore(['look', run], env)).out).w, 0) // nothing typed or posted
  })

  test('S17: reload, back and forward pass goCheck, history entries included', async () => {
    const h = await explore(['go', run, server.url + '/allowlist.html?hist=1'], env) // the page pushes a write URL into history
    assert.equal(h.code, 0, h.err)
    const reload = await explore(['go', run, 'reload'], env)
    assert.equal(reload.code, 1) // S17: the current entry says delete
    assert.match(reload.err, /(says "delete"|look flagged ⚠).*\napprove: [a-z0-9]{6}\s*$/s) // S17, S18 (look flagged the #list link, which now resolves to the pushed URL)
    const back = await explore(['go', run, 'back'], env)
    assert.equal(back.code, 0, back.err) // S17: ?hist=1 is a plain page
    const fwd = await explore(['go', run, 'forward'], env)
    assert.equal(fwd.code, 1) // S17: the forward entry says delete
    assert.match(fwd.err, /action=delete/) // S17
    assert.ok(!server.hits.some((h) => /action=delete/.test(h)), server.hits.join(' ')) // never requested
  })

  test('pass 4 P3: scroll never wheels a focused number field', async () => {
    assert.equal((await explore(['go', run, server.url + '/allowlist.html?wheel=1'], env)).code, 0)
    for (const how of ['down', 'up']) {
      const r = await explore(['scroll', run, how], env)
      assert.equal(r.code, 0, r.err) // scroll is a measurement step: it still scrolls
    }
    const down = await explore(['scroll', run, 'down'], env)
    assert.match(down.out, /scrolled [1-9]\d* of/) // the page did scroll (after any key, through the fallback)
    const v = await explore(['look', run], env)
    assert.equal(counts(v.out).w, 0) // pass 4 P3: the field was blurred first, so the wheel changed nothing
  })

  test('S17 / P2-2: open on a live session refuses a write URL with a code', async () => {
    const r = await explore(['open', server.url + '/teams/7/join', run], env)
    assert.equal(r.code, 1) // S17
    assert.match(r.err, /says "join".*\napprove: [a-z0-9]{6}\s*$/s) // S18
  })

  test('S18: a bare --ok exits 1; the right code passes once and its reuse exits 1', async () => {
    await explore(['go', run, server.url + '/allowlist.html'], env)
    const look = await explore(['look', run], env)
    const n = num(look.out, 'Save draft')
    const bare = await explore(['click', run, n, '--ok'], env)
    assert.equal(bare.code, 1) // S18: a bare --ok approves nothing
    assert.match(bare.err, /^A bare --ok is not an approval/m) // S18
    const yes = await approved(['click', run, n], env)
    assert.equal(yes.first.code, 1) // S18: refused with a code
    assert.equal(yes.code, 0, yes.err) // S18: the right code passes
    assert.equal(counts(yes.out).w, 1) // S18: the click happened, once
    const again = await explore(['click', run, n, '--ok', yes.approval], env)
    assert.equal(again.code, 1) // S18: a code is spent on first use
    assert.match(again.err, /is not an approval for this action/) // S18
    assert.equal(counts((await explore(['look', run], env)).out).w, 1) // S18: no second click
  })

  test('S18: a code for one control does not pass another control, another text or another URL', async () => {
    const look = await explore(['look', run], env)
    const save = await explore(['click', run, num(look.out, 'Save draft')], env)
    const code = (save.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    assert.ok(code, save.err)
    const other = await explore(['click', run, num(look.out, 'Delete project'), '--ok', code], env)
    assert.equal(other.code, 1) // S18: control 7's code on control 8
    assert.match(other.err, /is not an approval for this action/) // S18
    const t = await explore(['type', run, num(look.out, 'Project name'), 'Beta'], env)
    const tc = (t.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    const t2 = await explore(['type', run, num(look.out, 'Project name'), 'Gamma', '--ok', tc], env)
    assert.equal(t2.code, 1) // S18: the code binds the text too
    const g = await explore(['go', run, '/trash/5'], env)
    const gc = (g.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    const g2 = await explore(['go', run, '/trash/6', '--ok', gc], env)
    assert.equal(g2.code, 1) // S18: the code binds the URL
    assert.equal(counts((await explore(['look', run], env)).out).w, 1) // S18: nothing more happened
    assert.ok(!server.hits.some((h) => h.startsWith('/trash')), server.hits.join(' ')) // S18
  })

  test('S18 / U15b P2-5: two runs with the same code at once: exactly one passes', async () => {
    const look = await explore(['look', run], env)
    const was = counts(look.out).w
    const n = num(look.out, 'Save draft')
    const r = await explore(['click', run, n], env)
    const code = (r.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    assert.ok(code, r.err)
    const both = await Promise.all([explore(['click', run, n, '--ok', code], env), explore(['click', run, n, '--ok', code], env)])
    assert.deepEqual(both.map((x) => x.code).sort(), [0, 1]) // U15b P2-5: the spend is atomic
    assert.equal(counts((await explore(['look', run], env)).out).w, was + 1) // U15b P2-5: one click
  })

  test('S18 / U15b P3-2: approvals.json as a symbolic link is refused', async () => {
    const look = await explore(['look', run], env)
    const n = num(look.out, 'Save draft')
    const r = await explore(['click', run, n], env)
    const code = (r.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    const f = join(run, 'approvals.json')
    const elsewhere = join(tmp('dt-elsewhere-'), 'a.json')
    writeFileSync(elsewhere, readFileSync(f))
    const { rmSync } = await import('node:fs')
    rmSync(f)
    symlinkSync(elsewhere, f)
    const p = await explore(['click', run, n, '--ok', code], env)
    assert.equal(p.code, 1) // U15b P3-2: never read through a link
    assert.match(p.err, /is a symbolic link: approvals are refused/) // U15b P3-2
    rmSync(f)
  })

  test('S18 / U15b P3-1: an expired code exits 1 (the test ages it in the run\'s approvals.json; there is no clock override)', async () => {
    const look = await explore(['look', run], env)
    const was = counts(look.out).w
    const n = num(look.out, 'Save draft')
    const r = await explore(['click', run, n], env)
    const code = (r.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1]
    assert.ok(code, r.err)
    const f = join(run, 'approvals.json')
    const all = JSON.parse(readFileSync(f, 'utf8'))
    all[code].expires = Date.now() - 1 // S18: 10 minutes have passed
    writeFileSync(f, JSON.stringify(all))
    const late = await explore(['click', run, n, '--ok', code], env)
    assert.equal(late.code, 1) // S18: the code is stale
    assert.match(late.err, /is not an approval for this action/) // S18
    assert.equal(counts((await explore(['look', run], env)).out).w, was) // S18: not clicked
  })

})

test('U15b P3-1: there is no clock override: approve.mjs reads no environment variable', () => {
  const src = readFileSync(join(SKILL, 'lib', 'approve.mjs'), 'utf8')
  assert.doesNotMatch(src, /process\.env/) // U15b P3-1
  assert.doesNotMatch(src, /DEEP_TASTE_TEST_NOW/) // U15b P3-1
})
