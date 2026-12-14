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
  assert.ok(warnings(checkBad().out).some((g) => /^Shell element “Account” \(sidebar-footer, 4\/4 screens\) has no piece and no coverage\.md line/.test(g))) // A-08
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
