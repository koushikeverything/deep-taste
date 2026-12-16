// @ts-check
// S18: an approval is bound to one refused action. A refusal saves a 6-character code in
// R/approvals.json with the command, the target (label, selector, the control's context fingerprint,
// and for type the text) and the page URL, valid 10 minutes. `--ok <code>` lets the same command
// through on the same target and URL, once. A bare --ok, a used or expired code, or a code for another
// target is refused (with a new code for this action, so the agent can ask the user about it).
// U15b P2-2: a refusal for a blocked navigation saves the same action plus the URLs it may open
// (navs), so the same command with that code may open them.
// Residual risk, recorded in the design (S18): the agent relays the code, and R/approvals.json is a
// file the agent can write, so this stops blanket, pre-emptive and reused approvals, not an agent that
// ignores its instructions.
import { randomInt } from 'node:crypto'
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { clean, quote } from './digest-format.mjs'

export const TTL_MS = 10 * 60 * 1000
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
/** A code as --ok takes it: 6 characters of the alphabet above. */
export const CODE = /^[a-z0-9]{6}$/

/**
 * @typedef {{ cmd: string, label: string, sel: string, url: string, extra?: string, ctx?: string }} Action
 * @typedef {Action & { expires: number, used: boolean, navs?: string[] }} Approval
 */

const FILE = 'approvals.json'
/** U15b P3-2: never through a symlink (the run folder is the agent's to write, the file is ours). @param {string} p */
const notLink = (p) => {
  try {
    if (lstatSync(p).isSymbolicLink()) throw new Error(`${p} is a symbolic link: approvals are refused. Delete it and ask the user again.`)
  } catch (e) {
    if (/** @type {any} */ (e).code !== 'ENOENT') throw e
  }
}
/** @param {string} run @returns {Record<string, Approval>} */
const read = (run) => {
  notLink(join(run, FILE))
  let j
  try {
    j = JSON.parse(readFileSync(join(run, FILE), 'utf8'))
  } catch {
    return {}
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return {}
  /** @type {Record<string, Approval>} */
  const out = {}
  for (const k of Object.keys(j)) if (CODE.test(k) && Object.hasOwn(j, k) && j[k] && typeof j[k] === 'object') out[k] = j[k]
  return out
}
/** U15b P3-2: written to a temp file, then renamed over. @param {string} run @param {Record<string, Approval>} all */
const write = (run, all) => {
  if (!existsSync(run)) return
  const t = Date.now()
  // keep the file small: expired codes go
  const kept = Object.fromEntries(Object.entries(all).filter(([, a]) => a.expires > t - TTL_MS))
  notLink(join(run, FILE))
  const tmp = join(run, `.${FILE}.${process.pid}.${randomInt(1e9)}`)
  writeFileSync(tmp, JSON.stringify(kept, null, 2), { flag: 'wx' })
  renameSync(tmp, join(run, FILE))
}

/** An URL as approvals compare it: without its hash. @param {string} u */
export const pageKey = (u) => String(u ?? '').replace(/#.*$/, '')

/** @param {Action} a @param {Action} b */
const same = (a, b) =>
  a.cmd === b.cmd && a.label === b.label && a.sel === b.sel && pageKey(a.url) === pageKey(b.url) && (a.extra ?? '') === (b.extra ?? '') && (a.ctx ?? '') === (b.ctx ?? '')

/**
 * U15b P2-5: spends a code once, atomically: the first process to create R/approvals/<code>.used wins;
 * EEXIST means another run spent it. @param {string} run @param {string} code
 */
const claim = (run, code) => {
  const dir = join(run, 'approvals')
  notLink(dir)
  mkdirSync(dir, { recursive: true })
  try {
    closeSync(openSync(join(dir, `${code}.used`), 'wx'))
    return true
  } catch (e) {
    if (/** @type {any} */ (e).code === 'EEXIST') return false
    throw e
  }
}

/**
 * Does `ok` approve this action? A code that matches an unused, unexpired approval for the same action
 * is spent and its approval returned. Anything else is null.
 * @param {string} run @param {unknown} ok the --ok value @param {Action} action
 * @returns {Approval | null}
 */
export function consume(run, ok, action) {
  if (typeof ok !== 'string' || !CODE.test(ok)) return null
  const all = read(run)
  const a = Object.hasOwn(all, ok) ? all[ok] : undefined
  if (!a || a.used || !(a.expires > Date.now()) || !same(a, action)) return null
  if (!claim(run, ok)) return null
  const now = read(run) // re-read: another process may have written since
  if (Object.hasOwn(now, ok)) {
    now[ok].used = true
    write(run, now)
  }
  return a
}

/**
 * The refusal: saves a new code for this action and returns the error to throw. The message names the
 * action (and its context, so the user can tell which "Delete" is meant) and ends with the line
 * `approve: <code>`.
 * @param {string} run @param {Action & { navs?: string[] }} action @param {string} why one or two sentences, page strings already quoted
 * @param {unknown} ok what --ok carried, to say why it did not pass
 */
export function refusal(run, action, why, ok) {
  let code = ''
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  const all = read(run)
  all[code] = { ...action, url: pageKey(action.url), expires: Date.now() + TTL_MS, used: false }
  write(run, all)
  const was =
    ok === true
      ? 'A bare --ok is not an approval: approvals are one code per action. '
      : typeof ok === 'string'
        ? `--ok ${quote(ok, 20)} is not an approval for this action (it was used, it expired, or it was given for another control, item or page). `
        : ''
  const target = action.label ? quote(action.label, 70) : clean(action.sel || action.url, 120)
  const row = action.ctx ? action.ctx.split('\u0000')[0] : '' // 1.2.1 U7: name the item only when there is one
  const where = row ? `, in ${quote(row, 80)}` : ''
  return new Error(
    `${was}${why} Ask the user first, naming this exact action (${action.cmd} ${target}${where}). Only with their yes to it, run the same command again with --ok ${code} (once, within 10 minutes). Never ask for a blanket yes.\napprove: ${code}`,
  )
}
