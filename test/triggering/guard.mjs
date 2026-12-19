// Guards that make a headless triggering run trustworthy (docs/solutions/evals/headless-triggering-evals.md).
// Pure functions, so they are unit-tested without spending a Claude call.

/** Skills in the init list that share the skill's name, under any plugin prefix. */
export const sameName = (skills, base) => (skills ?? []).filter((s) => s === base || s.endsWith(`:${base}`))

/**
 * Isolation: in the "with" arm, the only skill by that name is the one under test; in the
 * "without" arm there is none. An older installed copy with the same name would otherwise answer
 * for the one under test, and every result would describe the wrong skill.
 * @param {string[] | null} skills the init event's skill list
 * @param {'with' | 'without'} arm @param {string} underTest e.g. "dt-under-test:deep-taste"
 * @returns {string | null} what is wrong, or null
 */
export function isolationProblem(skills, arm, underTest) {
  if (!skills) return 'no init event: the skill list is unknown'
  const base = underTest.split(':').pop()
  const found = sameName(skills, base)
  if (arm === 'with' && (found.length !== 1 || found[0] !== underTest)) return `expected only ${underTest} named "${base}", found [${found.join(', ')}]`
  if (arm === 'without' && found.length) return `expected no skill named "${base}" in the ablation arm, found [${found.join(', ')}]`
  return null
}

/** A run that hit the turn cap before calling any skill: a fire (or a misfire) may have been cut off. */
export const capped = (subtype, fired) => subtype === 'error_max_turns' && fired.length === 0

/**
 * A run that never reached the model is no result (docs/solutions/evals/headless-triggering-evals.md,
 * fourth way): every call refused (an API 403, a signed-out CLI) reads as "did not fire", so every
 * negative case "passes". Refuse the whole report when any run errored or nothing was spent.
 * @param {{ error: string | null, cost: number }[]} results
 * @returns {string | null} why the run is invalid, or null
 */
export function invalidRun(results) {
  if (!results.length) return 'no runs'
  const errs = results.filter((r) => r.error)
  if (errs.length) return `${errs.length} of ${results.length} run(s) errored (first: ${errs[0].error}): those cases never reached the model`
  if (results.reduce((s, r) => s + (r.cost || 0), 0) === 0) return 'total cost $0: no run reached the model'
  return null
}
