# Concepts

The shared vocabulary for this project: one name per idea, so sessions don't invent five names for one thing.

- **Taste canvas.** The `taste/<slug>/index.html` page the skill produces: the product's values in `:root`, plus every key element as a working piece. Agents build from it.
- **Ablation arm.** In a triggering eval, the same prompts run with the skill under test removed. The difference between the arms is what the skill itself contributes (`test/triggering/run.mjs --arms with,without`).
- **Isolation (triggering evals).** The skill under test is the only skill by its name in the run, and siblings are loaded on purpose. Checked on every run by `test/triggering/guard.mjs`.
- **Turn-capped run.** A headless run that ended on `--max-turns` before any skill call. A fire or misfire may be hidden, so it's counted, never read as "didn't fire".
- **Drawn press.** A pressed state shown by forcing `:active` through DevTools, with no input event sent. It's the opposite of a real press with a click blocker (S2).
- **Public tree.** The `public` branch: `main` minus `SPEC.md`, `docs/` and `.koushik-jr/`, with private names neutralised. It's built fresh for each release, and it's what GitHub's `main` holds.
- **Release branch.** `release-<version>`: one commit on top of GitHub's `main`, holding the public tree for that version. It is the only thing ever pushed to the public repo; `.githooks/pre-push` refuses anything else.
- **Deny-by-default walk (S17).** Without an approval code, `explore.mjs` only does view-only things: same-site links, tabs, openers, search typing and navigation keys. Everything else is refused.
- **Approval code (S18).** A one-use code printed with a refusal, bound to that command, control, item and URL for 10 minutes. `--ok <code>` relays the user's yes for that one action.
- **Blueprint.** `blueprint.md`, written by `measure.mjs blueprint` from a website run: the measured layout of each page type at 1440 and 375. It is generated, never edited, and wins over the canvas pieces when they differ.
- **Website run.** A walk opened with `--site`: a throwaway profile, nothing signed in, held to robots.txt. A product run is the signed-in walk of the user's own app.
