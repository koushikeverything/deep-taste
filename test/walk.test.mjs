// D9 (U2): splitting explore.mjs into lib/ and page/ changes nothing the agent sees. A snap of
// basic.html, served by test/server.mjs and taken through `node explore.mjs`, gives the digest.json
// and the snap output that the unsplit explore.mjs gave (recorded at commit 5524524 into
// test/baseline/walk-*; the server's origin and the run folder are normalised).
// Since U3 the snap runs headless and the baseline came from the visible window the unsplit
// explore.mjs opened: equality here is also A-02's "headless measures like a visible window" on
// this fixture.
// Record again (only when a change to the outputs is intended): DEEP_TASTE_RECORD_WALK=1.
// U4 and U5 (D6) recorded walk-digest.json and walk-snap.out again on purpose: type rows gain `stack`, the
// snap gains `themeApplied` and `still`, and the snap writes desktop-1.png with screen.png as its
// alias; the digest gains `icons` and the output names elements.json and icons.json. digest-v2.test.mjs
// proves those are the only differences from loop 1 (test/baseline/v1).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { BASE, E, FIX, approved, closeRun, e as explore, json, needsChrome, tmp, unrendered } from './helpers.mjs'
import { serve } from './server.mjs'

const record = !!process.env.DEEP_TASTE_RECORD_WALK
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }

let server
let snap
const run = join(tmp('dt-walk-'), 'run')
before(async () => {
  if (needsChrome) return
  server = await serve()
  const o = await explore(['open', server.url + '/basic.html', run], env)
  assert.equal(o.code, 0, o.err)
  assert.match(o.out, /\/basic\.html\n/) // A-02: open reads the page it opened, not the blank tab Chrome starts on
  assert.doesNotMatch(o.out, /^about:blank$/m) // A-02
  snap = await explore(['snap', run, 'home'], env)
  assert.equal(snap.code, 0, snap.err)
})
after(async () => {
  if (needsChrome) return
  await closeRun(run, env)
  await server?.close()
})

const norm = (s) => s.split(server.url).join('<ORIGIN>').split(run).join('<RUN>')
// F1: pinned without the machine-dependent rendered-font fields
const pin = (file, raw) => {
  const actual = unrendered(raw)
  if (record) writeFileSync(join(BASE, file), actual)
  else assert.equal(actual, readFileSync(join(BASE, file), 'utf8'), file)
}

test('D9 / U2: the session keeps its profile under DEEP_TASTE_PROFILES, never the real profile root', { skip: needsChrome }, () => {
  assert.equal(json(join(run, 'session.json')).profile, join(env.DEEP_TASTE_PROFILES, '127.0.0.1'))
})

test('D9 / U2: snap through explore.mjs writes the digest.json the unsplit explore.mjs wrote', { skip: needsChrome }, () => {
  pin('walk-digest.json', norm(readFileSync(join(run, 'snaps', '01-home', 'digest.json'), 'utf8')))
})

test('D9 / U2: snap prints what the unsplit explore.mjs printed', { skip: needsChrome }, () => {
  pin('walk-snap.out', norm(snap.out + snap.err))
})

test('D9 / U2, R-13: usage is the unsplit usage, plus only U3\'s `[--show]` on open and `status <run>`, U7\'s docs, coverage and sitemap --locale, U8\'s classify, and loop 4\'s --site and pages', () => {
  const r = spawnSync(process.execPath, [E], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  const before = readFileSync(join(BASE, 'walk-usage.out'), 'utf8')
  const expected = before
    .replace('open <url> <run> [--fresh] | login <run> [--timeout 600] | ', 'open <url> <run> [--fresh] [--show] [--ok] | login <run> [--timeout 600] | status <run> | ') // P2-2: open takes --ok like go
    .replace('sitemap <url> [out.json] [--max 3000] | ', 'sitemap <url> [out.json] [--max 3000] [--locale en] | ') // U7: --locale
    .replace('go <run> <url|back|forward|reload> | ', 'go <run> <url|back|forward|reload> [--ok] | ') // S4: a ⚠ link or a write path needs --ok
    .replace('close <run> [--forget]\n', 'close <run> [--forget] | classify <url> | docs <product-url|help-url> <run> [--locale en] [--max 40] | docs <run> --search "<term>" | coverage <run>\n') // U7: docs, coverage; U8: classify
    .replaceAll('[--ok]', '[--ok <code>]') // S18: --ok takes the approval code a refusal printed
    .replace('open <url> <run> [--fresh] [--show] [--ok <code>] | ', 'open <url> <run> [--fresh] [--show] [--ok <code>] [--site] | ') // loop 4 U1 (A-01): a website run
    .replace('links <run> | ', 'links <run> | pages <run> | ') // loop 4 U1 (A-01): its page types
    .replace('snap <run> <name> [--still] [--phone] ', 'snap <run> <name> [--still] [--phone] [--widths] ') // loop 4 U3 (A-02): six widths
    .replace('| states <run>', '| motion <run> | states <run>') // loop 5 U8 (R-01): how a page moves
  assert.notEqual(expected, before)
  assert.equal(r.stdout, expected)
})

/** PNG width × height, from the IHDR chunk. @param {string} f */
const pngSize = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const jsonl = (run) => readFileSync(join(run, 'snaps.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('U4 / R-10: every snap is 1440×900 at 1×, named desktop-N, and recorded in full', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') } // its own profile root: the run above still holds 127.0.0.1's
  let server
  const run = join(tmp('dt-snaps-'), 'run')
  const out = {}
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/dialog.html?closed', run], env)
    assert.equal(o.code, 0, o.err)
    out.tall = await explore(['snap', run, 'tall page'], env)
    assert.equal((await explore(['go', run, server.url + '/dialog.html'], env)).code, 0)
    out.dialog = await explore(['snap', run, 'dialog open'], env)
    out.still = await explore(['snap', run, 'kept', '--still'], env)
    assert.equal((await explore(['go', run, server.url + '/dark.html'], env)).code, 0)
    out.dark = await explore(['snap', run, 'overview · dark', '--theme', 'dark'], env)
    for (const [k, r] of Object.entries(out)) assert.equal(r.code, 0, k + ': ' + r.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })
  const dir = (n) => join(run, 'snaps', n)

  test('A-10: a tall page is sliced into desktop-1..N.png of 1440 px at 1×, with no screen.png', () => {
    const files = readdirSync(dir('01-tall-page')).filter((f) => f.endsWith('.png') && !f.startsWith('hover'))
    assert.deepEqual(files.sort(), ['desktop-1.png', 'desktop-2.png', 'desktop-3.png']) // R-10: one naming scheme
    for (const f of files) assert.equal(pngSize(join(dir('01-tall-page'), f))[0], 1440) // A-10: 1×, 1440 wide
    assert.deepEqual(pngSize(join(dir('01-tall-page'), 'desktop-1.png')), [1440, 900]) // A-10
  })

  test('A-10: a snap with a dialog open is still and 1440×900 at 1×; screen.png aliases desktop-1.png', () => {
    assert.match(out.dialog.out, /Snap 2 · dialog open \(still: as it is, no scroll or hover\)/) // R-10: an open layer means still
    assert.deepEqual(pngSize(join(dir('02-dialog-open'), 'desktop-1.png')), [1440, 900]) // A-10: the viewport, 1×
    assert.ok(readFileSync(join(dir('02-dialog-open'), 'screen.png')).equals(readFileSync(join(dir('02-dialog-open'), 'desktop-1.png')))) // R-10: the alias is a copy
    assert.ok(!existsSync(join(dir('02-dialog-open'), 'hover-1-rest.png'))) // R-10: still means no hover pass
  })

  test('A-10: --still is 1440×900 at 1×, desktop-1.png plus the screen.png alias', () => {
    assert.deepEqual(pngSize(join(dir('03-kept'), 'desktop-1.png')), [1440, 900]) // A-10
    assert.deepEqual(pngSize(join(dir('03-kept'), 'screen.png')), [1440, 900]) // A-10
  })

  test('A-10: snaps.jsonl records viewport, dpr, still, themeRequested and themeApplied', () => {
    const rows = jsonl(run)
    assert.equal(rows.length, 4)
    for (const r of rows) {
      assert.deepEqual(r.viewport, [1440, 900]) // A-10: viewport on every snap
      assert.equal(r.dpr, 1) // A-10: device pixel ratio
    }
    assert.deepEqual(rows.map((r) => r.still), [false, true, true, false]) // A-10: still flag
    assert.deepEqual(rows.map((r) => r.themeRequested), [null, null, null, 'dark']) // A-10: theme requested
    assert.equal(rows[3].themeApplied, 'dark') // A-10: dark.html follows prefers-color-scheme, so dark applied
    assert.equal(json(join(dir('04-overview-dark'), 'digest.json')).snap.themeApplied, 'dark') // A-10: the digest says so too
  })

  test('R-12: --theme does not double the snap name when the name already says it (Vercel #2)', () => {
    assert.match(out.dark.out, /^Snap 4 · overview · dark\n/m) // R-12 (S10: under the data line)
    assert.doesNotMatch(out.dark.out, /dark · dark/) // R-12
  })
})

describe('U5 / R-06: elements.json on the states fixture (A-06)', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  let els
  const run = join(tmp('dt-elements-'), 'run')
  before(async () => {
    // states.html without its password field: a password field is a login wall, and a headless run
    // would open the sign-in window for it (S9). Everything measured here is unchanged.
    const page = readFileSync(join(FIX, 'states.html'), 'utf8').replace(/\s*<input id="pw" type="password"[^>]*>/, '')
    server = await serve({ routes: { '/states.html': () => ({ body: page }) } })
    const o = await explore(['open', server.url + '/states.html', run], env)
    assert.equal(o.code, 0, o.err)
    const s = await explore(['snap', run, 'states', '--still'], env)
    assert.equal(s.code, 0, s.err)
    els = json(join(run, 'snaps', '01-states', 'elements.json'))
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-06: the primary control\'s box, font and padding are exactly as computed', () => {
    const b = els.find((x) => x.label === 'Save changes')
    assert.ok(b, JSON.stringify(els))
    assert.deepEqual([b.role, b.kind], ['button', 'button']) // R-06: role and kind
    assert.deepEqual([b.box[0], b.box[1], b.box[3]], [48, 48, 44]) // A-06: main's 48px padding; 24px line + 10px padding each side
    assert.ok(Number.isInteger(b.box[2]) && b.box[2] > 36) // A-06: its width (text plus 18px a side)
    assert.deepEqual(b.font, { size: 15, weight: 400, lineHeight: 24, family: 'system-ui', stack: 'system-ui, sans-serif' }) // A-06: font
    assert.deepEqual(b.padding, [10, 18, 10, 18]) // A-06: padding [t, r, b, l]
    assert.deepEqual([b.radius, b.border, b.fill, b.ink, b.shadow], ['6px', null, '#2563eb', '#ffffff', null]) // R-06: radius, border, fill, ink, shadow
  })

  test('R-06: the content landmark comes first, then controls; at most 120 (C1); the field border is measured', () => {
    assert.equal(els[0].kind, 'main') // R-06: the landmark first
    assert.ok(els.length <= 120) // C1: the cap rose from 40
    const field = els.find((x) => x.label === 'Name')
    assert.deepEqual([field.kind, field.border, field.radius, field.padding], ['input:text', '1px solid #d6d3d1', '6px', [8, 10, 8, 10]]) // R-06
  })
})

describe('U9 / R-11, S15: the phone pass reports a collapsed shell and never clicks the restoring control', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  let snap
  let after1
  const run = join(tmp('dt-phone-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/collapse.html', run], env)
    assert.equal(o.code, 0, o.err)
    snap = await explore(['snap', run, 'home', '--phone'], env)
    assert.equal(snap.code, 0, snap.err)
    after1 = await explore(['look', run], env)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-11: the snap says what the phone pass changed at 1440 and names the control that restores it', () => {
    assert.match(snap.out, /^⚠ The phone pass left the product changed at 1440 \(it remembers the narrow layout\): aside "Sidebar" 0,0 240×900 → gone\.$/m) // A-11: what changed
    assert.match(snap.out, /^The control that would restore it: button "Open sidebar"\. Ask the user before clicking it: deep-taste has not clicked it\.$/m) // A-11: names it, asks first
  })

  test('S15: the restoring control was never clicked (its counter is 0, the sidebar is still folded)', () => {
    assert.match(after1.out, /^"Collapse fixture · clicks 0"$/m) // S15: click counter stays 0 (S3: the title is quoted)
    assert.match(after1.out, /^\[1\] button "Open sidebar" ⚠$/m) // S15: still collapsed, so nothing restored it behind the user's back; S17: a plain button is ⚠
  })
})

describe('U9 / R-12: states survive no transition, re-renders and a hover on the parent', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-states-'), 'run')
  const r = {}
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/parent-hover.html', run], env)
    assert.equal(o.code, 0, o.err)
    r.look = await explore(['look', run], env)
    const n = (label) => r.look.out.match(new RegExp(`^\\[(\\d+)\\] \\S+ "${label}"`, 'm'))[1]
    r.plain = await explore(['states', run, n('Plain'), 'plain'], env)
    r.one = await explore(['states', run, n('Live one'), 'live one'], env)
    r.two = await explore(['states', run, n('Live two'), 'live two'], env)
    r.docs = await explore(['states', run, n('Docs'), 'docs'], env)
    r.end = await explore(['look', run], env)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-12: states on an element with no transition succeeds and says so', () => {
    assert.equal(r.plain.code, 0, r.plain.err) // A-12: no "Cannot read properties of null (reading 'transition')"
    assert.match(r.plain.out, /^rest: .*rest\.png\n {3}transition: none$/m) // A-12
    assert.match(r.plain.out, /^hover: .*\n {3}backgroundColor: rgb\(246, 248, 250\) → rgb\(234, 238, 242\)$/m)
  })

  test('A-12: look\'s numbering survives two states calls on controls the page re-renders', () => {
    assert.equal(r.one.code, 0, r.one.err) // A-12: first states call
    assert.equal(r.two.code, 0, r.two.err) // A-12: second, numbers from the same look
    assert.match(r.one.out, /^# button "Live one"$/m) // A-12: the right control each time
    assert.match(r.two.out, /^# button "Live two"$/m)
    for (const x of [r.one, r.two]) assert.match(x.out, /^hover: .*\n {3}backgroundColor: rgb\(221, 244, 255\) → rgb\(182, 227, 255\)$/m) // measured, not "gone"
    assert.ok(+r.end.out.match(/renders (\d+)/)[1] > 2, 'the page really re-rendered the controls in between') // the fixture replaced them
  })

  test('A-12: a hover that sits on the parent is reported on the parent', () => {
    assert.equal(r.docs.code, 0, r.docs.err)
    assert.match(r.docs.out, /^hover: .*\n {3}on the parent div\.row: backgroundColor: rgba\(0, 0, 0, 0\) → rgb\(234, 238, 242\); the parent div\.row's :hover changes this control: color: rgb\(31, 35, 40\) → rgb\(9, 105, 218\)/m) // A-12
  })
})

describe('U9 / R-12: click reports no visible change', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-click-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/toolbar.html', run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-12: a click on a control that does nothing says "no visible change", not success', async () => {
    const c = await approved(['click', run, 'Planner'], env) // S17: a plain button needs the user's code
    assert.equal(c.code, 0, c.err)
    assert.match(c.out, /^Clicked \[\d+\] button "Planner": no visible change \(same address, open layers, page size and control state\)\./m) // A-12
  })

  test('A-12: a click that opens a layer is reported as done', async () => {
    const c = await approved(['click', run, 'Search'], env) // S17: a plain button needs the user's code
    assert.equal(c.code, 0, c.err)
    assert.match(c.out, /^Clicked \[\d+\] button "Search ⌘ K"\.$/m) // A-12: the dialog opened
    assert.match(c.out, /^Open on top: listbox, dialog$/m) // the listbox is toolbar.html's P2-4 Assignee list, always shown
  })
})

describe('B1 / B2: icon-only controls: labels by precedence, and states right after look', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-icons-'), 'run')
  let look
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/icon-buttons.html', run], env)
    assert.equal(o.code, 0, o.err)
    look = await explore(['look', run], env)
    assert.equal(look.code, 0, look.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('B2: aria-label, aria-labelledby, title, sr-only text, data-tooltip, then the testid hint', () => {
    for (const l of ['Open menu', 'Board view', 'Zoom in', 'Notifications', 'Help center', 'Show shortcuts', '(icon: gear-btn)']) assert.match(look.out, new RegExp(`^\\[\\d+\\] button "${l.replace(/[()]/g, '\\$&')}"`, 'm'), `B2: ${l}\n${look.out}`) // B2
    assert.doesNotMatch(look.out, /"Get help"/) // B2: title comes before sr-only text
  })

  for (const [what, label] of [['an svg icon button with aria-label', 'Open menu'], ['an icon button with no name', '(icon: gear-btn)']])
    test(`B1: states works on ${what} right after look`, async () => {
      const n = look.out.match(new RegExp(`^\\[(\\d+)\\] button "${label.replace(/[()]/g, '\\$&')}"`, 'm'))[1]
      const s = await explore(['states', run, n, label.replace(/\W+/g, '-')], env)
      assert.equal(s.code, 0, s.err) // B1: no "Control N is gone"
      assert.doesNotMatch(s.err + s.out, /is gone/) // B1
      assert.match(s.out, /^hover: .*\n {3}backgroundColor: rgb\(246, 248, 250\) → rgb\(234, 238, 242\)$/m) // B1: measured on the right control
    })
})

describe('C1 / C2 / C4 / C6: what elements.json records', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-els-'), 'run')
  const els = {}
  const outs = {}
  before(async () => {
    server = await serve()
    let i = 0
    for (const [name, page] of [['cap', '/elements-cap.html'], ['dialog', '/dialog.html'], ['invisible', '/invisible.html']]) {
      const o = await explore(['open', server.url + page, run], env)
      assert.equal(o.code, 0, o.err)
      const s = await explore(['snap', run, name, '--still'], env)
      assert.equal(s.code, 0, s.err)
      outs[name] = s.out
      els[name] = json(join(run, 'snaps', `${String(++i).padStart(2, '0')}-${name}`, 'elements.json'))
    }
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('C1: content first, every table row recorded; the rail is capped at 30 shell entries; at most 120', () => {
    const e = els.cap
    assert.ok(e.length <= 120) // C1
    assert.equal(e[0].kind, 'main') // C1: content first
    for (let i = 1; i <= 20; i++) assert.ok(e.some((x) => x.label === `Row ${i} Open` || x.label === `Row ${i}\tOpen` || (x.kind === 'tr' && x.label.startsWith(`Row ${i} `))), `C1: row ${i}\n${e.map((x) => x.kind + ' ' + x.label).join('\n')}`) // C1: the table rows are recorded
    const shell = e.slice(e.findIndex((x) => x.kind === 'nav'))
    assert.ok(shell.length <= 30, `C1: ${shell.length} shell entries`) // C1: at most 30 shell entries
    assert.ok(e.findIndex((x) => x.kind === 'nav') > e.findIndex((x) => x.kind === 'tr')) // C1: shell after content
  })

  test('C2: an open dialog\'s elements come first, marked layer: true', () => {
    const e = els.dialog
    assert.equal(e[0].kind, 'dialog') // C2
    assert.equal(e[0].layer, true) // C2
    const close = e.find((x) => x.label === 'Close')
    assert.equal(close?.layer, true) // C2: the dialog's control too
    assert.ok(e.indexOf(close) < e.findIndex((x) => x.kind === 'main')) // C2: before the page's content
    assert.ok(!e.find((x) => x.label === 'Show details')?.layer) // C2: the page's own controls are not layer
  })

  test('C4: hidden, zero-size, off-screen, visibility:hidden and transparent layers are not open', () => {
    assert.doesNotMatch(outs.invisible, /open: /) // C4: the snap names no open layer
    assert.deepEqual(json(join(run, 'snaps', '03-invisible', 'digest.json')).snap.open, []) // C4
    assert.ok(!els.invisible.some((x) => x.layer), JSON.stringify(els.invisible.map((x) => x.kind))) // C4
  })

  test('C6: zero-size, hidden, transparent, clipped and covered elements are left out', () => {
    const labels = els.invisible.map((x) => x.label)
    assert.ok(labels.includes('Seen'), labels.join('\n')) // C6
    for (const l of ['Zero size', 'Hidden away', 'Transparent', 'Inside transparent', 'Clipped off', 'Covered up']) assert.ok(!labels.includes(l), `C6: ${l} recorded`) // C6
  })
})

describe('C3: states finds a hover 3 levels up and a focus ring on a wrapper', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-deep-'), 'run')
  const r = {}
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/deep-hover.html', run], env)
    assert.equal(o.code, 0, o.err)
    const look = await explore(['look', run], env)
    const n = (label) => look.out.match(new RegExp(`^\\[(\\d+)\\] \\S+ "${label}"`, 'm'))[1]
    r.deep = await explore(['states', run, n('Deep link'), 'deep'], env)
    r.field = await explore(['states', run, n('Project name'), 'field'], env)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('C3: a row hover 3 levels above the control is reported on that ancestor', () => {
    assert.equal(r.deep.code, 0, r.deep.err)
    assert.match(r.deep.out, /^hover: .*\n {3}on the ancestor 3 levels up div\.row: backgroundColor: rgba\(0, 0, 0, 0\) → rgb\(234, 238, 242\)/m) // C3
  })

  test('C3: a focus ring drawn by a wrapper\'s :focus-within is reported on the wrapper', () => {
    assert.equal(r.field.code, 0, r.field.err)
    assert.match(r.field.out, /^focus-visible: .*\n {3}on the parent div\.field \(:focus-within\): [^\n]*boxShadow: none → rgb\(84, 174, 255\) 0px 0px 0px 2px/m) // C3
  })
})

describe('U9: Escape, hover, links, the sign-in viewport and loading states (test/fixtures/u9-walk.html)', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  let server
  const run = join(tmp('dt-u9w-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/u9-walk.html', run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })
  const go = async (q) => assert.equal((await explore(['go', run, server.url + '/u9-walk.html' + q], env)).code, 0)

  test('U9 Figma #8 hover moves in like a pointer and reports the submenu it opened', async () => {
    await go('')
    const h = await explore(['hover', run, 'File'], env)
    assert.equal(h.code, 0, h.err)
    assert.match(h.out, /^Hovering \[\d+\] "File": it opened "menu File"\./m, h.out)
    assert.match(h.out, /\[\d+\] menuitem "New design file"/, h.out) // the submenu is open in the look after it
  })

  test('U9 Figma #7 an Escape that closes nothing gets one more, then the open menu is reported with E go reload; never a click', async () => {
    await go('')
    const k = await explore(['key', run, 'Escape'], env)
    assert.equal(k.code, 0, k.err)
    assert.match(k.out, /^Pressed Escape\.\nPressed Escape twice; a menu is still open: "menu Main menu"; `node explore\.mjs go <run> reload` closes it\./m, k.out)
    assert.match(k.out, /^"U9 walk · escapes 2 · clicks 0"$/m, k.out) // two Escapes, no click
    await go('?closable')
    const c = await explore(['key', run, 'Escape'], env)
    assert.equal(c.code, 0, c.err)
    assert.match(c.out, /^Pressed Escape\.$/m, c.out)
    assert.doesNotMatch(c.out, /still open|second one/, c.out)
    assert.match(c.out, /^"U9 walk · escapes 1 · clicks 0"$/m, c.out) // it closed on the first
  })

  test('U9 Figma #10 links with none says items open by button, with the count of card-like buttons', async () => {
    await go('?cards')
    const l = await explore(['links', run], env)
    assert.equal(l.code, 0, l.err)
    assert.match(l.out, /^0 same-site links\. Items here open by button: use look and click \(3 card-like buttons on screen\)\.$/m, l.out)
  })

  test('U9 Notion #10 snap waits while a loading skeleton is shown, and says so when it never goes', async () => {
    await go('?busy=4000')
    const s = await explore(['snap', run, 'not found'], env)
    assert.equal(s.code, 0, s.err)
    assert.doesNotMatch(s.out, /loading state/, s.out)
    const d = json(join(run, 'snaps', '01-not-found', 'digest.json'))
    assert.ok(d.type.some((t) => /Page not found/.test(t.sample)), JSON.stringify(d.type)) // the page, not the skeleton
    await go('?busy=forever')
    const f = await explore(['snap', run, 'forever'], env)
    assert.equal(f.code, 0, f.err)
    assert.match(f.out, /^⚠ After 8 s the page still shows a loading state \("skeleton-row"\)/m, f.out)
  })

  test('U9 Vercel #13 look in the sign-in window says snaps are 1440×900', async () => {
    const file = join(run, 'session.json')
    const s = json(file)
    writeFileSync(file, JSON.stringify({ ...s, mode: 'visible-signin' }))
    try {
      const l = await explore(['look', run], env)
      assert.equal(l.code, 0, l.err)
      assert.match(l.out, /^Viewport \d+×\d+ \(screenshot at [\d.]+×\) \(snaps are 1440×900\) · /m, l.out)
    } finally {
      writeFileSync(file, JSON.stringify(s))
    }
    const h = await explore(['look', run], env)
    assert.doesNotMatch(h.out, /snaps are/, h.out) // headless snaps and looks share the size
  })
})
