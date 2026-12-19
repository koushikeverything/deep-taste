# Resume here: deep-taste

**Last updated:** 2026-12-19, at the end of Loop 3 (1.3.0 shipped as PR #3, compounded). This note is private: `docs/` never goes to GitHub.

## How to pick up

1. Open Claude Code with **`~/Documents/deep-taste`** as the folder. `CLAUDE.md` loads automatically and points here.
2. Say: *"Read docs/RESUME.md and tell me where we are."*
3. Check out the branch that has everything: `git checkout loop3`. It is checked out already.

## Where things stand

- **Live on GitHub:** 1.2.1. **Loop 3 = 1.3.0 is shipped for review** as
  [PR #3](https://github.com/koushikeverything/deep-taste/pull/3) from `release-1.3.0` (`dd036d7`). Merging it is the user's act.
- **Project state:** `compounded` (`.koushik-jr/config.yaml`). The work branch is `loop3`; everything is committed.
- **Loop 3 records:**
  - `SPEC.md`;
  - `docs/design/2026-12-18-loop3.md`;
  - `docs/checks/2026-12-18-loop3.md`;
  - `docs/ship/2026-12-19-loop3.md`;
  - bench `A10-v130.md`.
- **User decisions, 2026-12-19:**
  - A-04 accepted at 1 of 4 controls;
  - the jsdelivr row amended to add the two catalogue files;
  - triggering evals "ship on review, run later": headless `claude -p` is refused with a 403 (`oauth_not_allowed_for_organization`).
- **A-10 first run (1.3.0 as first shipped): not met.** Overall: deep-taste 6.50, ibelick raw 6.83, refined 6.33. It lost on icons and layout (6.0 each): regions were medians across layouts, there was no container width, dark panels were painted where the source has none, and live "Files changed" was refused.
- **User: "do the fix".** All four are fixed on `loop3` (layouts by signature, container, `panel` flag, the nav overflow rule). A security lens found a P2 in the nav rule, which is fixed. Suite: 424 tests, 423 pass. PR #3 is updated (release-1.3.0 at 63648ea).
- **A-10 re-run (bench `A10-v130b.md`): deep-taste first.** Overall 7.67, against raw 7.00 and refined 6.67. Layout is 8.00, palette 8.00, measured 97. A-10 is still not met, on iconography alone: 7.00, below 8.0 and 0.67 under raw. The causes are the neutral logo and avatar stand-ins (policy) and icons on screens the walk never snapped.
- **User decision, 2026-12-19: "Keep policy, merge".** The neutral logo and avatar policy stays. A-10's iconography line is accepted as short because of that policy. The user merges PR #3 themself.
- **Open:**
  - whether a 1.3.1 should fetch icons named in briefs.
  - Rule worth a fix: Layout piece order counts dark and phone variants, so the dashboard got no piece.

## What's next (pick one)

1. **Decide on PR #3:** merge 1.3.0 as is, or hold it for a short **1.3.1** through `/koushik-jr:evolve`:
   - regions per layout (screen kind), not medians;
   - a measured page container width;
   - surfaces as panels only where the source draws one;
   - "Files changed" on live GitHub: record the signed-in nav and allow known non-interactive custom elements;
   - the logo-slot policy (the user's call: the trademark rule versus the judge's penalty).
2. **Run the 43 triggering cases** once headless access works (an API key or an admin setting): `node test/triggering/run.mjs --reps 2`. It now refuses a hollow run.
3. **Loop 4: websites** (`/koushik-jr:define`).
4. **Housekeeping (the user's call):** delete the remote `release-1.2.0` and `release-1.2.1` branches, update local `main`, and remove the `deep-taste-release` worktree after the merge.
5. **Deferred from the loop 3 check:**
   - move the whole-product canvas detail into a reference (SKILL.md is about 7.1k tokens);
   - clone-it's side of the layout boundary;
   - the description budget (1021 of 1024 characters).

## Branches (local)

| branch | what it is |
| --- | --- |
| `loop3` | **Latest private work.** Everything through Loop 3 (1.3.0), its check, ship and compound. Built on `fix-1.2.1`. |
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
