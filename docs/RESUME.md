# Resume here: deep-taste

**Last updated:** 2026-12-17, at the end of the 1.2.1 guard fix. This note is private: `docs/` never goes to GitHub.

## How to pick up

1. Open Claude Code with **`~/Documents/deep-taste`** as the folder. `CLAUDE.md` loads automatically and points here.
2. Say: *"Read docs/RESUME.md and tell me where we are."*
3. Check out the branch that has everything: `git checkout fix-1.2.1`. It is checked out already.

## Where things stand

- **Live on GitHub:** 1.2.1 at github.com/koushikeverything/deep-taste. PR #2 was merged on 2026-12-17 (`46eea1d`).
- **Project state:** `published` (`.koushik-jr/config.yaml`).
- **Tracker:** `docs/tracker.html`. Open it in a browser for the full story.
- **No work is in progress.** Nothing is half-built and nothing is uncommitted.

## What's next (pick one)

1. **Loop 3:** websites, plus icon drawings and surfaces per region. Start with `/koushik-jr:define`, using the user's 2026-12-14 ask: "we will come back again after this phase for websites".
2. **Fewer approval asks.** These view-only controls still ask, as in 1.2.0, because the label-based fix failed two security reviews:
   - GitHub: "Files changed" and "Close user navigation menu";
   - ClickUp: "Goals" and "Close window".

   The fix needs a design that decides from the page's structure, never from wording. Evidence: `docs/design/2026-12-17-guard-121.md`, the "Check pass 2" section.
3. **Optional compound** for 1.2.1. The lesson: loosening a guard by its words fails; loosen only by structure.
4. **Housekeeping (the user's call):**
   - delete the remote branches `release-1.2.0` and `release-1.2.1` on GitHub;
   - fast-forward local `main` to `fix-1.2.1`. `main` is old (2026-12-10) and `fix-1.2.1` contains all of it.

## Branches (local)

| branch | what it is |
| --- | --- |
| `fix-1.2.1` | **Latest private work.** Everything: loop 1, loop 2, compound, 1.2.1 and docs. |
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
