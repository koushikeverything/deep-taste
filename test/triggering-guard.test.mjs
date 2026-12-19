// The triggering runner's trust guards (docs/solutions/evals/headless-triggering-evals.md):
// a same-named installed skill must never stand in for the one under test, and a run cut off by
// the turn cap must be visible rather than read as "did not fire".
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capped, invalidRun, isolationProblem } from './triggering/guard.mjs'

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

// 2026-12-19, loop 3 check: every claude -p call was refused (API 403, $0) and the report showed every
// negative case passing. A run that never reached the model must be refused whole, never graded.
test('invalidRun: an API-refused run, or one that spent nothing, is no result', () => {
  assert.match(invalidRun([{ error: 'api 403 oauth_not_allowed_for_organization', cost: 0 }, { error: null, cost: 0 }]) ?? '', /1 of 2 run\(s\) errored .*403/)
  assert.match(invalidRun([{ error: null, cost: 0 }, { error: null, cost: 0 }]) ?? '', /total cost \$0/)
  assert.equal(invalidRun([]), 'no runs')
  assert.equal(invalidRun([{ error: null, cost: 0.02 }, { error: null, cost: 0.03 }]), null)
})
