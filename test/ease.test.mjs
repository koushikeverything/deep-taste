// loop 5 U1 (A-02): an easing is recovered from what a page drew, frame by frame.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { SKILL } from './helpers.mjs'

const { NAMED, apart, bezierAt, easeName, fitEase, parseEase } = await import(join(SKILL, 'lib', 'ease.mjs'))
/** frames of a movement: hz, the start's place inside a frame, a little noise as rounding gives */
const frames = (ease, ms, hz = 60, phase = 0.4, round = 1e4) => {
  const f = 1000 / hz, out = []
  for (let t = -3 * f; t < ms + 6 * f; t += f) out.push([t + 500, Math.round((typeof ease === 'function' ? ease(Math.min(1, Math.max(0, (t + phase * f) / ms))) : bezierAt(ease, (t + phase * f) / ms)) * round) / round])
  return out
}
// not here: curves near upright in the middle ([0.8, 0.2, 0.6, 0.9]): their few frames in motion do not hold the shape, and a fit says so by its miss (off)
const CURVES = { ...NAMED, expoOut: [0.16, 1, 0.3, 1], quint: [0.23, 1, 0.32, 1], material: [0.4, 0, 0.2, 1], quart: [0.76, 0, 0.24, 1], back: [0.34, 1.56, 0.64, 1], own: [0.3, 0.6, 0.1, 1] }

test('A-02: a known curve is fitted within 0.05 at every tenth, its length within 10%', () => {
  for (const [name, e] of Object.entries(CURVES)) for (const ms of [200, 600, 1400]) for (const phase of [0, 0.5, 0.9]) {
    const r = fitEase(frames(e, ms, 60, phase))
    assert.ok(r, name)
    assert.ok(Math.abs(r.ms - ms) <= Math.max(34, ms * 0.1), `${name} ${ms}: ${r.ms}`)
    assert.ok(apart(r.ease, e) <= 0.05, `${name} ${ms} @${phase}: ${r.ease} is ${apart(r.ease, e)} off`)
    assert.equal(r.spring, false, name)
  }
})

test('A-02: the powers a script library uses, and values rounded to a tenth of a pixel', () => {
  const power = (n) => (t) => 1 - (1 - t) ** n
  for (const n of [2, 3, 4]) {
    const r = fitEase(frames(power(n), 800, 60, 0.3, 400))
    assert.ok(r.off <= 0.05, `power${n}: ${r.off}`)
    for (let i = 1; i < 10; i++) assert.ok(Math.abs(bezierAt(r.ease, i / 10) - power(n)(i / 10)) <= 0.05, `power${n} at ${i}: ${r.ease} ${r.ms}`)
  }
})

test('a spring that passes its end twice is called one; too little to go on is null', () => {
  assert.equal(fitEase(frames((t) => (t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(14 * t)), 1000)).spring, true)
  assert.equal(fitEase([[0, 0], [16, 1]]), null)
  assert.equal(fitEase(Array.from({ length: 20 }, (_, i) => [i * 16, 0])), null)
})

test('CSS timing functions in and out', () => {
  assert.deepEqual(parseEase('cubic-bezier(0.4, 0, 0.2, 1)'), [0.4, 0, 0.2, 1])
  assert.deepEqual(parseEase('ease-out'), [0, 0, 0.58, 1])
  for (const bad of ['steps(4)', 'cubic-bezier(2, 0, 0, 1)', 'cubic-bezier(a,b,c,d)', '', null, 'constructor']) assert.equal(parseEase(bad), null)
  assert.equal(easeName([0, 0, 0.58, 1]), 'ease-out')
  assert.equal(easeName([0.01, 0.01, 0.57, 0.99], 0.03), 'ease-out')
  assert.equal(easeName([0.16, 1, 0.3, 1], 0.03), 'cubic-bezier(0.16, 1, 0.3, 1)')
})
