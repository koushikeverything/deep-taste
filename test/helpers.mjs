// Shared test helpers. Tests run the skill the way the agent does: through `node measure.mjs …`.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SKILL = join(ROOT, 'skills', 'deep-taste')
export const M = join(SKILL, 'measure.mjs')
export const FIX = join(ROOT, 'test', 'fixtures')
export const BASE = join(ROOT, 'test', 'baseline')

const { findChrome } = await import(pathToFileURL(M).href)
// DEEP_TASTE_TEST_NO_CHROME=1 simulates a machine without Chrome (A-02: Chrome tests skip, never fail).
export const chrome = process.env.DEEP_TASTE_TEST_NO_CHROME ? null : findChrome()
/** Pass as the `skip` option of a Chrome-dependent test: a reason string when there is no Chrome. */
export const needsChrome = chrome ? false : 'No Chrome, Chromium, Edge or Brave found (set CHROME_PATH): Chrome tests skipped.'

/** Runs `node measure.mjs …args` and returns { code, out, err }. */
export function m(args, opts = {}) {
  const r = spawnSync(process.execPath, [M, ...args], { encoding: 'utf8', timeout: 180_000, ...opts })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

export const tmp = (p = 'dt-') => mkdtempSync(join(tmpdir(), p))
export const fileUrl = (p) => pathToFileURL(p).href
export const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
export const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b))
/** check prints temp paths for its shots: drop them so outputs compare across runs. */
export const stripPaths = (s) => s.replace(/^.*\.png$/gm, '<png>')
