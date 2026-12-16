import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { SKILL } from './helpers.mjs'

const { rgba } = await import(pathToFileURL(join(SKILL, 'lib', 'audit.mjs')).href)
const near = (got, want, tol = 1.5) => got.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= tol)

test('A-04: check reads oklch() and oklab() colours (Tailwind v4 writes its palette this way)', () => {
  assert.ok(near(rgba('oklch(62.8% 0.2577 29.23)'), [255, 0, 0]), 'oklch sRGB red') // A-04
  assert.ok(near(rgba('oklab(1 0 0)'), [255, 255, 255]), 'oklab white') // A-04
  assert.ok(near(rgba('oklab(0 0 0)'), [0, 0, 0]), 'oklab black') // A-04
  assert.ok(near(rgba('oklch(0.5 0 0)'), rgba('oklab(50% 0 0)'), 0.01), 'L as a number or a percentage') // A-04
  assert.equal(rgba('oklch(50% 0 0 / 40%)')[3], 0.4) // A-04: alpha as a percentage
  assert.equal(rgba('oklab(0.5 0 0 / 0.25)')[3], 0.25) // A-04: alpha as a number
  const wide = rgba('oklch(0.7 0.4 150)') // outside sRGB
  assert.ok(wide.slice(0, 3).every((v) => v >= 0 && v <= 255), 'out-of-gamut colours are clamped') // A-04
  assert.equal(rgba('oklch(nonsense)'), null) // A-04: unparsable stays null
})
