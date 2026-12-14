// R-04 / R-05 / R-08: `M check --run R` holds a canvas to the walk's app-digest.json.
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { FIX, SKILL, m, needsChrome, tmp } from './helpers.mjs'

const section = (out, head) => (out.split(`\n${head}\n`)[1] ?? '').split('\n\n')[0].split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))
const problems = (out) => section(out, 'Fix:')
const warnings = (out) => section(out, 'Look at:')

/** A run folder holding the fixture digest as app-digest.json, optionally edited. */
const run = (edit = (d) => d) => {
  const r = tmp('dt-run-')
  writeFileSync(join(r, 'app-digest.json'), JSON.stringify(edit(JSON.parse(readFileSync(join(FIX, 'app-digest-audit.json'), 'utf8')))))
  return r
}
const canvas = (name) => join(FIX, name, 'index.html')

let bad
const checkBad = () => (bad ??= m(['check', canvas('canvas-audit-bad'), tmp(), '--run', run()]))

test('A-04: the unfaithful canvas fails on each Rules or Avoid line that forbids a ● value', { skip: needsChrome }, () => {
  const r = checkBad()
  assert.equal(r.code, 1, r.out + r.err) // A-04: a contradiction of the measurement is a problem, exit 1
  const got = problems(r.out)
  const want = [
    /^Rules line “Edges are rings, not borders.*” forbids a measured value: ● border 1px #e7e5e4 \(4\/4 screens\)/, // A-04: rings-not-borders vs ● lines
    /^Avoid line “radii above 12” forbids a measured value: ● radius 9999px \(3\/4 screens\)/, // A-04: the Avoid line forbidding a ● value
    /^Avoid line “weights above 500” forbids a measured value: ● type system-ui · 32px\/1\.20 · 600/, // A-04 (R-04: weights above N)
    /^Avoid line “drop shadows” forbids a measured value: ● shadow rgba\(0, 0, 0, 0\.08\) 0px 1px 2px 0px/, // A-04 (R-04: drop shadows vs ● shadow)
    /^Avoid line “gradients” forbids a measured value: ● gradient linear-gradient/, // A-04 (R-04: gradients vs ● gradient)
  ]
  for (const re of want) assert.ok(got.some((g) => re.test(g)), `missing ${re}\ngot:\n${got.join('\n')}`)
  assert.equal(got.length, want.length, got.join('\n')) // A-04: nothing else is a problem; the rest are warnings
})

test('A-04: the unfaithful canvas warns on each unused ● value, ring-only edges and an unmeasured type pair', { skip: needsChrome }, () => {
  const got = warnings(checkBad().out)
  const want = [
    /^● border 1px #e7e5e4 \(4\/4 screens\) is used by no piece and not dismissed/, // A-04: a ● border used nowhere
    /^● radius 9999px \(3\/4 screens\) is used by no piece and not dismissed/, // A-04: a ● 9999px radius used nowhere
    /^Edges are drawn only as box-shadow rings, but the source draws real borders \(● border 1px #e7e5e4/, // A-04: edges drawn only as rings
    /^badge: type 15px 700 matches no measured type row \(closest: system-ui · 15px\/1\.00 · 500/, // A-04: a piece at an unmeasured size and weight, with the closest row
  ]
  for (const re of want) assert.ok(got.some((g) => re.test(g)), `missing ${re}\ngot:\n${got.join('\n')}`)
  assert.ok(!got.some((g) => /● (shadow|transition)/.test(g)), got.join('\n')) // A-04: the ● shadow and transition the canvas does use are not reported
})

test('A-05 (R-05): with a dark block, a piece whose literal colour has no dark rule is named with its first literal', { skip: needsChrome }, () => {
  const got = warnings(checkBad().out)
  assert.ok(got.some((g) => /^primary-button: literal #fff \(\.primary color\) has no dark override/.test(g)), got.join('\n')) // A-05: R-05 check part
  assert.ok(!got.some((g) => /^(palette|signature):.*dark override/.test(g)), got.join('\n')) // A-05: Palette is exempt; signature has its dark rule
})

test('A-08 (R-08): a shell element no piece or coverage.md line names is a warning', { skip: needsChrome }, () => {
  const got = warnings(checkBad().out)
  assert.ok(got.some((g) => /^Shell element sidebar row 1 \(sidebar-footer, 4\/4 screens, box 0,852 240×48\) has no piece and no coverage\.md line/.test(g)), got.join('\n')) // A-08, P2-7: by place
  assert.ok(!got.some((g) => /^Shell element .*Account/.test(g))) // P2-7: never the shell label
})

test('R-04: more than 20 --taste-* values in a theme block is a warning', { skip: needsChrome }, () => {
  assert.ok(warnings(checkBad().out).some((g) => /^:root has 21 --taste-\* values \(light\); keep each theme to 20/.test(g))) // R-04: the cap rose from 12 to 20
})

test('A-04: the faithful canvas passes clean against the same digest', { skip: needsChrome }, () => {
  const r = m(['check', canvas('canvas-audit-ok'), tmp(), '--run', run()])
  assert.equal(r.code, 0, r.out + r.err) // A-04: the matching ok fixture passes
  assert.match(r.out, /\nHeld to .*app-digest\.json \(4 light screens\)\.\n\nNo problems\.\n\nEach item alone/) // A-04: no warnings either, and themes.light's own count is used
})

test('A-04: an app-digest.json beside the canvas is used without --run', { skip: needsChrome }, () => {
  const d = tmp()
  for (const f of ['index.html', 'canvas.js']) copyFileSync(join(FIX, 'canvas-audit-bad', f), join(d, f))
  copyFileSync(join(FIX, 'app-digest-audit.json'), join(d, 'app-digest.json'))
  const r = m(['check', join(d, 'index.html'), join(d, 'out')])
  assert.equal(r.code, 1) // A-04: the audit ran, so the contradictions fail it
  assert.match(r.out, /Held to .*app-digest\.json/)
  assert.ok(problems(r.out).some((p) => p.startsWith('Avoid line “radii above 12”')))
})

test('A-04: an older digest with only top-level rows still works, ranked over all its screens', { skip: needsChrome }, () => {
  const r = m(['check', canvas('canvas-audit-bad'), tmp(), '--run', run(({ themes, themeOnly, shell, icons, ...old }) => old)])
  assert.equal(r.code, 1, r.out + r.err)
  assert.match(r.out, /Held to .*\(6 screens\)\./) // A-04: N = the number of screens when there is no themes.light
  const got = problems(r.out)
  assert.ok(got.some((p) => p.startsWith('Avoid line “radii above 12”')), got.join('\n')) // 9999px is on 3 of 6: still ●
  assert.ok(!got.some((p) => p.startsWith('Avoid line “gradients”')), got.join('\n')) // the gradient is on 2 of 6: not ●, so not contradicted
  assert.ok(!warnings(r.out).some((w) => w.startsWith('Shell element')), r.out) // no shell field, no shell warning
})

test('A-04: without a digest the audit is skipped in one line that says how to turn it on', { skip: needsChrome }, () => {
  const r = m(['check', canvas('canvas-audit-bad'), tmp()])
  assert.match(r.out, /\nMeasured audit skipped: no app-digest\.json beside the canvas\. For a whole product, add --run <R>/) // A-04
  assert.ok(!problems(r.out).some((p) => /forbids a measured value/.test(p)), r.out)
})

test('A-04: --run on a folder with no app-digest.json stops with what to run first', () => {
  const r = m(['check', canvas('canvas-audit-ok'), tmp(), '--run', tmp()])
  assert.equal(r.code, 1) // A-04: never a silent pass without the measurements asked for
  assert.match(r.err, /No app-digest\.json in .*Run `merge .*` first/) // F-12: no E shorthand in messages
})

test('R-04: the header parser reads Dismissed:, and the audit honours it', async () => {
  const { parseHeader } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const h = parseHeader('<body>\n<!--\nRules:    - one 1\nAvoid:    radii above 12\nDismissed:  9999px pill: only the avatar; 1px #e7e5e4: the\n            sidebar only\n-->')
  assert.deepEqual(h.dismissed, [{ value: '9999px pill', reason: 'only the avatar' }, { value: '1px #e7e5e4', reason: 'the sidebar only' }]) // R-04: Dismissed: value: reason; …
  assert.deepEqual(parseHeader('<body><!--\nRules: - a 1\nDismissed:  none\n-->').dismissed, [])
})

test('R-04: a dismissed ● value is neither unused nor contradicted', async () => {
  const { audit, loadDigest } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const html = readFileSync(canvas('canvas-audit-bad'), 'utf8').replace('Avoid:    radii above 12', 'Dismissed:  9999px pill: only the avatar\nAvoid:    radii above 12')
  const a = audit({ html, digest: loadDigest(join(FIX, 'app-digest-audit.json')) })
  assert.ok(!a.problems.some((p) => /radii above 12/.test(p)), a.problems.join('\n')) // R-04: dismissal acknowledges the value
  assert.ok(!a.warnings.some((w) => /radius 9999px/.test(w)), a.warnings.join('\n'))
})

test('T6: leaks() names where an email, an account label or a URL id appears, never the value', async () => {
  const { leaks } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const html = '<body><!--\nRules: - a 1\n-->\n<template id="side-nav" data-name="Side nav"><a>Inbox</a><a>Acme Rockets</a></template>\n<template id="card" data-name="Card"><p>ana.lopez@acme.io</p><p>Team 9012345</p><p>#123456</p></template>\n<style>.x{content:"Acme Rockets"}</style>'
  const got = leaks({ files: [{ name: 'index.html', text: html }, { name: 'coverage.md', text: '- Sidebar · skipped: Acme Rockets only\n- mail: support@example.com\n' }], labels: ['Inbox', 'Acme Rockets', 'Settings', '12'], urls: ['https://app.acme.io/9012345/v/li/abc'] })
  assert.ok(got.includes("A label from the user's account appears in piece side-nav (index.html): replace it with neutral sample text."), got.join('\n')) // T6: account label, located by piece
  assert.ok(got.includes("A label from the user's account appears in coverage.md line 1: replace it with neutral sample text."), got.join('\n')) // T6: coverage.md, by line
  assert.ok(got.some((g) => /^An email address appears in piece card \(index\.html\)/.test(g)), got.join('\n')) // T6: email-shaped string
  assert.ok(got.some((g) => /^An id from a snapped URL \(a run of 7 digits\) appears in piece card/.test(g)), got.join('\n')) // T6: 6+ digit run from snaps.jsonl
  assert.equal(got.length, 4, got.join('\n')) // T6: stock words (Inbox, Settings), example.com, a hex colour and <style> text are not leaks
  for (const g of got) assert.doesNotMatch(g, /Acme Rockets|ana\.lopez|9012345/) // T6: the location, never the value
  assert.deepEqual(leaks({ files: [{ name: 'index.html', text: html }], labels: ['Acme Rockets'], publicWords: ['Acme Rockets launch guide'] }).filter((g) => /label/.test(g)), []) // T6: words from the product's public help are not the user's
})

test('T6: M check --run fails, exit 1, when the canvas carries a label from the run', { skip: needsChrome }, () => {
  const r = run()
  mkdirSync(join(r, 'snaps', '01-home'), { recursive: true })
  writeFileSync(join(r, 'snaps', '01-home', 'elements.json'), JSON.stringify([{ kind: 'link', label: 'Faithful Rockets Workspace', box: [0, 0, 10, 10] }]))
  writeFileSync(join(r, 'snaps.jsonl'), JSON.stringify({ url: 'https://app.acme.io/48151623/home' }) + '\n')
  const dir = tmp('dt-leak-')
  const html = readFileSync(canvas('canvas-audit-ok'), 'utf8').replace(/<\/template>/, '<p>Faithful Rockets Workspace · 48151623</p></template>')
  writeFileSync(join(dir, 'index.html'), html)
  copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
  const out = m(['check', join(dir, 'index.html'), tmp(), '--run', r])
  assert.equal(out.code, 1, out.out + out.err) // T6: exit 1
  const got = problems(out.out)
  assert.ok(got.some((g) => /^A label from the user's account appears in piece /.test(g)), got.join('\n')) // T6
  assert.ok(got.some((g) => /^An id from a snapped URL \(a run of 8 digits\) appears in piece /.test(g)), got.join('\n')) // T6
  for (const g of got) assert.doesNotMatch(g, /Faithful Rockets Workspace|48151623/) // T6: never the value
})

test('T6 / P2-6: without --run or a digest, an email in the canvas still fails check, exit 1', { skip: needsChrome }, () => {
  const dir = tmp('dt-leak-')
  const html = readFileSync(canvas('canvas-audit-ok'), 'utf8').replace(/<\/template>/, '<p>ana.lopez@acmerockets.io</p></template>')
  writeFileSync(join(dir, 'index.html'), html)
  copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
  const out = m(['check', join(dir, 'index.html'), tmp()])
  assert.equal(out.code, 1, out.out + out.err) // P2-6: the email check runs with no digest
  const got = problems(out.out)
  assert.ok(got.some((g) => /^An email address appears in piece /.test(g)), got.join('\n')) // P2-6
  for (const g of got) assert.doesNotMatch(g, /ana\.lopez/) // T6: never the value
})

test('T6 / P2-6: a digest type sample or a screen title in a piece fails check --run, exit 1', { skip: needsChrome }, () => {
  const r = run((d) => ({ ...d, themes: { ...d.themes, light: { ...d.themes.light, type: [{ ...d.themes.light.type[0], sample: 'Q3 launch plan for Rocket Co' }, ...d.themes.light.type.slice(1)] } } }))
  mkdirSync(join(r, 'snaps', '01-home'), { recursive: true })
  writeFileSync(join(r, 'snaps.jsonl'), JSON.stringify({ url: 'https://app.acme.io/home', title: 'Rocket Co roadmap board' }) + '\n')
  for (const [text, what] of [['Q3 launch plan for Rocket Co', 'a type sample'], ['Rocket Co roadmap board', 'a snap title']]) {
    const dir = tmp('dt-leak-')
    writeFileSync(join(dir, 'index.html'), readFileSync(canvas('canvas-audit-ok'), 'utf8').replace(/<\/template>/, `<p>${text}</p></template>`))
    copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
    const out = m(['check', join(dir, 'index.html'), tmp(), '--run', r])
    assert.equal(out.code, 1, what + '\n' + out.out + out.err) // P2-6: exit 1
    assert.ok(problems(out.out).some((g) => /^A label from the user's account appears in piece /.test(g)), what) // P2-6
  }
})

test('T6 / P2-6: a canvas with a Screens: line and no run to check it against fails', { skip: needsChrome }, () => {
  const dir = tmp('dt-leak-')
  const html = readFileSync(canvas('canvas-audit-ok'), 'utf8').replace(/^(Source:.*)$/m, '$1\nScreens:  4 (home, inbox, settings, board)') // an app capture's header
  assert.match(html, /^Screens:/m)
  writeFileSync(join(dir, 'index.html'), html)
  copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
  writeFileSync(join(dir, 'coverage.md'), '- Home · captured\n')
  const out = m(['check', join(dir, 'index.html'), tmp()])
  assert.equal(out.code, 1, out.out + out.err) // P2-6
  assert.ok(problems(out.out).some((g) => /^The header has a Screens: line \(an app capture\) but there is no run to check it against: run check again with --run <R>/.test(g)), out.out) // P2-6
})

test('R-08 / T6 / P2-7: coverage.md citing "sidebar row 1" covers the shell element, and the account label never has to appear', { skip: needsChrome }, () => {
  const r = run((d) => ({ ...d, shell: [{ ...d.shell[0], label: 'Faithful Rockets Workspace' }] }))
  const dir = tmp('dt-shell-')
  const html = readFileSync(canvas('canvas-audit-ok'), 'utf8').replace(/<template id="shell-account"[\s\S]*?<\/template>\n?/, '')
  writeFileSync(join(dir, 'index.html'), html)
  copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
  writeFileSync(join(dir, 'coverage.md'), '- sidebar row 1 · skipped: the account switcher shows the user\'s workspace name\n')
  const out = m(['check', join(dir, 'index.html'), tmp(), '--run', r])
  assert.ok(!warnings(out.out).some((g) => /^Shell element/.test(g)), out.out) // P2-7: R-08 is satisfied by the place
  assert.ok(!problems(out.out).some((g) => /label from the user's account/.test(g)), out.out) // T6: no label in the canvas
  assert.equal(out.code, 0, out.out + out.err) // R-08 / T6 / P2-7: both checks pass together
})

test('B4: a shell element is covered by its label, not by its kind alone', async () => {
  const { audit, loadDigest } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const base = JSON.parse(readFileSync(join(FIX, 'app-digest-audit.json'), 'utf8'))
  const f = join(tmp('dt-b4-'), 'app-digest.json')
  writeFileSync(f, JSON.stringify({ ...base, shell: [{ kind: 'button', label: 'Inbox', box: [0, 100, 240, 32], screens: 4, N: 4 }, { kind: 'link', label: 'Pull requests', box: [0, 140, 240, 32], screens: 4, N: 4 }, { kind: 'nav', label: '', box: [0, 0, 240, 900], screens: 4, N: 4 }] }))
  const html = '<body><!--\nRules: - a 1\n-->\n<template id="b" data-name="Button · primary"><button>Go</button></template>\n<template id="n" data-name="Side nav"><nav></nav></template>'
  const shellWarn = (cov) => audit({ html, digest: loadDigest(f), coverage: cov }).warnings.filter((w) => w.startsWith('Shell element'))
  const w = shellWarn('')
  assert.ok(w.some((x) => x.startsWith('Shell element sidebar row 1 (button')), w.join('\n')) // B4: "Button · primary" does NOT cover shell button "Inbox" (P2-7: named by place)
  assert.ok(w.some((x) => x.startsWith('Shell element sidebar row 2 (link')), w.join('\n'))
  assert.ok(!w.some((x) => /\(nav/.test(x)), w.join('\n')) // B4: a nameless element matches on its kind
  assert.ok(!w.some((x) => /Inbox|Pull requests/.test(x)), w.join('\n')) // P2-7: the warning never prints a shell label
  assert.deepEqual(shellWarn('- sidebar row 1 · skipped: the account inbox\n- Sidebar item 2: drawn in Side nav'), []) // P2-7: a place covers it; row and item are one
  const w2 = shellWarn('- link Pull · skipped: in the repo header piece\n- Inbox: drawn in Side nav')
  assert.deepEqual(w2, []) // B4: the label, or the kind with a word of the label, covers it
})

test('C8: Dismissed: entries split on ; or ·, and an entry without a reason is reported', async () => {
  const { parseHeader, canvasChecks } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const dot = parseHeader('<body><!--\nRules: - a 1\nDismissed:  9999px pill: avatar only · 1px #e7e5e4: the sidebar · only\n-->')
  assert.deepEqual(dot.dismissed, [{ value: '9999px pill', reason: 'avatar only' }, { value: '1px #e7e5e4', reason: 'the sidebar · only' }]) // C8: · separates entries; a · inside a reason stays
  const type = parseHeader('<body><!--\nRules: - a 1\nDismissed:  Inter · 15px/1.60 · 400: hero only\n-->')
  assert.deepEqual(type.dismissed, [{ value: 'Inter · 15px/1.60 · 400', reason: 'hero only' }]) // C8: a value with · in it is one entry
  const bad = '<html><head></head><body><!--\nRules: - a 1\nDismissed:  transform/rotate 0.2s; 9999px: avatar\n-->'
  assert.deepEqual(parseHeader(bad).unread, ['transform/rotate 0.2s']) // C8
  assert.ok(canvasChecks({ html: bad, dir: '.' }).warnings.some((w) => w.startsWith('Dismissed: entry “transform/rotate 0.2s” has no reason')), 'C8: check warns') // C8
  assert.deepEqual(parseHeader('<body><!--\nRules: - a 1\nDismissed:  none\n-->').unread, [])
})
