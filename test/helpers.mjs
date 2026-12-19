// Shared test helpers. Tests run the skill the way the agent does: through `node measure.mjs …`.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

// Temp folders are removed when the test process ends (they once piled up to 18 GB across runs).
// DEEP_TASTE_KEEP_TMP=1 keeps them, to look at a failing test's output.
const made = new Set()
/** Registers a temp folder for removal at exit, and returns it. */
export const track = (dir) => (made.add(dir), dir)
process.on('exit', () => {
  if (process.env.DEEP_TASTE_KEEP_TMP) return
  for (const d of made) try { rmSync(d, { recursive: true, force: true, maxRetries: 3 }) } catch {}
})
export const tmp = (p = 'dt-') => track(mkdtempSync(join(tmpdir(), p)))
export const fileUrl = (p) => pathToFileURL(p).href
export const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
export const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b))
/** check prints temp paths for its shots: drop them so outputs compare across runs. */
export const stripPaths = (s) => s.replace(/^.*\.png$/gm, '<png>')

export const E = join(SKILL, 'explore.mjs')
/**
 * Runs `node explore.mjs …args` and resolves { code, out, err }. Asynchronous, so a fixture server in
 * the test's own process keeps answering Chrome. Pass env.DEEP_TASTE_PROFILES: a temp dir.
 */
export function e(args, env = {}, { timeout = 120_000, cwd = undefined } = {}) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [E, ...args], { env: { ...process.env, ...env }, cwd })
    let out = ''
    let err = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    const t = setTimeout(() => p.kill(), timeout)
    p.on('close', (code) => {
      clearTimeout(t)
      ok({ code, out, err })
    })
  })
}
/** Ends the Chrome of a run: `close`, then its pid if it is somehow still alive. */
export async function closeRun(run, env = {}) {
  const f = join(run, 'session.json')
  const pid = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).pid : null
  await e(['close', run], env)
  try {
    if (pid) process.kill(pid)
  } catch {}
}

/**
 * F1: an output without the rendered-font fields, for the byte baselines recorded before them.
 * `rendered` depends on the fonts installed on the machine, so the baselines stay without it: a
 * digest.json loses each type row's rendered and webFont (and loop 3's new regions and bars keys);
 * text loses " → rendered <face>".
 * @param {string} s
 */
export function unrendered(s) {
  try {
    const o = JSON.parse(s)
    for (const rows of [o?.type, o?.themes?.light?.type, o?.themes?.dark?.type]) if (Array.isArray(rows)) for (const r of rows) { delete r.rendered; delete r.webFont }
    // loop 3 U4 (R-09): regions and bars are new keys after the old ones; the baselines pin the rest
    // 1.3.1 L-2: and container
    if (o && typeof o === 'object' && !Array.isArray(o)) { delete o.regions; delete o.bars; delete o.container }
    return JSON.stringify(o, null, 2) + (s.endsWith('\n') ? '\n' : '')
  } catch {
    // loop 3 check (DX P1-2): site's digest.md gains the Regions table and Bars, after the old text
    return s.replace(/ → rendered [^·\n]+?(?= · )/g, '').replace(/\n## Regions \((?:light|dark)\)[^\n]*\n(?:\|[^\n]*\n)+(?:Container: [^\n]*\n)?(?:\n### Bars \((?:light|dark)\)[^\n]*\n(?:- [^\n]*\n)+)?/g, '')
  }
}
/**
 * S18: the approval code flow, as the agent follows it after the user's yes: run the command once,
 * read `approve: <code>` from the refusal, and run it again with `--ok <code>`. Resolves the second run's
 * { code, out, err }, plus `first` (the refusal) and `approval` (the code, '' if the first run printed none).
 */
export async function approved(args, env = {}, opts = {}) {
  const first = await e(args, env, opts)
  const approval = (first.err.match(/^approve: ([a-z0-9]{6})$/m) || [])[1] ?? ''
  const second = approval ? await e([...args, '--ok', approval], env, opts) : first
  return { first, approval, ...second }
}
