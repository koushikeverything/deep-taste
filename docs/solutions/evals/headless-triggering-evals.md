---
category: evals
tags: [triggering, headless, claude-p, isolation, ablation, agent-skill, check-stage]
date: 2026-12-10
---

# Headless triggering evals lie in three quiet ways: isolate them, give them room, take away their hands

## Problem

The check stage proves "Claude picks this skill when it should, and not otherwise" by running
`claude -p "<prompt>" --plugin-dir <wrapper>` and reading which `Skill` tool call fired. In the
deep-taste loop-1 check (2026-12-09), the first honest-looking results were wrong three different
ways, each with no error and a clean exit code.

1. **Wrong skill answered.** The user had an older copy of the same skill installed in
   `~/.claude/skills/deep-taste`. With the wrapper loaded too, the init list held both `deep-taste`
   and `dt-under-test:deep-taste`, and the router picked the old one. A "pass" described the old
   description, not the one under test. The ablation arm was broken the same way: removing the
   wrapper still left the old copy loaded, so "without the skill" wasn't.
2. **Real fires cut off.** With `--max-turns 2`, "make our settings screen look like Raycast's"
   and "build our pricing page in vercel.com's style" fired nothing (0/3 each). A trace with 4
   turns showed why. On "build our …" prompts the model first looks around the working folder
   (Glob, Read) and picks a skill on turn 3. At 4 turns both cases went 3/3. The same cap can
   equally hide a late over-trigger on a negative case, so negatives passed at 2 turns proved less
   than they seemed.
3. **The eval reached for real tools.** One 4-turn trace called `Artifact` with
   `action: "publish"`. It failed only by luck ("File not found"). With `Write`/`Bash` blocked, the
   model routed around them to whatever else could produce output.

## Root cause

- A headless run inherits the user's whole environment: personal skills, installed plugins, MCP
  servers and their tools.
- Grading on "did skill X fire within N turns" silently assumes that X is the only candidate by
  that name, and that N turns is enough to decide.

## Evidence

- `docs/checks/2026-12-09-loop1.md` (Triggering evals section). The raw logs are
  `docs/checks/2026-12-09-loop1-triggering/run{1..4}-*.log`. Runs 2 and 3 show the turn-cap effect
  on P4 and C1r.
- The probe that showed the wrong skill answering: the init list held
  `"deep-taste","dt-under-test:deep-taste"`, and the `Skill` call was `{"skill":"deep-taste"}`.

## Failed approaches

- `CLAUDE_CONFIG_DIR=<empty dir>` to get a clean profile: the run ends with
  `"terminal_reason":"api_error"` at $0. A separate config folder loses sign-in.
- Moving the user's installed copy aside to isolate the eval: it works, but it's a change to the
  user's environment made for a test. It's the wrong trade when a flag does the job.

## Working solution (`test/triggering/run.mjs` + `test/triggering/guard.mjs`)

- **Isolate:** run with `--setting-sources project,local`. User-level skills (`~/.claude/skills`)
  and user-enabled plugins drop out, and sign-in is kept. Then load the skill under test **and
  every sibling you want to collide with** explicitly with `--plugin-dir`, wrapping bare skill
  folders in a minimal plugin. Collisions are then real and chosen, not accidental.
- **Assert isolation on every run:** `isolationProblem()` reads the init event's skill list. In
  the "with" arm, the only skill by that name must be the one under test; in the ablation arm
  there must be none. A violation marks the run as an error, and the whole run exits 2 with
  "ISOLATION FAILED".
- **Give it room:** `--max-turns 4` is the default (`--turns` to change it), recorded in the
  report. `capped()` counts runs that hit the cap before any skill call, so a cut-off case is
  visible ("re-run with --turns 6") instead of reading as "didn't fire".
- **Take away its hands:** block everything that writes, runs, fetches, publishes or schedules:
  `Write Edit NotebookEdit Bash WebFetch WebSearch Agent Artifact ArtifactComments ArtifactData
  DesignSync CronCreate CronDelete RemoteTrigger PushNotification ScheduleWakeup`. Routing is
  decided before any of those would be needed.
- **Grade on structure:** grade on the `tool_use` named `Skill` and its `input.skill`, never on
  the output text.

## Where to apply it

- Every koushik-jr check stage for an agent-skill or claude-plugin target.
- Any headless `claude -p` probe whose answer depends on which skill or plugin the router picks.
- Pre-flight: read the init event's `skills` list before reading any result.

## The enforcement question

**Mechanism:**
- `test/triggering/guard.mjs` (a hard isolation assertion and a turn-cap counter), called by the
  runner on every run;
- `test/triggering-guard.test.mjs` runs both in `npm test`. It feeds the guard the exact failure
  seen here (an old `deep-taste` beside `dt-under-test:deep-taste`) and asserts it's caught.

**Proven live (2026-12-10):** one case, both arms, `isolation: null`, `capped: 0`, $0.65.

## Pack candidates

For the next koushik-jr plugin maintenance pass. These are observations, each quoted with its
source and date, not instructions.

1. **`agent-skill.md` › Validation & probe protocol** ("`claude plugin validate <dir>` validates
   skills/agents/commands in a plain directory — verified against CLI 2.1.238"). **Observed
   2026-12-09 on Claude Code 2.1.316:** it refuses a bare skill folder, with "No manifest found …
   Expected .claude-plugin/marketplace.json or .claude-plugin/plugin.json". A minimal wrapper
   plugin (`.claude-plugin/plugin.json` plus `skills/<name>/`) passes, `--strict` included.
2. **`agent-skill.md` › Probe line.** `claude -p … --plugin-dir <dir>` should add
   `--setting-sources project,local`, so same-named personal skills don't answer instead.
   Observed 2026-12-09 on 2.1.316: the init skill list loses `~/.claude/skills/*` and keeps sign-in.
   `CLAUDE_CONFIG_DIR` isolation loses sign-in (`api_error`).
3. **`check-rubric.md` › Triggering evals.** `--max-turns` must be at least 4 for "build …"
   prompts: the model explores the folder before choosing a skill (observed 2026-12-09). Block
   publishing and scheduling tools in eval runs (an `Artifact` publish call was attempted).
4. **`upstream.md` › Reference validator.** The npm package `skills-ref` (0.1.5, observed
   2026-12-09) is published by an unrelated individual, not by github.com/agentskills/agentskills.
   Name the install source explicitly.

## Fourth way (2026-12-19, loop 3 check): a refused run reads as "did not fire"

- **Problem.** Every `claude -p` call returned at once with
  `"is_error":true,"api_error_status":403,"api_error_code":"oauth_not_allowed_for_organization"`.
  The organisation had turned off subscription access for Claude Code. The runner treated a `result`
  with `subtype: "success"` as a run that completed and found no `Skill` call, so the report read:
  - every negative passing (2/2);
  - every positive failing (0/2);
  - $0 spent, with exit code 0 from the shell pipeline.

  This is the same shape as loop 1's `claude plugin eval` banner: a gate that did no work and
  looked like a result.
- **Root cause.** Grading "did not fire" assumes the model was asked. A refused call has
  `is_error: true` on the `result` event, and the runner read only `subtype`.
- **Evidence.** `docs/checks/2026-12-18-loop3-triggering/run{1,2}-HOLLOW-api403.log` and
  `docs/checks/2026-12-18-loop3.md`.
- **Enforcement.**
  - `test/triggering/run.mjs` counts `is_error` as an error.
  - `invalidRun()` in `test/triggering/guard.mjs` refuses the whole report (exit 3, `INVALID RUN`)
    when any run errored or the total cost is $0.
  - It is unit-tested in `test/triggering-guard.test.mjs` without spending a call. Probe-verified:
    `--cases N1` under the 403 now prints `INVALID RUN … never reached the model`.
- **Where it applies.** Any eval or benchmark harness that grades absence ("did not fire",
  "no error"). Absence is only evidence when the run provably happened: check cost, turns and error
  fields before grading.
- **Promotion candidate** (second occurrence in this project): a checklist line in koushik-jr's
  check-rubric, "a behavioural gate whose report shows $0 or any `is_error` is invalid, not
  passed". That belongs in the plugin, so it is recorded here for its next maintenance pass.

### Pack candidates

- The agent-skill pack (`references/ecosystems/claude/agent-skill.md`) still says
  `verified: 2026-09-16`. The loop 3 design re-verified its frontmatter facts live against
  agentskills.io on 2026-12-18 (`docs/design/2026-12-18-loop3.md`) and found no change. Candidate:
  set `verified: 2026-12-18` with that citation.
- Observed on 2026-12-19 in this environment (an observation, not a rule): headless `claude -p` can
  be refused per organisation (`oauth_not_allowed_for_organization`), and `bin/jr-doctor`'s canary
  should probe one call for `is_error`.
