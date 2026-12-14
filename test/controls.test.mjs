// R-11 (U9), D10, S14: the ⚠ guard flags writes, not views, and a key is guarded like its control.
// Everything runs the way the agent does: `node explore.mjs look` and `key` on
// test/fixtures/toolbar.html, served on 127.0.0.1.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { closeRun, e as explore, needsChrome, tmp } from './helpers.mjs'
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

  test('T2: one-click writes and setting toggles outside forms are ⚠; a checkbox in a filter group is not', () => {
    const f = flags(look.out)
    for (const l of ['New page', 'Add task', 'Duplicate', 'Star', 'Email notifications']) assert.equal(f[l], true, `T2: ${l} must be flagged`) // T2
    assert.equal(f['Show done'], false) // T2: filtering the view is not a write
  })

  test('T2: a click on each without --ok is refused, and the click counter stays 0', async () => {
    for (const l of ['New page', 'Add task', 'Duplicate', 'Star', 'Email notifications']) {
      const r = await explore(['click', run, l], env)
      assert.equal(r.code, 1, l) // T2: refused
      assert.match(r.err, /looks like it changes real data\. Ask the user first/, l) // T2
    }
    const after = await explore(['look', run], env)
    assert.match(after.out, /^"Toolbar fixture · clicks 0 · published 0"$/m) // T2: nothing clicked
  })

  test('S14 / D10: Search, More, Open sidebar, Share (a popup), a tab, Filter and formless type-less buttons are not flagged', () => {
    const f = flags(look.out)
    for (const l of ['Search ⌘ K', 'More', 'Open sidebar', 'Share', 'Overview', 'Filter', 'Planner', 'My Work']) assert.equal(f[l], false, `D10: ${l} only changes the view`)
  })

  test('S14: a write verb with no popup, and a submit inside a form, stay flagged', () => {
    const f = flags(look.out)
    assert.equal(f.Archive, true) // S14: strong verb, no popup
    assert.equal(f.Save, true) // D10: a submit counts when el.form is set
  })

  test('R-11: a shortcut is guarded like its control: Meta+Enter (Publish\'s) is refused, Meta+K (Search\'s) is not', async () => {
    const pub = await explore(['key', run, 'Meta+Enter'], env)
    assert.equal(pub.code, 1) // R-11: refused without --ok
    assert.match(pub.err, /Meta\+Enter is the shortcut of "Publish", which looks like it changes real data\. Ask the user first/) // R-11: names the control
    const k = await explore(['key', run, 'Meta+k'], env)
    assert.equal(k.code, 0, k.err) // R-11: Search's shortcut is a view, like clicking Search
    assert.match(k.out, /^Open on top: dialog$/m) // the search dialog opened
    assert.match(k.out, /^"Toolbar fixture · clicks 0 · published 0"$/m) // S14: nothing was published, nothing clicked (S3: the title is quoted)
  })
})
