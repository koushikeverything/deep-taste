# Resume here: deep-taste

**Last updated:** 2026-12-24, 1.5.0 (loop 5, motion) is merged (#10); the benchmark is next. This note is private: `docs/` never goes to GitHub.

## How to pick up

1. Open Claude Code with **`~/Documents/deep-taste`** as the folder. `CLAUDE.md` loads automatically and points here.
2. Say: *"Read docs/RESUME.md and tell me where we are."*
3. Check out the branch that has everything: `git checkout loop5`. It is checked out already.

## Where things stand

- **Live on GitHub:** 1.5.0, [PR #10](https://github.com/koushikeverything/deep-taste/pull/10): how websites move. Merged by the user on 2026-12-24 (`77b08c4`). Not benched. Record: `docs/ship/2026-12-24-loop5.md`; check: `docs/checks/2026-12-24-loop5.md`; design: `docs/design/2026-12-24-loop5.md`.
- **Before it:** 1.4.5, [PR #9](https://github.com/koushikeverything/deep-taste/pull/9), merged by the user on 2026-12-24. Not benched. Record: `docs/ship/2026-12-24-fix145.md`.
- **Before it:** 1.4.4, [PR #8](https://github.com/koushikeverything/deep-taste/pull/8), merged by the user on 2026-12-24 (IST). Record: `docs/ship/2026-12-24-fix144.md`; check: `docs/checks/2026-12-23-fix144.md`.
- **A-09 bench, fifth run, 2026-12-24 (1.4.4; PostHog, Public Domain Review, Pentagram, Wikimedia Foundation, all unseen; two judges each):** deep-taste 8.12, clone-it 8.28, ibelick 7.62.
  Ahead on rebuilds (8.38 vs 8.19), behind on new pages (7.88 vs 8.38). Worst on PostHog, whose page scrolls inside a window. Bar missed. Three faults it exposed are fixed in 1.4.4 but not benched. Report: `~/Documents/deep-taste-bench/A09e-web.md`.
- **Before it:** 1.4.3, [PR #7](https://github.com/koushikeverything/deep-taste/pull/7), merged by the user on 2026-12-23. Record: `docs/ship/2026-12-23-fix143.md`.
- **A-09 bench, fourth run, 2026-12-23 (1.4.3; Allbirds, and bellroy.com, new):** deep-taste 8.56, clone-it 8.44, ibelick 7.69. First in all 4 on Allbirds; second to clone-it in all 4 on Bellroy.
  The 8.0 bar is still missed (icons 7.0 to 7.5, palette 7.5). Report: `~/Documents/deep-taste-bench/A09d-web.md`.
- **Before it:** 1.4.2, [PR #6](https://github.com/koushikeverything/deep-taste/pull/6), merged by the user on 2026-12-23: fonts, icons, page picking, section widths, a fuller blueprint. Record: `docs/ship/2026-12-23-fix142.md`; check: `docs/checks/2026-12-23-fix142.md`.
- **Before it:** 1.4.1, [PR #5](https://github.com/koushikeverything/deep-taste/pull/5), merged by the user on 2026-12-22. Record: `docs/ship/2026-12-22-fix141.md`; check: `docs/checks/2026-12-22-fix141.md`.
- **A-09 bench, third run, 2026-12-23 (1.4.2; the four sites below plus whitney.org):** deep-taste 8.72, clone-it 8.30, ibelick 7.28; first in 17 of 20.
  Two of three parts met; "every dimension at least 8.0" is missed only on Allbirds' new page. Ahead of clone-it on Allbirds, basement and Whitney, level on Linear and Quanta.
  On the four old sites the gain (8.59 to 8.69) is within judge noise. Causes, limits and the 1.4.3 fix list: `~/Documents/deep-taste-bench/A09c-web.md`.
- **A-09 bench, second run, 2026-12-22 (Linear, Allbirds, basement, Quanta):** deep-taste 8.59, clone-it 8.28, ibelick 6.91 (first run: 7.00 / 8.62 / 7.38).
  Two of three parts met; "every dimension at least 8.0" is missed on Linear and Quanta. Treat it as level with clone-it: judges differ by about half a point,
  and clone-it leads on Quanta, the only site the fixes were not made against. Reports: `~/Documents/deep-taste-bench/A09b-web.md` and `A09-web.md`.
- **The Verge is off limits:** its robots.txt bars Claude. Check robots.txt before any new bench site.
- **Project state:** `shipped` (`.koushik-jr/config.yaml`), loop 5. The work branch is `loop5`; everything is committed.
- **Loop 4 records:**
  - `SPEC.md` (loop 3's is archived in `docs/specs/`);
  - `docs/leverage/2026-12-19-manifest.md`;
  - `docs/design/2026-12-19-loop4.md` (U1–U10, W1–W9, "Check round 1 changes");
  - `docs/checks/2026-12-20-loop4.md`;
  - `docs/ship/2026-12-20-loop4.md`.
- **Check, 2026-12-20:** four lenses, no P0. One P1 (clone-it collision) fixed by a new description (1022 characters).
  Every P2 fixed with a test through the entrypoint. Suite: 552 tests, 551 pass, 0 fail.
- **User decisions this loop:**
  - bench sites: Linear, Allbirds, The Verge, basement.studio (2026-12-19); Quanta replaced The Verge (2026-12-22). The Verge files in `web-a09/` were not cleared for deletion: leave them;
  - delete 18 GB of leftover `dt-*` test folders; the tests now clean up at exit (2026-12-20).
- **Not run:** triggering evals (org access: "Your organization has disabled Claude subscription access for Claude Code"). Standing decision: ship on review, run later.
- **Learned:** a 15-minute "hang" in the suite was the Mac sleeping (`pmset -g log`), not a bug. Long runs stretch while it sleeps.

## What's next (pick one)

1. **The benchmark, sixth run** (A-09, R-15 in SPEC), with a motion dimension. It covers 1.4.5 and 1.5.0 in one run.
   - Proposed sites, waiting for the user's OK: resend.com (software), hermanmiller.com (shop), darkroom.engineering (studio), noemamag.com (magazine).
     Reserves: raycast.com, wearecollins.com, hakaimagazine.com. All allow Claude in robots.txt (read 2026-12-24); none was opened or used in a bench before.
   - Passed over: ueno.co bars Claude; locomotive.ca answers 403; glossier.com's robots.txt sets extra rules for agents.
   - Change from the fifth run: STEP-3 bans scroll reveals, so motion could not be judged. Allow motion, scroll each page before the stills, and add filmstrips for the judges.
2. **Then compound** loop 5's lesson (see "Recurring" in the check record).
3. **Decided by the user, 2026-12-24:** the phone menu is not pressed when only its name says "menu". The guard keeps refusing; don't ask again.
4. **Deferred:** a marker file for the throwaway profile; move product-only text out of SKILL.md; the `www` twin judged by the start host's robots.txt;
   clone-it's own side of the boundary (the user's skill); the agent-skill pack's verified date.

## Branches (local)

| branch | what it is |
| --- | --- |
| `loop5` | **Latest private work.** Built on `fix-1.4.5`. |
| `release-1.5.0` | The curated public tree for PR #10 (merged); its worktree is `~/Documents/deep-taste-release-1.5.0`. |
| `fix-1.4.5` | Private work for 1.4.5. |
| `release-1.4.5` | The public tree of PR #9 (merged); its worktree is `~/Documents/deep-taste-release`. |
| `fix-1.4.4` | Private work for 1.4.4. |
| `release-1.4.4` | The public tree of PR #8 (merged). |
| `fix-1.4.3` | 1.4.3 and its records. |
| `release-1.4.3` | The curated public tree for PR #7 (merged). |
| `fix-1.4.2` | 1.4.2 and its records. |
| `release-1.4.2` | The curated public tree for PR #6 (merged). |
| `fix-1.4.1` | Loop 4, the benchmark fixes and their records. |
| `release-1.4.1` | The curated public tree for PR #5 (merged). |
| `loop4` | Through Loop 4 (1.4.0) and the first A-09 result. |
| `loop3` | Through Loop 3 (1.3.0), its check, ship and compound. Built on `fix-1.2.1`. |
| `release-1.3.0` | The curated public tree for PR #3 (merged). |
| `fix-1.2.1` | Loop 1, loop 2, compound, 1.2.1 and docs. |
| `loop2` | Loop 2 plus its compound; `fix-1.2.1` is built on it. |
| `main` | Old, at 2026-12-10. Not updated (the user's call). |
| `public` | Copy of GitHub's `main` (1.4.2). |
| `loop1-*`, `loop2-a/b/c`, `loop2-fix` | Old working branches, merged into the above. |

## Folders

- **`~/Documents/deep-taste`:** the skill and its private docs.
  - `skills/deep-taste/` is the skill itself.
  - `test/` holds the tests.
  - `docs/design`, `docs/checks` and `docs/ship` hold one record per loop.
  - `docs/solutions/` holds the lessons.
  - Also here: `SPEC.md`, `CONCEPTS.md` and the tracker.
- **`~/Documents/deep-taste-bench`:** the benchmark runs on five products (local only, never published).
  - Start with `REPORT.md` and `A14-v120.md`.
  - Rules are in `PROTOCOL.md`; one is "don't edit deep-taste during bench runs".
- **`~/.cache/deep-taste/profiles/`:** saved sign-ins for ClickUp, GitHub, Figma, Notion and Vercel, so walks run hidden. They exist on this Mac only.
- **The koushik-jr plugin:** the `/koushik-jr:*` commands come from it. A new account needs it installed to use them.

## Rules that always apply

**GitHub (the repo is public):**
- Never push a working branch (`main`, `loop2`, `fix-…`).
- Ship only a curated `release-<version>` branch built from `origin/main`, with only these paths: `skills/`, `test/`, `types/`, `README.md`, `LICENSE`, `package.json`, `package-lock.json`, `tsconfig.json`, `.npmrc`, `.gitignore`.
- The release must not contain `docs/`, `SPEC.md`, `CONCEPTS.md`, `CLAUDE.md`, `.koushik-jr/`, `.githooks/` or `.claude/`.
- Replace "Nexus" with "Acme".
- `.githooks/pre-push` refuses a private tree. Recipe: `docs/ship/2026-12-17-guard-121.md`; why: `docs/solutions/ship/public-repo-curated-release.md`.

**The user's acts:**
- Stop at an open PR; the user merges. Never merge, and never push to `main`.
- Merging local `main` and deleting remote branches are the user's call too.

**In the products:**
- Read-only.
- Never type passwords; the user signs in.
- Never pass `--ok` or approval codes on your own; the user approves each one.
- Never bring a browser window to the front.
- No bot-detection evasion.
- Open-licence fonts only.

**Data and process:**
- Private data gets placeholders, and the bench stays local.
- Use the koushik-jr stages: define → design → build → check → ship → (user publishes) → compound. Use evolve for fixes to the published skill.
- After two failed rounds on the same finding, stop and ask the user.

## Commands

- **Full suite:** `npm test` (about 16 minutes), or test files four at a time (about 11), with `check1`, `classify` and `site-run` alone at the end: they count things on the whole machine.
- **One file:** `node --test --test-concurrency=1 test/<file>`.
- **Types:** `npx tsc -p .`
- **Last result, 1.5.0:** 712 tests, 711 pass, 0 fail, 1 skipped; tsc 0. Run it under `caffeinate -i`: a sleeping Mac makes Chrome time out.
- **Stop stuck tests:** `pkill -f 'node[ ]--test'`. The brackets matter: without them the command kills its own shell.
- **Walk a product:** `node skills/deep-taste/explore.mjs open <url> <run-dir>`, then `look`, `click`, `snap` and `close`. Measure with `measure.mjs`.

## Other project on this Mac

The Nexus agent (`~/Documents/Agentic content OS`) is paused. Resume it from `docs/HANDOFF-2026-12-16.md` in that folder.
