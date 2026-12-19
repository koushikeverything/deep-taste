// Temp folders made by the test helpers are removed when the test process ends.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './helpers.mjs'

const child = (env = {}) => spawnSync(process.execPath, ['--input-type=module', '-e',
  `import { tmp } from ${JSON.stringify(join(ROOT, 'test', 'helpers.mjs'))}; import { writeFileSync } from 'node:fs'; const d = tmp('dt-clean-'); writeFileSync(d + '/x.txt', 'x'); console.log(d)`],
  { encoding: 'utf8', env: { ...process.env, ...env } })

test('test hygiene: tmp() folders are removed at process exit', () => {
  const r = child()
  assert.equal(r.status, 0, r.stderr)
  assert.equal(existsSync(r.stdout.trim()), false)
})

test('test hygiene: DEEP_TASTE_KEEP_TMP=1 keeps them for debugging', async () => {
  const r = child({ DEEP_TASTE_KEEP_TMP: '1' })
  const d = r.stdout.trim()
  assert.equal(existsSync(d), true)
  const { rmSync } = await import('node:fs'); rmSync(d, { recursive: true, force: true })
})
