// The triggering runner's trust guards (docs/solutions/evals/headless-triggering-evals.md):
// a same-named installed skill must never stand in for the one under test, and a run cut off by
// the turn cap must be visible rather than read as "did not fire".
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capped, isolationProblem } from './triggering/guard.mjs'

const UT = 'dt-under-test:deep-taste'

test('isolation: the with arm passes only when the skill under test is the one skill by that name', () => {
  assert.equal(isolationProblem([UT, 'sib:clone-it', 'koushik:plan'], 'with', UT), null)
  assert.match(isolationProblem(['deep-taste', UT], 'with', UT), /found \[deep-taste, dt-under-test:deep-taste\]/) // an older personal copy loaded beside it
  assert.match(isolationProblem(['deep-taste'], 'with', UT), /expected only dt-under-test:deep-taste/) // the wrapper never loaded
  assert.match(isolationProblem(null, 'with', UT), /no init event/)
})

test('isolation: the ablation arm has no skill by that name at all', () => {
  assert.equal(isolationProblem(['sib:clone-it'], 'without', UT), null)
  assert.match(isolationProblem(['deep-taste', 'sib:clone-it'], 'without', UT), /in the ablation arm/)
})

test('turn cap: a run that ended on the cap with no skill call is flagged; one that fired, or ended normally, is not', () => {
  assert.equal(capped('error_max_turns', []), true)
  assert.equal(capped('error_max_turns', [UT]), false)
  assert.equal(capped('success', []), false)
})
