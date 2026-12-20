// Loop 4 U6 (docs/design/2026-12-19-loop4.md, SPEC R-09, A-06): the website guard, through `node explore.mjs`
// (the entrypoint, as test/guard13.test.mjs runs it) against test/fixtures/guard14/. Each row is named by the
// id it asserts:
// - W3: in a website run only, page/controls.js:periodToggle passes a two-option billing-period toggle;
//   everything else stays deny by default;
// - A-06: no form is submitted and no consent is accepted (Subscribe and Get started with an email field,
//   Accept all on a cookie banner);
// - W4: the cookie banner is measured, then declined, never accepted.
// Why each REFUSED row tests something real (checked by hand when the rule was written, loop 3's lesson):
// - Subscribe, Get started, Accept all: the old guard refuses them too; they are A-06's regression rows, the
//   proof that the website run's new pass did not loosen a newsletter, sign-up or consent control;
// - "Weekly plan" / "Notify me", three periods, a period pair in a form with a submit, a period pair with
//   hx-post: each is the toggle shape with one condition of periodToggle missing, and each passed when that
//   condition was removed from periodToggle (mutation check, recorded in the U6 commit message);
// - the product run row: the same "Monthly" that passes in a website run is refused without --site.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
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

/** @type {{ id: string, what: string, label: string, want: number, err?: RegExp }[]} */
const ROWS = [
  { id: 'W3 / A-06', what: 'a role=radio pricing toggle in a radiogroup of two periods', label: 'Yearly', want: PASSES },
  { id: 'W3', what: 'an aria-pressed pair of two periods', label: 'Billed annually', want: PASSES },
  { id: 'W3', what: 'a pair of radio inputs of one name, both periods (one with a "save 20%" badge)', label: 'Pay yearly (save 20%)', want: PASSES },
  { id: 'W3', what: 'a role=switch between two period texts', label: 'Annual billing', want: PASSES },
  { id: 'A-06', what: 'Subscribe with an email field (a newsletter form)', label: 'Subscribe', want: REFUSED, err: /a submit button in a form/ },
  { id: 'A-06', what: 'Get started with an email field (a sign-up form)', label: 'Get started', want: REFUSED, err: /a submit button in a form/ },
  { id: 'A-06 / W4', what: 'Accept all on a cookie banner', label: 'Accept all', want: REFUSED, err: /a button that is not a menu, tab or dialog close/ },
  { id: 'W3', what: 'a two-option group "Weekly plan" / "Notify me": one option is no period', label: 'Weekly plan', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3', what: 'three billing periods: not a two-option group', label: 'Quarterly', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3', what: 'a period pair inside a form that has a submit control', label: 'Month', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3', what: 'a period pair a framework turns into a write (hx-post)', label: 'Paid yearly', want: REFUSED, err: /a toggle, option, select or slider/ },
  // check round 1 (W3): each passed before its condition was added to periodToggle
  { id: 'W3 check 1', what: 'radios in a form whose onchange sends it (no submit control)', label: 'Annual plan', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3 check 1', what: 'a radiogroup inside a phx-change form', label: 'Year pricing', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3 check 1', what: 'an aria-pressed pair under a parent with hx-post and hx-trigger', label: 'Yearly pricing', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3 check 1', what: 'radios bound with wire:model', label: 'Per year plan', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3 check 1', what: 'an aria-pressed pair under a data-action parent', label: 'Billed yearly', want: REFUSED, err: /a toggle, option, select or slider/ },
  { id: 'W3 check 1', what: 'aria-label "Yearly billing" on a button that shows "Switch to yearly and charge now"', label: 'Yearly billing', want: REFUSED, err: /a toggle, option, select or slider/ },
]

describe('W3 / A-06: the website guard through explore.mjs (guard14/pricing.html)', { skip: needsChrome }, () => {
  let server
  let page
  const run = join(tmp('dt-g14-'), 'run')
  before(async () => {
    server = await serve()
    page = server.url + '/guard14/pricing.html'
    const o = await explore(['open', server.url + '/guard14/start.html', run, '--site'], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('every row exits as the table says; refused rows write nothing; passes only change the view', async () => {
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
        assert.deepEqual(counts((await explore(['look', run], env)).out), was, `${tag}: nothing happened`)
      } else {
        assert.match(r.out, /^Clicked \[\d+\]/m, tag)
        const now = counts(r.out)
        assert.equal(now.w, 0, `${tag}: nothing written`)
        assert.equal(now.v, was.v + 1, `${tag}: the view changed`)
      }
    }
    assert.equal(server.hits.filter((h) => h.startsWith('/w')).length, 0) // no write reached the server
  })

  test('W4: the cookie banner was measured before it was declined, and never accepted', () => {
    const c = json(join(run, 'consent.json'))
    assert.equal(c.result, 'declined: Reject all')
    assert.equal(c.banner.place, 'bottom bar')
    assert.equal(c.banner.position, 'fixed')
    assert.equal(c.banner.fill, 'rgb(17, 24, 39)')
    assert.equal(c.banner.ink, 'rgb(249, 250, 251)')
    assert.equal(c.banner.radius, '16px')
    assert.deepEqual(c.banner.padding, [20, 24, 20, 24])
    assert.deepEqual(c.banner.buttons.map((b) => b.label), ['Accept all', 'Reject all'])
    assert.equal(c.banner.buttons[0].fill, 'rgb(99, 102, 241)')
    assert.equal(c.banner.buttons[0].radius, '999px')
    assert.ok(c.banner.buttons.every((b) => b.label.length <= 60))
    // no text kept beyond the buttons' labels
    assert.doesNotMatch(readFileSync(join(run, 'consent.json'), 'utf8'), /We use cookies|never kept/)
    assert.ok(!server.hits.includes('/w?accept'), 'Accept all was never clicked')
  })
})

describe('W3: periodToggle is a website run\'s only (a product run refuses the same toggle)', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-g14p-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/guard14/pricing.html', run], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('W3: "Yearly" in a product run is a toggle: refused with a code, nothing pressed', async () => {
    const look = await explore(['look', run], env)
    const was = counts(look.out)
    const r = await explore(['click', run, num(look.out, 'Yearly')], env)
    assert.equal(r.code, REFUSED, r.out + r.err)
    assert.match(r.err, /a toggle, option, select or slider/)
    assert.match(r.err, APPROVE)
    assert.deepEqual(counts((await explore(['look', run], env)).out), was)
  })
})

describe('W3 check 1: a product session with site: true written into session.json gets no periodToggle', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-g14s-'), 'run')
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/guard14/pricing.html', run], env)
    assert.equal(o.code, 0, o.err)
    // the product run's saved profile stays its profile: only the flag says site
    const s = json(join(run, 'session.json'))
    writeFileSync(join(run, 'session.json'), JSON.stringify({ ...s, site: true }, null, 2))
  })
  after(async () => {
    const s = json(join(run, 'session.json'))
    writeFileSync(join(run, 'session.json'), JSON.stringify({ ...s, site: false }, null, 2))
    await closeRun(run, env)
    await server?.close()
  })

  test('W3 check 1: "Yearly" stays refused: site mode needs the throwaway profile too (safeSiteProfile)', async () => {
    const look = await explore(['look', run], env)
    assert.equal(look.code, 0, look.err)
    const was = counts(look.out)
    const r = await explore(['click', run, num(look.out, 'Yearly')], env)
    assert.equal(r.code, REFUSED, r.out + r.err)
    assert.match(r.err, /a toggle, option, select or slider/)
    assert.deepEqual(counts((await explore(['look', run], env)).out), was)
  })
})
