// Triggering evals for deep-taste: the design doc's plan (P1-P3, N1-N2, C1-C3)
// run headlessly through `claude -p`, graded on the structured Skill tool call.
//
// Not part of `npm test`: it needs a signed-in Claude Code and costs a little.
// Run: node test/triggering/run.mjs [--reps 3] [--arms with,without]
//
// Isolation: --setting-sources project,local keeps the user's own skills
// (~/.claude/skills, including any older installed deep-taste) out of the run,
// while keeping sign-in. The skill under test and the named siblings are then
// loaded explicitly with --plugin-dir, so collisions are real, not imagined.
// The "without" arm drops the skill under test (the ablation baseline).

import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capped, invalidRun, isolationProblem } from './guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, '.tmp', 'triggering');
const UNDER_TEST = 'dt-under-test:deep-taste';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const REPS = Number(opt('reps', 3));
const ARMS = opt('arms', 'with,without').split(',');
const ONLY = opt('cases', '');
const TURNS = Number(opt('turns', 4));
const BLOCKED = ['Write', 'Edit', 'NotebookEdit', 'Bash', 'WebFetch', 'WebSearch', 'Agent', 'Artifact', 'ArtifactComments', 'ArtifactData', 'DesignSync', 'CronCreate', 'CronDelete', 'RemoteTrigger', 'PushNotification', 'ScheduleWakeup'];

const cases = JSON.parse(readFileSync(join(ROOT, 'test/triggering/cases.json'), 'utf8'))
  .filter(c => !ONLY || ONLY.split(',').includes(c.id));

/** Wrap a skill folder as a plugin so --plugin-dir can load it. */
function wrap(name, skills) {
  const dir = join(OUT, 'plugins', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, '.claude-plugin'), { recursive: true });
  writeFileSync(join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({
    name, version: '0.0.0', description: `eval wrapper: ${name}`, author: { name: 'eval' }, license: 'MIT',
  }, null, 2));
  for (const [as, from] of skills) cpSync(from, join(dir, 'skills', as), { recursive: true });
  return dir;
}

function latest(dir) {
  const v = readdirSync(dir).filter(n => !n.startsWith('.')).sort().pop();
  return join(dir, v);
}

const HOME = homedir();
const plugins = {
  underTest: wrap('dt-under-test', [['deep-taste', join(ROOT, 'skills/deep-taste')]]),
  siblings: [],
};
const cloneIt = join(HOME, '.claude/skills/clone-it');
if (existsSync(cloneIt)) plugins.siblings.push(wrap('sib', [['clone-it', cloneIt]]));
const koushik = join(HOME, '.claude/plugins/cache/koushik-marketplace/koushik');
if (existsSync(koushik)) plugins.siblings.push(latest(koushik));
const figma = join(HOME, '.claude/plugins/cache/claude-plugins-official/figma');
if (existsSync(figma)) plugins.siblings.push(latest(figma));

function run(prompt, arm) {
  const cwd = mkdtempSync(join(tmpdir(), 'dt-trig-'));
  const dirs = [...(arm === 'with' ? [plugins.underTest] : []), ...plugins.siblings];
  const argv = ['-p', prompt, '--setting-sources', 'project,local',
    ...dirs.flatMap(d => ['--plugin-dir', d]),
    // 4 turns: on "build our …" prompts the model looks around the folder first and picks a skill on
    // turn 3; 2 turns cut that off. Anything that writes, runs, fetches, publishes or schedules is off.
    '--output-format', 'stream-json', '--verbose', '--max-turns', String(TURNS),
    '--disallowed-tools', ...BLOCKED];
  return new Promise(res => {
    const p = spawn('claude', argv, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('close', code => {
      rmSync(cwd, { recursive: true, force: true });
      const fired = []; let skills = null; let cost = 0; let error = null; let subtype = null;
      for (const line of out.split('\n')) {
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === 'system' && o.subtype === 'init') skills = o.skills;
        if (o.type === 'assistant') for (const c of o.message?.content || [])
          if (c.type === 'tool_use' && c.name === 'Skill') fired.push(c.input?.skill);
        if (o.type === 'result') { cost = o.total_cost_usd || 0; subtype = o.subtype; if (o.subtype !== 'success' && o.subtype !== 'error_max_turns') error = o.subtype; if (o.is_error) error = `api ${o.api_error_status || ''} ${o.api_error_code || o.result || 'error'}`.trim(); } // a refused run never ran: an error, never a pass
      }
      if (!skills) error = error || `no init (exit ${code}): ${out.slice(0, 200)}`;
      const isolation = isolationProblem(skills, arm, UNDER_TEST);
      res({ fired, skills, cost, error: error || isolation, isolation, capped: capped(subtype, fired) });
    });
  });
}

function grade(c, fired) {
  const dt = fired.some(s => s === UNDER_TEST || s === 'deep-taste' || /:deep-taste$/.test(s));
  if (c.expect === 'fires') return dt;
  return !dt;
}

async function pool(jobs, n) {
  const results = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < jobs.length) { const j = i++; results[j] = await jobs[j](); }
  }));
  return results;
}

mkdirSync(OUT, { recursive: true });
const jobs = [];
for (const c of cases) for (const arm of ARMS) for (let r = 0; r < REPS; r++)
  jobs.push(async () => ({ id: c.id, arm, rep: r, ...(await run(c.prompt, arm)) }));
const results = await pool(jobs, 4);

const loaded = results.find(r => r.skills)?.skills || [];
const rows = [];
let total = 0;
for (const c of cases) for (const arm of ARMS) {
  const rs = results.filter(r => r.id === c.id && r.arm === arm);
  const ok = rs.filter(r => !r.error && grade(c, r.fired)).length;
  const errs = rs.filter(r => r.error).length;
  total += rs.reduce((s, r) => s + r.cost, 0);
  rows.push({ id: c.id, arm, expect: c.expect, pass: `${ok}/${rs.length}`, errors: errs, capped: rs.filter(r => r.capped).length,
    fired: rs.map(r => r.fired.join('+') || '(none)').join(' | ') });
}
const report = { date: new Date().toISOString(), reps: REPS, turns: TURNS, blocked: BLOCKED, arms: ARMS, underTest: UNDER_TEST,
  siblingsLoaded: plugins.siblings, skillsSeenAtInit: loaded, costUsd: Number(total.toFixed(4)), rows, raw: results.map(({ skills, ...r }) => r) };
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
for (const r of rows) console.log(`${r.id.padEnd(3)} ${r.arm.padEnd(8)} expect=${r.expect.padEnd(12)} pass=${r.pass} err=${r.errors} capped=${r.capped}  fired: ${r.fired}`);
const withRows = rows.filter(r => r.arm === 'with');
const failed = withRows.filter(r => { const [a, b] = r.pass.split('/').map(Number); return a !== b; });
console.log(`skills at init: ${loaded.filter(s => /deep-taste|clone-it|koushik:|figma/.test(s)).join(', ')}`);
console.log(`cost $${report.costUsd}  report: ${join(OUT, 'report.json')}`);
const invalid = invalidRun(results);
if (invalid) { console.log(`INVALID RUN: ${invalid}. No row above is a pass or a fail.`); process.exit(3); }
const leaks = results.filter(r => r.isolation);
if (leaks.length) { console.log(`ISOLATION FAILED in ${leaks.length} run(s): ${leaks[0].isolation}. Results above do not describe the skill under test.`); process.exit(2); }
const cappedRuns = results.filter(r => r.capped).length;
if (cappedRuns) console.log(`${cappedRuns} run(s) hit the ${TURNS}-turn cap before any skill call: a late fire or misfire may be hidden. Re-run those cases with --turns ${TURNS + 2}.`);
process.exit(failed.length ? 1 : 0);
