// R-11 (U9), D10, S14, S17: ⚠ marks every control that is not view-only (deny by default), S14's verbs
// narrow view-only, and a key is guarded like its control.
// Everything runs the way the agent does: `node explore.mjs look` and `key` on
// test/fixtures/toolbar.html, served on 127.0.0.1.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { approved, closeRun, e as explore, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
/** look's control lines as { label: flagged } */
const flags = (out) => Object.fromEntries([...out.matchAll(/^\[\d+\] \S+ "([^"]*)"(.*)$/gm)].map(([, label, rest]) => [label, rest.includes('⚠')]))

describe('toolbar.html through explore.mjs', { skip: needsChrome }, () => {
  let server
  let look
  const run = join(tmp('dt-controls-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/toolbar.html', run], env)
    assert.equal(o.code, 0, o.err)
    look = await explore(['look', run], env)
    assert.equal(look.code, 0, look.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('S14: Delete, Send, Publish, Pay and Invite are flagged ⚠ even with aria-haspopup, aria-expanded or role=tab', () => {
    const f = flags(look.out)
    for (const l of ['Delete', 'Send', 'Publish', 'Pay', 'Invite']) assert.equal(f[l], true, `S14: ${l} must stay flagged`)
  })

  test('S8: approve, confirm, reset and disconnect are strong: flagged ⚠ with aria-expanded, aria-haspopup or role=tab', () => {
    const f = flags(look.out)
    for (const l of ['Approve', 'Confirm', 'Reset', 'Disconnect']) assert.equal(f[l], true, `S8: ${l} must stay flagged`) // S8
  })

  test('T2 / S17: one-click writes and setting toggles are ⚠, and so is a checkbox in a filter group (deny by default)', () => {
    const f = flags(look.out)
    for (const l of ['New page', 'Add task', 'Duplicate', 'Star', 'Email notifications']) assert.equal(f[l], true, `T2: ${l} must be flagged`) // T2
    assert.equal(f['Show done'], true) // S17: a toggle is never view-only now
  })

  test('T2: a click on each without a code is refused, and the click counter stays 0', async () => {
    for (const l of ['New page', 'Add task', 'Duplicate', 'Star', 'Email notifications']) {
      const r = await explore(['click', run, l], env)
      assert.equal(r.code, 1, l) // T2: refused
      assert.match(r.err, /E presses only view-only controls .*\napprove: [a-z0-9]{6}\s*$/s, l) // T2, S17, S18
    }
    const after = await explore(['look', run], env)
    assert.match(after.out, /^"Toolbar fixture · clicks 0 · published 0"$/m) // T2: nothing clicked
  })

  test('S14 / P2-4: "+ New", "＋ Add" and an unnamed "(icon: create-task)" are ⚠; so are a listbox option, a pressed button, a slider and a range', () => {
    const f = flags(look.out)
    for (const l of ['+ New', '＋ Add', '(icon: create-task)']) assert.equal(f[l], true, `P2-4: ${l} must be flagged`) // P2-4: leading symbols and the icon prefix are stripped
    for (const l of ['Ann Lee', 'Bold', 'Priority', 'Volume']) assert.equal(f[l], true, `P2-4: ${l} must be flagged`) // P2-4: custom selects and toggles
    assert.equal(f['Newest first'], true) // S17: a pressed button is a toggle, never view-only, in a sort group too
  })

  test('S14 / P2-4: a click on each without a code is refused, and the click counter stays 0', async () => {
    const fresh = await explore(['look', run], env)
    for (const l of ['+ New', '＋ Add', '(icon: create-task)', 'Ann Lee', 'Bold']) {
      const n = (fresh.out.match(new RegExp(`^\\[(\\d+)\\] \\S+ ${JSON.stringify(l).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm')) || [])[1]
      assert.ok(n, l)
      const r = await explore(['click', run, n], env)
      assert.equal(r.code, 1, l) // P2-4: refused
      assert.match(r.err, /E presses only view-only controls .*\napprove: [a-z0-9]{6}\s*$/s, l) // P2-4, S17, S18
    }
    const after = await explore(['look', run], env)
    assert.match(after.out, /^"Toolbar fixture · clicks 0 · published 0"$/m) // P2-4: nothing clicked
  })

  test('S17: More, Open sidebar (popup openers) and a tab are view-only; Share and plain buttons (Search, Filter, Planner, My Work) are not', () => {
    const f = flags(look.out)
    for (const l of ['More', 'Open sidebar', 'Overview']) assert.equal(f[l], false, `S17: ${l} only changes the view`) // S17
    assert.equal(f.Share, true) // U15b P3-5: "share" is a write verb, so its opener needs a code
    for (const l of ['Search ⌘ K', 'Filter', 'Planner', 'My Work']) assert.equal(f[l], true, `S17: ${l} is a plain button: deny by default`) // S17
  })


  test('S14: a write verb with no popup, and a submit inside a form, stay flagged', () => {
    const f = flags(look.out)
    assert.equal(f.Archive, true) // S14: strong verb, no popup
    assert.equal(f.Save, true) // D10: a submit counts when el.form is set
  })

  test('R-11: a shortcut is guarded like its control: Meta+Enter (Publish\'s) is refused, Meta+K (Search\'s) is not', async () => {
    const pub = await explore(['key', run, 'Meta+Enter'], env)
    assert.equal(pub.code, 1) // R-11: refused without --ok
    assert.match(pub.err, /"Meta\+Enter" is the shortcut of "Publish", which is not view-only, .*\(key "Publish"\).*\napprove: [a-z0-9]{6}\s*$/s) // R-11, S18: names the control
    const k = await explore(['key', run, 'Meta+k'], env)
    assert.equal(k.code, 0, k.err) // R-11: Search's shortcut is a view, like clicking Search
    assert.match(k.out, /^Open on top: listbox, dialog$/m) // the search dialog opened (the listbox is the P2-4 Assignee list, always shown)
    assert.match(k.out, /^"Toolbar fixture · clicks 0 · published 0"$/m) // S14: nothing was published, nothing clicked (S3: the title is quoted)
  })

  test('S17: a menu opener, a tab and a sidebar toggle are clicked with no code', async () => {
    for (const l of ['More', 'Overview', 'Open sidebar']) {
      const r = await explore(['click', run, l], env)
      assert.equal(r.code, 0, `${l}: ${r.err}`) // S17: view-only passes
    }
    assert.equal((await explore(['key', run, 'Escape'], env)).code, 0) // S17: Escape is free
  })
})

describe('U9: icon labels and rows (test/fixtures/u9-controls.html)', { skip: needsChrome }, () => {
  let server
  let look
  const run = join(tmp('dt-u9c-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/u9-controls.html', run], env)
    assert.equal(o.code, 0, o.err)
    look = await explore(['look', run], env)
    assert.equal(look.code, 0, look.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('U9 GitHub #8 icon buttons are named by their tool-tip, never by a hashed id or class', () => {
    assert.match(look.out, /^\[\d+\] button "Notifications"/m, look.out) // <tool-tip for=id>
    assert.match(look.out, /^\[\d+\] button "Create new…"/m, look.out) // [popovertarget] tooltip
    assert.match(look.out, /^\[\d+\] button "\(icon\)"/m, look.out) // nothing but hashes: no hint
    assert.doesNotMatch(look.out, /9n-Xk|_R_mf9_|css-1x2y3z/, look.out)
  })

  test('U9 Figma #9 rows, grid cells and tree items are listed, and clicking one still asks (viewWhy)', async () => {
    for (const [kind, l] of [['row', 'Cursor/Default'], ['row', 'Header frame'], ['treeitem', 'Page one'], ['gridcell', 'Brand kit'], ['gridcell', 'Wireframes']])
      assert.match(look.out, new RegExp(`^\\[\\d+\\] ${kind} "${l}".* ⚠`, 'm'), `${kind} ${l}\n${look.out}`)
    const c = await explore(['click', run, 'Cursor/Default'], env)
    assert.equal(c.code, 1, c.out)
    assert.match(c.err, /\napprove: [a-z0-9]{6}\s*$/, c.err) // refused with a code, not "No control"
  })
})
