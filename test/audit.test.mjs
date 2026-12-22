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
  assert.match(r.err, /No app-digest\.json in .*Run `node explore\.mjs merge .*` first/) // F-12: no E shorthand in messages; check DX-P1-1: the binary named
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

// ——— loop 3 U7: icons drawn, the logo kept out, surfaces per region, key-screen components ———

const lib = () => import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
const piece = (id, name, body) => `<template id="${id}" data-name="${name}" data-w="320">${body}</template>`
const LOGO_D = 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95z'
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="${LOGO_D}"/></svg>`

test('A-01 (R-01): a Unicode symbol or emoji standing in for an icon is a problem; prose is left alone', async () => {
  const { textGlyphs, canvasChecks } = await lib()
  const fails = [
    ['menu', '<button type="button" aria-label="Menu">☰</button>', '“☰” (U+2630) in <button> (the only content of a button)'], // A-01: the planted ☰
    ['hidden', '<span aria-hidden="true">⚙️</span> Settings', '(aria-hidden)'], // emoji (with VS16), aria-hidden
    ['cls', '<i class="octicon-x">&#9776;</i>', '“☰” (U+2630) in <i> (icon class)'], // an entity, an icon class
    ['tab', '<div role="tablist"><div role="tab">▾</div></div>', '(the only content of a tab)'], // Geometric Shapes in a tab
    ['link', '<a href="#"><span>→</span></a>', 'in <a> (the only content of a link)'], // Arrows: the link, reported once
    ['pua', '<span class="icon">\uE001</span>', '(U+E001)'], // Private Use Area
  ]
  for (const [id, body, want] of fails) {
    const got = textGlyphs(piece(id, 'Bits · ' + id, body))
    assert.equal(got.length, 1, `${id}: ${got.join('\n')}`)
    assert.ok(got[0].startsWith(id + ': ') && got[0].includes(want), got[0])
  }
  const prose = [
    '<p>Press ☰ to open the menu, then → to go on.</p>', // a symbol inside prose
    '<span>→</span>', // alone, but not hidden, not an icon class, not a control
    '<button type="button">Next →</button>', // a label with an arrow
    '<button type="button"><svg viewBox="0 0 16 16"><path d="M0 0h16"/></svg>▾</button>', // drawn icon next to a caret
    '<a href="#">©</a>', '<button type="button">×</button>', // Latin-1, not an icon block
    '<style>.x::before { content: "☰" }</style><p>Text</p>',
  ]
  for (const body of prose) assert.deepEqual(textGlyphs(piece('p', 'Prose', body)), [], body)
  const two = textGlyphs(piece('two', 'Two', '<button type="button">☰</button><button type="button">★</button>'))
  assert.match(two[0], /\(and 1 more\)/) // one problem per piece
  assert.ok(canvasChecks({ html: '<html><head></head><body>' + piece('menu', 'Bar', '<button>☰</button>'), dir: '.' }).problems.some((p) => p.startsWith('menu: “☰”'))) // canvasChecks carries it
})

test('A-02 (R-02, P4): the logo path in any template is a problem, by piece, never quoting the path', async () => {
  const { logoInPiece } = await lib()
  assert.deepEqual(logoInPiece(piece('h', 'Header', `<svg viewBox="0 0 16 16"><path d="${LOGO_D}"/></svg>`), LOGO).length, 1) // A-02: whole path
  const cutCopy = logoInPiece(`<template id="nameless"><svg><path d="${LOGO_D.slice(0, 44).replace(/ /g, '  ')} 9 9z"/></svg></template>`, LOGO)
  assert.equal(cutCopy.length, 1) // first 40 characters, whitespace aside, in a template with no data-name
  assert.match(cutCopy[0], /^nameless draws the logo/)
  assert.match(logoInPiece(piece('img', 'Header', '<img src="logo.svg" alt="">'), LOGO)[0], /^img loads logo\.svg/) // loading the file is the same
  assert.match(logoInPiece(piece('img', 'Header', '<i style="background:url(../logo.svg)"></i>'), null)[0], /loads logo\.svg/)
  assert.deepEqual(logoInPiece(piece('ok', 'Header', '<svg viewBox="0 0 16 16"><path d="M2 2h12v12H2z"/></svg><span class="slot">logo slot · stand-in</span>'), LOGO), []) // a neutral mark passes
  for (const p of logoInPiece(piece('h', 'Header', `<path d="${LOGO_D}"/>`), LOGO)) assert.ok(!p.includes(LOGO_D.slice(0, 20)), p) // never the path
})

const REGIONS = {
  light: [
    { name: 'header', box: [0, 0, 700, 64], surface: '#f6f8fa' },
    { name: 'sidebar', box: [0, 64, 200, 384], surface: '#eaeef2' },
    { name: 'canvas', box: [200, 64, 500, 384], surface: '#ffffff' },
  ],
  dark: [
    { name: 'header', box: [0, 0, 700, 64], surface: '#010409' },
    { name: 'sidebar', box: [0, 64, 200, 384], surface: '#151b23' },
    { name: 'canvas', box: [200, 64, 500, 384], surface: '#0d1117' },
  ],
}
const surfaces = (light, dark) => `<html><head><style>:root { ${Object.entries(light).map(([k, v]) => `--taste-surface-${k}: ${v};`).join(' ')} --taste-white: #ffffff; }
@media (prefers-color-scheme: dark) { :root { ${Object.entries(dark).map(([k, v]) => `--taste-surface-${k}: ${v};`).join(' ')} } }</style></head><body></body></html>`
const RIGHT_L = { header: '#f6f8fa', sidebar: '#eaeef2', canvas: 'var(--taste-white)' }
const RIGHT_D = { header: '#010409', sidebar: '#151b23', canvas: '#0d1117' }

test('A-03 (R-03): region tokens: a planted swap warns, and so do a missing token and a missing dark value', async () => {
  const { regionChecks } = await lib()
  assert.deepEqual(regionChecks(surfaces(RIGHT_L, RIGHT_D), { regions: REGIONS }), []) // right tokens (var() resolved, #fff within ΔE 2): silent
  const swap = regionChecks(surfaces(RIGHT_L, { ...RIGHT_D, sidebar: '#0d1117', canvas: '#151b23' }), { regions: REGIONS })
  assert.deepEqual(swap, [
    '--taste-surface-sidebar (dark) is #0d1117, the measured surface of canvas, not of sidebar (#151b23): the two look swapped; take each region\'s surface from its own Regions row.',
    '--taste-surface-canvas (dark) is #151b23, the measured surface of sidebar, not of canvas (#0d1117): the two look swapped; take each region\'s surface from its own Regions row.',
  ]) // A-03: the planted swap
  assert.deepEqual(regionChecks(surfaces({ ...RIGHT_L, sidebar: '#e9edf1' }, RIGHT_D), { regions: REGIONS }), []) // within ΔE 2 is the same colour
  const { canvas, ...noCanvas } = RIGHT_L
  const { sidebar, ...noSidebarDark } = RIGHT_D
  const w = regionChecks(surfaces(noCanvas, noSidebarDark), { regions: REGIONS })
  assert.ok(w.some((x) => x.startsWith('Region canvas is measured (light, dark) but the canvas has no --taste-surface-canvas outside the dark block: add it in :root')), w.join('\n'))
  assert.ok(w.some((x) => x.startsWith('--taste-surface-sidebar has no dark value, and the app digest has dark regions (sidebar dark: #151b23)')), w.join('\n'))
  const same = { light: [{ name: 'header', surface: '#ffffff' }], dark: [{ name: 'header', surface: '#ffffff' }] }
  assert.deepEqual(regionChecks(surfaces({ header: '#fff' }, {}), { regions: same }), []) // a dark surface equal to the light one needs no dark value
  assert.deepEqual(regionChecks(surfaces({}, {}), { regions: { light: [], dark: [] } }), []) // an older digest: nothing to hold
})

test('A-08 (R-07b): a key-screen component with no piece and no coverage line warns, and goes silent once one exists', async () => {
  const { componentChecks } = await lib()
  const comps = [{ kind: 'bar', screens: 1, N: 3, count: 1, height: 8, segments: 5 }, { kind: 'table', screens: 1, N: 3, count: 2, headAlign: 'center' }, { kind: 'code', screens: 2, N: 3, count: 3 }]
  const w = componentChecks(['Tabs · Tab bar in the header', 'Header · repo'], '- Code tab · snapped\n', comps)
  assert.deepEqual(w, [
    'Component segmented bar (1 on 1/3 screens, 8px tall, 5 segments) has no piece and no coverage.md line: draw it, or add “component bar · skipped: <why>” to coverage.md.',
    'Component table (2 on 1/3 screens, header cells center) has no piece and no coverage.md line: draw it, or add “component table · skipped: <why>” to coverage.md.',
    'Component code block (3 on 2/3 screens) has no piece and no coverage.md line: draw it, or add “component code · skipped: <why>” to coverage.md.',
  ]) // A-08: the Languages bar and README table missing; a "Tab bar" piece and a "Code tab" line cover neither
  assert.deepEqual(componentChecks(['Languages · the segmented bar', 'Code · README blocks'], '- README table · skipped: drawn in prose only\n', comps), []) // A-08: silent once they exist or are dismissed
  assert.deepEqual(componentChecks([], '- component bar · skipped: x\n- component table · skipped: y\n- component code · skipped: z\n', comps), [])
})

test('R-01: an icon file in icons.json needs a coverage.md licence line', async () => {
  const { iconLicences } = await lib()
  const icons = { icons: [{ key: 'octicons:repo', file: 'icons/octicons-repo.svg', source: 'page', licence: 'MIT' }, { key: 'sidebar calendar', file: 'icons/sidebar-calendar.svg', source: 'lucide', licence: 'ISC (lucide-static 1.94.0)', standInFor: 'sidebar calendar' }, { key: 'size:16x16', file: null, source: 'none', licence: null }] }
  assert.deepEqual(iconLicences(icons, ''), [
    'Icon icons/octicons-repo.svg (page, MIT) has no licence line in coverage.md: add “icons/octicons-repo.svg · MIT”.',
    'Icon icons/sidebar-calendar.svg (lucide, ISC (lucide-static 1.94.0)) has no licence line in coverage.md: add “icons/sidebar-calendar.svg · ISC (lucide-static 1.94.0) · stand-in for sidebar calendar”.',
  ]) // a file with no line warns; a size-only icon has no file to license
  assert.deepEqual(iconLicences(icons, '- octicons-repo.svg · MIT (@primer/octicons)\n- sidebar calendar: icons/sidebar-calendar.svg · Lucide, ISC, stand-in for sidebar calendar\n'), [])
  assert.equal(iconLicences(icons, '- octicons-repo.svg · drawn in Icons\n- sidebar-calendar.svg · ISC\n').length, 1) // naming the file without its licence is not a licence line
})

test('check DX-P3-2: the licence is a whole word after the " · " separator; "submit" is not MIT', async () => {
  const { iconLicences } = await lib()
  const icons = { icons: [{ key: 'octicons:repo', file: 'icons/octicons-repo.svg', source: 'page', licence: 'MIT' }] }
  assert.equal(iconLicences(icons, '- octicons-repo.svg · submit button glyph\n').length, 1) // check DX-P3-2: a substring is not the licence
  assert.equal(iconLicences(icons, '- octicons-repo.svg (MIT) drawn in Icons\n').length, 1) // check DX-P3-2: not after the separator
  assert.equal(iconLicences(icons, '- octicons-repo.svg · MIT\n').length, 0) // check DX-P3-2
  assert.equal(iconLicences(icons, '- octicons-repo.svg · page markup · MIT.\n').length, 0)
  const apache = { icons: [{ key: 'material-symbols:home', file: 'icons/home.svg', source: 'page', licence: 'Apache-2.0' }] }
  assert.equal(iconLicences(apache, '- home.svg · Apache-2.0 (Google)\n').length, 0)
  assert.equal(iconLicences(apache, '- home.svg · Apache-2.01\n').length, 1)
})

test('check DX-P2-4: an offline icons.json without an "icons · offline" coverage line warns', async () => {
  const { canvasChecks } = await lib()
  const icons = { offline: true, icons: [{ key: 'octicons:repo', file: null, source: 'none', licence: null }, { key: 'bell', file: null, source: 'none', licence: null }] }
  const html = '<html><head></head><body></body></html>'
  assert.deepEqual(canvasChecks({ html, dir: '.', icons, coverage: '' }).warnings, ['icons/icons.json was written offline (jsdelivr unreachable): 2 icons are size-only boxes. Add “icons · offline: 2 size only” to coverage.md, or run `node measure.mjs icons <taste/slug> --run <R>` again online.']) // check DX-P2-4
  assert.deepEqual(canvasChecks({ html, dir: '.', icons, coverage: '- icons · offline: 2 size only\n' }).warnings, []) // check DX-P2-4: silent once said
  assert.deepEqual(canvasChecks({ html, dir: '.', icons: { ...icons, offline: undefined }, coverage: '' }).warnings, [])
})

test('R-03: --taste-surface-* values are outside the :root cap of 20', async () => {
  const { canvasChecks } = await lib()
  const vars = (n, s) => `<html><head><style>:root { ${Array.from({ length: n }, (_, i) => `--taste-v${i}: ${i}px;`).join(' ')} ${['header', 'sidebar', 'canvas', 'rail', 'footer', 'column'].slice(0, s).map((r) => `--taste-surface-${r}: #fff;`).join(' ')} }</style></head><body></body></html>`
  assert.deepEqual(canvasChecks({ html: vars(20, 6), dir: '.' }).warnings, []) // 26 names, 20 counted
  assert.match(canvasChecks({ html: vars(21, 6), dir: '.' }).warnings[0], /^:root has 21 --taste-\* values \(light\); keep each theme to 20 \(--taste-surface-\* and --taste-text-\* not counted\)/)
})

test('R-03 / R-07a: measuredSizes gives page/check.js each region and the header tab bar', async () => {
  const { measuredSizes } = await import(pathToFileURL(join(SKILL, 'lib', 'check.mjs')).href)
  const d = { regions: REGIONS, bars: { light: [{ kind: 'nav', in: 'header', height: 40, width: 300 }, { kind: 'tablist', in: 'header', height: 48, width: 680 }], dark: [] } }
  assert.deepEqual(measuredSizes(d), { L1: { header: { w: 700, h: 64 }, sidebar: { w: 200, h: 384 }, canvas: { w: 500, h: 384 }, tabbar: { w: 680, h: 48 }, navbar: { w: 0, h: 40 } } }) // check DX-P3: the header nav row as navbar, height only; 1.3.1 L-4: an older digest is one layout, L1
  assert.deepEqual(measuredSizes({ regions: { light: [], dark: [] }, bars: { light: [], dark: [] } }), {})
})

// Through the entrypoint: canvas-audit-ok plus pieces, in a temp folder
const canvasWith = (pieces, edit = (h) => h) => {
  const dir = tmp('dt-u7-')
  copyFileSync(join(FIX, 'canvas-audit-ok', 'canvas.js'), join(dir, 'canvas.js'))
  writeFileSync(join(dir, 'index.html'), edit(readFileSync(canvas('canvas-audit-ok'), 'utf8').replace('</body>', pieces + '\n</body>')))
  return dir
}

test('A-01 / A-02 via M check: a planted ☰ and the logo path fail, exit 1; listed icon files and logo.svg are not stray pictures', { skip: needsChrome }, () => {
  const dir = canvasWith(`
<template id="menu-button" data-name="Header · menu button and logo slot" data-w="320">
  <style>
    :host { display: block; background: var(--taste-ground); color: var(--taste-ink); padding: 20px; }
    button { font: 500 15px/1 var(--taste-sans); border: 1px solid var(--taste-line); border-radius: var(--taste-radius); background: transparent; color: inherit; }
    button:focus-visible { outline: 2px solid var(--taste-accent); }
  </style>
  <button type="button" aria-label="Menu">☰</button>
  <svg width="32" height="32" viewBox="0 0 16 16" fill="currentColor"><path d="${LOGO_D}"/></svg>
</template>`)
  writeFileSync(join(dir, 'logo.svg'), LOGO)
  writeFileSync(join(dir, '.gitignore'), 'source.*\n')
  mkdirSync(join(dir, 'icons'))
  writeFileSync(join(dir, 'icons', 'octicons-repo.svg'), '<svg viewBox="0 0 16 16"><path d="M2 2h12v12H2z"/></svg>')
  writeFileSync(join(dir, 'icons', 'stray.svg'), '<svg viewBox="0 0 16 16"><path d="M2 2h12v12H2z"/></svg>')
  writeFileSync(join(dir, 'icons', 'icons.json'), JSON.stringify({ icons: [{ key: 'octicons:repo', file: 'icons/octicons-repo.svg', source: 'page', licence: 'MIT' }] }))
  const r = m(['check', join(dir, 'index.html'), tmp()])
  assert.equal(r.code, 1, r.out + r.err)
  const got = problems(r.out)
  assert.ok(got.some((p) => p.startsWith('menu-button: “☰” (U+2630) in <button> (the only content of a button) stands in for an icon')), got.join('\n')) // A-01
  assert.ok(got.includes('menu-button draws the logo (a path from logo.svg): the logo is a trademark and never enters a piece; draw a neutral mark of the measured slot\'s size and colour, labelled “logo slot · stand-in”.'), got.join('\n')) // A-02
  assert.ok(got.includes('Add “logo.svg” to the .gitignore beside the canvas: the logo is a trademark, kept for reference, never committed.'), got.join('\n')) // P4
  assert.ok(got.some((p) => p.startsWith('Picture files beside the canvas (icons/stray.svg)')), got.join('\n')) // only the unlisted SVG; logo.svg and the listed file are not stray
  assert.ok(warnings(r.out).some((w) => w.startsWith('Icon icons/octicons-repo.svg (page, MIT) has no licence line in coverage.md')), r.out)
  assert.equal(got.length, 4, got.join('\n'))
})

const layoutRegions = (header = 76) => `
<template id="layout-regions" data-name="Layout · regions" data-w="700" data-h="${header + 384}">
  <style>
    :host { display: block; background: var(--taste-ground); }
    .shell { display: grid; grid-template-columns: 200px 500px; grid-template-rows: ${header}px 384px; }
    .h { grid-column: 1 / 3; background: var(--taste-surface-header); border-bottom: 1px solid var(--taste-line); }
    .s { background: var(--taste-surface-sidebar); } .c { background: var(--taste-surface-canvas); }
  </style>
  <div class="shell"><div class="h" data-region="header"></div><div class="s" data-region="sidebar"></div><div class="c" data-region="canvas"></div></div>
</template>`
const withSurfaces = (light, dark) => (h) => h.replace('--taste-ease: cubic-bezier(.2,.8,.2,1);', `--taste-ease: cubic-bezier(.2,.8,.2,1);\n    ${Object.entries(light).map(([k, v]) => `--taste-surface-${k}: ${v};`).join(' ')}`).replace('--taste-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);', `--taste-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);\n      ${Object.entries(dark).map(([k, v]) => `--taste-surface-${k}: ${v};`).join(' ')}`)

test('A-03 / A-08 via M check --run: a swap, a header 12px off and missing component pieces warn; fixed, they go silent', { skip: needsChrome }, () => {
  const R = run((d) => ({ ...d, regions: REGIONS, bars: { light: [], dark: [] }, components: [{ kind: 'bar', screens: 1, N: 4, count: 1, height: 8, segments: 5 }, { kind: 'table', screens: 1, N: 4, count: 1, headAlign: 'center' }] }))
  const bad = canvasWith(layoutRegions(76), withSurfaces({ ...RIGHT_L, canvas: '#ffffff' }, { ...RIGHT_D, sidebar: '#0d1117', canvas: '#151b23' }))
  const r = m(['check', join(bad, 'index.html'), tmp(), '--run', R])
  assert.equal(r.code, 0, r.out + r.err) // warnings only
  const w = warnings(r.out)
  assert.ok(w.some((x) => x.startsWith('--taste-surface-sidebar (dark) is #0d1117, the measured surface of canvas, not of sidebar (#151b23)')), w.join('\n')) // A-03: planted swap
  assert.ok(w.includes('layout-regions: [data-region=header] is 700×76, measured 700×64 (height +12px): draw it at the measured size, ±2px.'), w.join('\n')) // A-03: header 12px off
  assert.ok(!w.some((x) => /data-region=(sidebar|canvas)/.test(x)), w.join('\n'))
  assert.ok(w.some((x) => x.startsWith('Component segmented bar (1 on 1/4 screens')), w.join('\n')) // A-08: the Languages bar
  assert.ok(w.some((x) => x.startsWith('Component table (1 on 1/4 screens, header cells center)')), w.join('\n')) // A-08: the README table
  const good = canvasWith(layoutRegions(64), withSurfaces({ ...RIGHT_L, canvas: '#ffffff' }, RIGHT_D))
  writeFileSync(join(good, 'coverage.md'), '- Languages bar · skipped: one repository only\n- README table · skipped: drawn as prose\n')
  const ok = m(['check', join(good, 'index.html'), tmp(), '--run', R])
  assert.equal(ok.code, 0, ok.out + ok.err)
  const w2 = warnings(ok.out)
  assert.ok(!w2.some((x) => /swapped|data-region|^Component |--taste-surface/.test(x)), w2.join('\n')) // A-03 / A-08: silent once right
})

test('check DX-P3 via M check --run: an unknown data-region name warns with the measured names; navbar is held to the nav row\'s height', { skip: needsChrome }, () => {
  const R = run((d) => ({ ...d, regions: REGIONS, bars: { light: [{ kind: 'nav', label: 'Global', in: 'header', height: 40, width: 300 }, { kind: 'tablist', label: 'Tabs', in: 'header', height: 48, width: 680 }], dark: [] }, components: [] }))
  const dir = canvasWith(`
<template id="bars" data-name="Layout · nav row" data-w="700" data-h="140">
  <style>
    :host { display: block; background: var(--taste-ground); }
    .n { height: 52px; width: 333px; } .t { height: 40px; }
  </style>
  <div class="n" data-region="navbar"></div><div class="t" data-region="topbar"></div>
</template>`, withSurfaces({ ...RIGHT_L, canvas: '#ffffff' }, RIGHT_D))
  const r = m(['check', join(dir, 'index.html'), tmp(), '--run', R])
  assert.equal(r.code, 0, r.out + r.err)
  const w = warnings(r.out)
  assert.ok(w.includes('bars: unknown region name "topbar": use one of header, sidebar, canvas, tabbar, navbar.'), w.join('\n')) // check DX-P3: not skipped silently
  assert.ok(w.includes('bars: [data-region=navbar] is 333×52, measured 40px tall (height +12px): draw it at the measured size, ±2px.'), w.join('\n')) // check DX-P3: height only, the width is free
})

// 1.3.1 L-4: layouts in the app digest, as merge writes them (GitHub-shaped: a repository shell and a dashboard shell)
const LAYOUTS = [
  { id: 'L1', screens: ['03-repo', '04-repo-dark'], regions: [
    { name: 'header', box: [0, 0, 700, 100], surface: { light: '#f6f8fa', dark: '#010409' }, ownFill: { light: '#f6f8fa', dark: '#010409' }, panel: 'yes' },
    { name: 'canvas', box: [0, 100, 700, 384], surface: { light: '#ffffff', dark: '#0d1117' }, ownFill: { light: null, dark: null }, panel: 'no' },
  ], bars: [{ kind: 'nav', in: 'header', height: 48, width: 700 }], container: { box: [112, 100, 476, 384], maxWidth: 476 } },
  { id: 'L2', screens: ['01-dash', '02-dash-dark'], regions: [
    { name: 'header', box: [0, 0, 700, 64], surface: { light: '#f6f8fa', dark: '#010409' }, ownFill: { light: '#f6f8fa', dark: '#010409' }, panel: 'yes' },
    { name: 'sidebar', box: [0, 64, 200, 384], surface: { light: '#ffffff', dark: '#0d1117' }, ownFill: { light: '#ffffff', dark: '#0d1117' }, panel: 'yes' },
    { name: 'canvas', box: [200, 64, 500, 384], surface: { light: '#ffffff', dark: '#010409' }, ownFill: { light: null, dark: null }, panel: 'no' },
    { name: 'rail', box: [560, 64, 140, 384], surface: { light: '#ffffff', dark: '#010409' }, ownFill: { light: null, dark: null }, panel: 'no' },
  ], bars: [], container: null },
  { id: 'L3', screens: ['05-settings'], regions: [
    { name: 'sidebar', box: [0, 64, 272, 384], surface: { light: '#f6f8fa', dark: null }, ownFill: { light: '#f6f8fa', dark: null }, panel: 'yes' },
  ], bars: [], container: null },
]
const L1_REGIONS = { light: [{ name: 'header', box: [0, 0, 700, 100], surface: '#f6f8fa' }, { name: 'canvas', box: [0, 100, 700, 384], surface: '#ffffff' }], dark: [{ name: 'header', box: [0, 0, 700, 100], surface: '#010409' }, { name: 'canvas', box: [0, 100, 700, 384], surface: '#0d1117' }] }

test('1.3.1 L-4: measuredSizes gives each layout its own sizes, and the container by its width', async () => {
  const { measuredSizes } = await import(pathToFileURL(join(SKILL, 'lib', 'check.mjs')).href)
  const got = measuredSizes({ regions: L1_REGIONS, bars: { light: [], dark: [] }, layouts: LAYOUTS })
  assert.deepEqual(Object.keys(got), ['L1', 'L2', 'L3']) // 1.3.1 L-4
  assert.deepEqual(got.L1, { header: { w: 700, h: 100 }, canvas: { w: 700, h: 384 }, navbar: { w: 0, h: 48 }, container: { w: 476, h: 0 } }) // 1.3.1 L-4: container held by width
  assert.deepEqual(got.L2.header, { w: 700, h: 64 }) // 1.3.1 L-4: not a median of 64 and 100
  assert.equal(got.L2.container, undefined)
})

test('1.3.1 L-4: regionChecks with layouts: each panel needs some token for its light and dark surface; a bare rail needs none', async () => {
  const { regionChecks } = await lib()
  const t = { regions: L1_REGIONS, layouts: LAYOUTS }
  // name-agnostic: tokens named however the builder likes, one per distinct panel surface pair
  const ok = surfaces({ bar: '#f6f8fa', panel: '#ffffff', settings: '#f6f8fa' }, { bar: '#010409', panel: '#0d1117' })
  assert.deepEqual(regionChecks(ok, t), []) // 1.3.1 L-4: L3's sidebar has no dark: its light value is enough; the bare rail and canvases need none
  const missing = regionChecks(surfaces({ bar: '#f6f8fa' }, { bar: '#010409' }), t)
  assert.deepEqual(missing, ['Layout L2 region sidebar is a panel (light #ffffff, dark #0d1117) but no --taste-surface-* token has that light value and that dark value (within ΔE 2): add one in :root, with its dark value in the dark block.']) // 1.3.1 L-4: names the layout and region; L3's sidebar (#f6f8fa light only) is met by bar
  const wrongDark = regionChecks(surfaces({ bar: '#f6f8fa', panel: '#ffffff' }, { bar: '#010409', panel: '#010409' }), t)
  assert.ok(wrongDark.some((w) => w.startsWith('Layout L2 region sidebar is a panel')), wrongDark.join('\n')) // 1.3.1 L-4: the dark value must match too
  assert.ok(!wrongDark.some((w) => /region (rail|canvas)/.test(w)), wrongDark.join('\n')) // 1.3.1 L-4: panel: no needs no token
})

test('1.3.1 L-4: the swapped check runs per layout, and a surface another layout measures for that name is no swap', async () => {
  const { regionChecks } = await lib()
  const t = { regions: L1_REGIONS, layouts: LAYOUTS }
  // --taste-surface-canvas dark #0d1117 is L1's canvas; in L2 it equals the sidebar's dark surface, but it is no swap
  const named = surfaces({ header: '#f6f8fa', sidebar: '#ffffff', canvas: '#ffffff' }, { header: '#010409', sidebar: '#0d1117', canvas: '#0d1117' })
  assert.deepEqual(regionChecks(named, t), []) // 1.3.1 L-4
  const swap = regionChecks(surfaces({ header: '#f6f8fa', sidebar: '#ffffff' }, { header: '#010409', sidebar: '#010409' }), t)
  assert.ok(swap.includes('--taste-surface-sidebar (dark) is #010409, the measured surface of header, not of sidebar (#0d1117) in layout L2: the two look swapped; take each region\'s surface from its own Layout row.'), swap.join('\n')) // 1.3.1 L-4: per layout
})

test('1.3.1 L-4 via M check --run: a region passes at any layout\'s size, or only its data-layout\'s; the container is held by width', { skip: needsChrome }, () => {
  const R = run((d) => ({ ...d, regions: L1_REGIONS, bars: { light: [], dark: [] }, layouts: LAYOUTS, components: [] }))
  const dir = canvasWith(`
<template id="shells" data-name="Layout · shells" data-w="700" data-h="600">
  <style>
    :host { display: block; background: var(--taste-ground); }
    .h100 { height: 100px; } .h64 { height: 64px; } .h76 { height: 76px; } .col { width: 476px; height: 10px; } .col2 { width: 500px; height: 10px; }
  </style>
  <div class="h100" data-region="header"></div>
  <div class="h64" data-region="header"></div>
  <div class="h76" data-region="header"></div>
  <div data-layout="L1"><div class="h64" data-region="header"></div><div class="col" data-region="container"></div></div>
  <div data-layout="L2"><div class="col2" data-region="container"></div></div>
  <div data-layout="L9"><div class="h64" data-region="header"></div></div>
</template>`, withSurfaces({ ...RIGHT_L, canvas: '#ffffff' }, RIGHT_D))
  const r = m(['check', join(dir, 'index.html'), tmp(), '--run', R])
  assert.equal(r.code, 0, r.out + r.err)
  const w = warnings(r.out).filter((x) => x.startsWith('shells:'))
  assert.deepEqual(w, [
    'shells: [data-region=header] is 700×76, measured 700×64 in L2 (nearest; 700×100 in L1) (height +12px): draw it at one layout\'s size, ±2px, and mark the piece with data-layout="L<n>".',
    'shells: [data-region=header] is 700×64, measured 700×100 in L1 (height -36px): draw it at that layout\'s size, ±2px.',
    'shells: unknown region name "container" in layout L2: use one of header, sidebar, canvas, rail.',
    'shells: unknown layout "L9": use one of L1, L2, L3.',
  ], w.join('\n')) // 1.3.1 L-4: 100 and 64 pass unpinned; 64 under data-layout="L1" does not; the 476 container passes in L1
})

// ——— loop 4 U9 (R-12, W7): siteChecks and copiedPhrases, on markup alone ———

const SITE_MD = {
  widths: [375, 768, 1024, 1280, 1440, 1920],
  sections: [{ type: 'hero', count: 3, pages: 2, theme: { light: 3 }, contentWidth: 1200, contentWidths: {} }, { type: 'pricing', count: 1, pages: 1, theme: { light: 1 }, contentWidth: 1100, contentWidths: {} }, { type: 'logo-wall', count: 2, pages: 2, theme: { light: 2 }, contentWidth: 1000, contentWidths: {} }],
  pageTypes: ['home', 'article', 'pricing'],
  fluid: { display: { sizes: { 375: 40, 1440: 80 }, fit: 'clamp(40px, 25px + 3.8vw, 80px)' }, h2: { sizes: { 375: 28, 1440: 32 }, fit: 'clamp(28px, 26.6px + 0.38vw, 32px)' }, body: { sizes: { 375: 16, 1440: 16 }, fit: '16px' } },
}
const siteCanvas = (root, body) => `<!doctype html><html><head><style>:root { --taste-ink: #111111; ${root} }</style></head><body>${body}</body></html>`

test('R-12: siteChecks: each section type and page type needs a piece or a coverage line; each fluid role a --taste-text-* token', async () => {
  const { siteChecks } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const html = siteCanvas('--taste-text-display: clamp(40px, 25px + 3.8vw, 80px);', `
<template id="hero" data-name="Section · hero" data-w="1440"><section data-section="hero"><h1 data-text-role="display">Invented</h1></section></template>
<template id="home" data-name="Layout · home" data-w="1440" data-page-type="home"><div data-block="hero"></div></template>`)
  const coverage = '- section logo-wall · skipped: logos are never drawn; each is a placeholder in the hero\npage-type article · skipped: behind a paywall\nsection pricing · skipped:\n'
  const r = siteChecks({ html, coverage, site: SITE_MD })
  assert.deepEqual(r.problems, [
    'Section type pricing (1 on 1 page) has no piece and no coverage.md line: draw it as a piece with data-section="pricing", or add “section pricing · skipped: <why>” to coverage.md.', // R-12: a skipped line with no reason does not cover
    'Page type pricing has no “Layout · pricing” piece and no coverage.md line: draw its section order with data-page-type="pricing", or add “page-type pricing · skipped: <why>” to coverage.md.', // R-12
  ])
  assert.deepEqual(r.warnings, ['Fluid role h2 (28 / 32px across the widths) has no --taste-text-h2 token: write it in :root as clamp(28px, 26.6px + 0.38vw, 32px), and use it where the role is drawn.']) // R-12: display has its token, body is fixed
})

test('W7: copiedPhrases: 8 consecutive words of the site in the canvas is a problem, named by place and length, never by the words', async () => {
  const { copiedPhrases } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const site = ['Design, build and ship your next website in a single afternoon', 'Pricing', 'Get started']
  const seven = siteCanvas('', '<template id="a" data-name="Section · hero"><h1>Design, build and ship your next website</h1><p>in a planner</p></template>')
  assert.deepEqual(copiedPhrases(seven, site), { ran: true, problems: [] }) // W7: 7 words is not a copy, and a run never joins two blocks
  const eight = siteCanvas('', '<template id="b" data-name="Section · hero"><h1>Design, <em>build</em> and ship your next website in</h1></template><p title="ship your next website in a single afternoon">x</p>')
  const r = copiedPhrases(eight, site)
  assert.deepEqual(r.problems, [
    "piece b shares a run of 8 words with the site's own text (W7): write new copy in the site's voice; a canvas never carries the site's words.", // W7: across inline markup and punctuation
    "index.html outside the pieces shares a run of 8 words with the site's own text (W7): write new copy in the site's voice; a canvas never carries the site's words.", // W7: attribute text counts
  ])
  assert.ok(!r.problems.join(' ').toLowerCase().includes('afternoon')) // W7: the words are never echoed
  const styled = siteCanvas('', '<template id="c" data-name="x"><style>/* Design, build and ship your next website in a single afternoon */</style><!-- Design, build and ship your next website in a single afternoon --><p>ok</p></template>')
  assert.deepEqual(copiedPhrases(styled, site).problems, []) // W7: styles and comments are not visible text
  assert.deepEqual(copiedPhrases(eight, ['Pricing', 'Get started']), { ran: false, problems: [] }) // W7: no 8-word source → it says it could not run
})

test('check round 1: siteChecks: a `section <digest type> · drawn as <type>: <why>` line covers the digest type when a piece has that type', async () => {
  const { siteChecks } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const html = siteCanvas('--taste-text-display: clamp(40px, 25px + 3.8vw, 80px); --taste-text-h2: clamp(28px, 26.6px + 0.38vw, 32px);', `
<template id="hero" data-name="Section · hero" data-w="1440"><section data-section="hero"><h1>Invented</h1></section></template>
<template id="plans" data-name="Section · plans" data-w="1440"><section data-section="feature-grid"><p>Invented</p></section></template>`)
  const base = 'section logo-wall · skipped: logos are never drawn\npage-type home · skipped: x\npage-type article · skipped: x\npage-type pricing · skipped: x\n'
  assert.deepEqual(siteChecks({ html, coverage: base + '- section pricing · drawn as feature-grid: the digest\'s pricing is a plain feature grid\n', site: SITE_MD }).problems, []) // the drawn-as line covers pricing
  assert.deepEqual(siteChecks({ html, coverage: base + 'section pricing · drawn as faq: it is a list of questions\n', site: SITE_MD }).problems, [
    'coverage.md says section pricing is drawn as faq, but no piece has data-section="faq": draw it, or change the line.', // the piece must exist
  ])
  assert.equal(siteChecks({ html, coverage: base + 'section pricing · drawn as feature-grid:\n', site: SITE_MD }).problems.length, 1) // a line without a reason does not cover
})

test('W7: copiedPhrases holds the canvas to sweep.json copy grams: salted hashes of 8-word runs, never the words', async () => {
  const { copiedPhrases, gramHash, gramWords } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
  const { createHash } = await import('node:crypto')
  const para = 'Our studio builds calm software for teams who would rather ship than sit in meetings all afternoon long every week'
  const words = para.toLowerCase().match(/[\p{L}\p{N}']+/gu)
  assert.equal(words.length, 20)
  const salt = 'a1b2c3d4'
  // built by hand, as sweep.json's copyGrams spec says: sha256(salt + ' ' + eight words), first 16 hex
  const grams = []
  for (let i = 0; i + 8 <= words.length; i++) grams.push(createHash('sha256').update(salt + ' ' + words.slice(i, i + 8).join(' ')).digest('hex').slice(0, 16))
  assert.equal(gramHash(salt, words.slice(0, 8)), grams[0]) // the canvas side hashes the same way
  assert.deepEqual(gramWords("It's 2 o'clock, NOW"), ["it's", '2', "o'clock", 'now'])
  const hashed = [{ salt, grams }]
  const nine = siteCanvas('', '<template id="copy" data-name="Section · hero"><p>Here: teams who would rather ship than sit in meetings, then more.</p></template>')
  const r = copiedPhrases(nine, [], 8, hashed)
  assert.equal(r.ran, true)
  assert.deepEqual(r.problems, ["piece copy shares a run of 9 words with the site's own text (W7): write new copy in the site's voice; a canvas never carries the site's words."]) // place and length
  assert.ok(!/meetings|studio|ship/i.test(r.problems.join(' '))) // never the words
  const clean = siteCanvas('', '<template id="new" data-name="Section · hero"><p>A planner for small studios, set in a calm column, with room to breathe.</p></template>')
  assert.deepEqual(copiedPhrases(clean, [], 8, hashed), { ran: true, problems: [] }) // ran, nothing shared
  assert.deepEqual(copiedPhrases(clean, ['Pricing'], 8, []), { ran: false, problems: [] }) // neither labels of 8 words nor grams: could not run
  assert.deepEqual(copiedPhrases(clean, [], 8, [{ salt, grams: [] }]), { ran: false, problems: [] })
})
