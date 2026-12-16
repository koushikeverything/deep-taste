---
category: ship
tags: [ship, publish, public-repo, git, pre-push, private-data, release-branch]
date: 2026-12-16
---

# A public repo with a curated history: ship pushes a release branch, never the working branch

## Problem

At ship for loop 2, `git push -u origin loop2` sent the whole working branch to the public GitHub repo. That included `docs/`, `SPEC.md`, the check reports and eval logs. The private project name ("Nexus") and the local username in file paths were public for about 3 minutes, until the branch was deleted. No secrets were in it.

## Root cause

- The repo has two histories on purpose. The local `main` and the `loop2` branch carry the process record. GitHub's `main` carries one clean commit per release, built from a `public` tree that leaves out `SPEC.md`, `CONCEPTS.md`, `docs/` and `.koushik-jr/`, and turns private names into "Acme". The user decided this on 2026-12-09, and loop 1's ship record says it.
- Ship treated "push the branch, open the PR" as the default. It went straight to the push and read the record only after the remote showed that GitHub's `main` didn't share history with the local one.
- Nothing mechanical stood between the decision and the push. The decision lived in prose: a ship record and a concept line.

## Evidence

- `docs/ship/2026-12-16-loop2.md`, the "Incident" section.
- `git ls-remote` showed `loop2` on the public remote. It was deleted with `git push origin --delete loop2`.
- The release that followed (`e620d88`, PR #1, merged as `72482da`) was built from `origin/main` with the public paths only, and grepped clean before the push.

## Working solution

1. Build `release-<version>` in a separate worktree from `origin/main`. Then `git rm` the public paths and `git checkout loop2 -- <public paths>`.
2. Neutralise private names, then grep the tree for private names and local paths.
3. Run the full suite on that exact tree. The first run caught a test that read `docs/`; it now reads it only when it exists.
4. Commit once with the no-reply author, push only that branch, and open the PR into `main`.

## Enforcement (what catches it now)

- **`.githooks/pre-push`**, enabled with `git config core.hooksPath <repo>/.githooks`. Because the path is absolute, it covers every worktree. For pushes to `github.com/…/deep-taste`, it refuses any ref whose tree contains `docs/`, `SPEC.md`, `CONCEPTS.md`, `.koushik-jr/`, `.githooks/` or `.claude/`, or the private names. Deletes and other remotes pass.
- **Proven on 2026-12-16:**
  - `git push --dry-run origin loop2` is refused, and the hook names the files.
  - The 1.2.0 release commit passes.
  - A branch delete passes.
  - A push to another remote passes.
- **Limit:** a hook is local config, so a fresh clone doesn't have it until `core.hooksPath` is set again. The ship record's step list names this hook.

## Where to apply

Any artifact whose public repo holds a curated history: a release branch rather than the working branch. Check `git merge-base --is-ancestor origin/main <branch>` before any push. If the working branch doesn't contain the remote's `main`, the histories differ on purpose, so stop and read the ship record.

## Pack candidates (for the koushik-jr plugin maintenance pass)

- **Ship step, before any push:** when the remote is public, compare the branch's tree with the publish surface the define stage recorded. If the project keeps process docs out of its public repo, refuse to push the working branch and build a release branch instead.
- **Ship enforcement recipe:** a `pre-push` hook with an excluded-paths list, enabled through an absolute `core.hooksPath` so it covers every worktree.
