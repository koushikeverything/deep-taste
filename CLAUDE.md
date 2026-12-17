# deep-taste (private working copy)

**Resuming?** Read `docs/RESUME.md` first. It covers where the work stands, what's next, the branch map and the rules.

## Rules that always apply

- **The GitHub repo is public.** Push only a curated `release-<version>` branch built from `origin/main`. It may not contain `docs/`, `SPEC.md`, `CONCEPTS.md`, `CLAUDE.md`, `.koushik-jr/`, `.githooks/` or `.claude/`. `.githooks/pre-push` enforces this.
- **Merging is the user's act.** Stop at an open PR. Never merge, and never push to `main`.
- **Read-only in products.**
  - The user signs in and approves each approval code; never type passwords or pass `--ok` on your own.
  - Never bring a browser window to the front.
