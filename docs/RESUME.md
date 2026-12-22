# Resume here: deep-taste

**Last updated:** 2026-12-22, after the Loop 4 website benchmark (A-09, not met). This note is private: `docs/` never goes to GitHub.

## How to pick up

1. Open Claude Code with **`~/Documents/deep-taste`** as the folder. `CLAUDE.md` loads automatically and points here.
2. Say: *"Read docs/RESUME.md and tell me where we are."*
3. Check out the branch that has everything: `git checkout loop4`. It is checked out already.

## Where things stand

- **Live on GitHub:** 1.4.0 (websites, Loop 4), [PR #4](https://github.com/koushikeverything/deep-taste/pull/4), merged by the user on 2026-12-20.
- **A-09 bench, 2026-12-22: not met on all three parts.** Overall clone-it 8.62, ibelick 7.38, deep-taste 7.00.
  Report with causes, limits and the bug list: `~/Documents/deep-taste-bench/A09-web.md`.
  Main cause: `sweep.json` has the gaps between sections, `lib/site-digest.mjs` never prints them.
- **The Verge is off limits:** its robots.txt bars Claude. Check robots.txt before any new bench site.
- **Project state:** `shipped` (`.koushik-jr/config.yaml`). The work branch is `loop4`; everything is committed.
- **Loop 4 records:**
  - `SPEC.md` (loop 3's is archived in `docs/specs/`);
  - `docs/leverage/2026-12-19-manifest.md`;
  - `docs/design/2026-12-19-loop4.md` (U1–U10, W1–W9, "Check round 1 changes");
  - `docs/checks/2026-12-20-loop4.md`;
  - `docs/ship/2026-12-20-loop4.md`.
- **Check, 2026-12-20:** four lenses, no P0. One P1 (clone-it collision) fixed by a new description (1022 characters).
  Every P2 fixed with a test through the entrypoint. Suite: 552 tests, 551 pass, 0 fail.
- **User decisions this loop:**
  - bench sites: Linear, Allbirds, The Verge, basement.studio (2026-12-19);
  - delete 18 GB of leftover `dt-*` test folders; the tests now clean up at exit (2026-12-20).
- **Not run:** triggering evals (org access: "Your organization has disabled Claude subscription access for Claude Code"). Standing decision: ship on review, run later.
- **Learned:** a 15-minute "hang" in the suite was the Mac sleeping (`pmset -g log`), not a bug. Long runs stretch while it sleeps.

## What's next (pick one)

1. **Fix the A-09 losses** (order in the report): section gaps and phone type sizes first, then rerun Linear, Allbirds and basement.
2. **Housekeeping after the PR #4 merge:** reset `public` to `origin/main`, remove the local `release-1.4.0` branch.
   Open question for the user: an editorial site to replace The Verge (suggested: Quanta Magazine).
3. **Compound** loop 4: candidates are at the end of the check report, plus two bench lessons (check robots.txt first; never name the test in a file contenders read).
4. **Loop 5: motion** (planned in SPEC).
5. **Deferred:** a marker file for the throwaway profile; move product-only text out of SKILL.md;
   clone-it's own side of the boundary (the user's skill); update the agent-skill pack's verified date.

## Branches (local)

| branch | what it is |
| --- | --- |
| `loop4` | **Latest private work.** Everything through Loop 4 (1.4.0) and the A-09 result. |
| `loop3` | Through Loop 3 (1.3.0), its check, ship and compound. Built on `fix-1.2.1`. |
| `release-1.3.0` | The curated public tree for PR #3 (pushed); its worktree is `~/Documents/deep-taste-release`. |
| `fix-1.2.1` | Loop 1, loop 2, compound, 1.2.1 and docs. |
| `loop2` | Loop 2 plus its compound; `fix-1.2.1` is built on it. |
| `main` | Old, at 2026-12-10. Not updated (the user's call). |
| `public` | Copy of GitHub's `main` (1.2.1). Releases are built from here. |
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

- **Full suite:** `npm test` (about 16 minutes).
- **One file:** `node --test --test-concurrency=1 test/<file>`.
- **Types:** `npx tsc -p .`
- **Last result on 1.2.1:** 317 tests, 316 pass, 0 fail, 1 skipped; tsc 0.
- **Stop stuck tests:** `pkill -f 'node[ ]--test'`. The brackets matter: without them the command kills its own shell.
- **Walk a product:** `node skills/deep-taste/explore.mjs open <url> <run-dir>`, then `look`, `click`, `snap` and `close`. Measure with `measure.mjs`.

## Other project on this Mac

The Nexus agent (`~/Documents/Agentic content OS`) is paused. Resume it from `docs/HANDOFF-2026-12-16.md` in that folder.
