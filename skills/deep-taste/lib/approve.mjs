// @ts-check
// S18: an approval is bound to one refused action. A refusal saves a 6-character code in
// R/approvals.json with the command, the target (label, selector, and for type the text) and the page
// URL, valid 10 minutes. `--ok <code>` lets the same command through on the same target and URL, once.
// A bare --ok, a used or expired code, or a code for another target is refused (with a new code for
// this action, so the agent can ask the user about it).
// Residual risk, recorded in the design (S18): the agent relays the code, so this stops blanket,
// pre-emptive and reused approvals, not an agent that ignores its instructions.
import { randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { clean, quote } from './digest-format.mjs'

export const TTL_MS = 10 * 60 * 1000
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
/** A code as --ok takes it: 6 characters of the alphabet above. */
export const CODE = /^[a-z0-9]{6}$/

/**
 * Now, in ms. Tests may move the clock with DEEP_TASTE_TEST_NOW, honoured only when the process runs
 * under `node --test` (NODE_TEST_CONTEXT is set by the test runner for every test file's process and
 * inherited by the commands a test spawns); anywhere else the variable is ignored.
 */
export const now = () => {
  const t = Number(process.env.DEEP_TASTE_TEST_NOW)
  return process.env.NODE_TEST_CONTEXT && Number.isFinite(t) && process.env.DEEP_TASTE_TEST_NOW ? t : Date.now()
}

/**
 * @typedef {{ cmd: string, label: string, sel: string, url: string, extra?: string }} Action
 * @typedef {Action & { expires: number, used: boolean }} Approval
 */

/** @param {string} run @returns {Record<string, Approval>} */
const read = (run) => {
  try {
    const j = JSON.parse(readFileSync(join(run, 'approvals.json'), 'utf8'))
    return j && typeof j === 'object' ? j : {}
  } catch {
    return {}
  }
}
/** @param {string} run @param {Record<string, Approval>} all */
const write = (run, all) => {
  const t = now()
  // keep the file small: expired codes go
  const kept = Object.fromEntries(Object.entries(all).filter(([, a]) => a.expires > t - TTL_MS))
  if (existsSync(run)) writeFileSync(join(run, 'approvals.json'), JSON.stringify(kept, null, 2))
}

/** An URL as approvals compare it: without its hash. @param {string} u */
export const pageKey = (u) => String(u ?? '').replace(/#.*$/, '')

/** @param {Action} a @param {Action} b */
const same = (a, b) => a.cmd === b.cmd && a.label === b.label && a.sel === b.sel && pageKey(a.url) === pageKey(b.url) && (a.extra ?? '') === (b.extra ?? '')

/**
 * Does `ok` approve this action? A code that matches an unused, unexpired approval for the same action
 * is spent (marked used) and passes. Anything else is false.
 * @param {string} run @param {unknown} ok the --ok value @param {Action} action
 */
export function consume(run, ok, action) {
  if (typeof ok !== 'string' || !CODE.test(ok)) return false
  const all = read(run)
  const a = all[ok]
  if (!a || a.used || a.expires <= now() || !same(a, action)) return false
  a.used = true
  write(run, all)
  return true
}

/**
 * The refusal: saves a new code for this action and returns the error to throw. The message names the
 * action and ends with the line `approve: <code>`.
 * @param {string} run @param {Action} action @param {string} why one or two sentences, page strings already quoted
 * @param {unknown} ok what --ok carried, to say why it did not pass
 */
export function refusal(run, action, why, ok) {
  let code = ''
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  const all = read(run)
  all[code] = { ...action, url: pageKey(action.url), expires: now() + TTL_MS, used: false }
  write(run, all)
  const was =
    ok === true
      ? 'A bare --ok is not an approval: approvals are one code per action. '
      : typeof ok === 'string'
        ? `--ok ${quote(ok, 20)} is not an approval for this action (it was used, it expired, or it was given for another control or page). `
        : ''
  const target = action.label ? quote(action.label, 70) : clean(action.sel || action.url, 120)
  return new Error(
    `${was}${why} Ask the user first, naming this exact action (${action.cmd} ${target}). Only with their yes to it, run the same command again with --ok ${code} (once, within 10 minutes). Never ask for a blanket yes.\napprove: ${code}`,
  )
}
