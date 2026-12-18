# hendingar.no — Gemini / Antigravity instructions

The full project contract lives in [`CLAUDE.md`](CLAUDE.md). **Read it before making changes.**

Skills live in `.claude/skills/` and are registered for automatic discovery via
[`.agents/skills.json`](.agents/skills.json):

- **`ship`** (`.claude/skills/ship/SKILL.md`) — required for every change that touches the repo.
- **`local-data`** (`.claude/skills/local-data/SKILL.md`) — local database setup (`db:pull` vs
  `db:seed` vs `db:bootstrap`).
- **`svelte-code-writer`** and **`svelte-core-bestpractices`** — Svelte 5 / SvelteKit conventions.

## Shipping is part of the task

Work in this repo is **not done** while it sits uncommitted or on a local branch. Follow the `ship`
skill end-to-end unless the user asks you to stop before opening or merging a PR:

1. Branch from `origin/main` (`git fetch origin --quiet && git checkout -b <type>/<short-name> origin/main`).
   Never branch off an unmerged branch.
2. Verify with `pnpm verify` (typecheck incl. `svelte-check` → prettier/eslint → unit tests). For UI
   changes, run relevant browser component tests (`vitest run --project client`) and e2e specs
   against the seeded CI database state (`pnpm db:reset && pnpm db:seed && pnpm db:sources && pnpm consolidate && pnpm test:e2e`).
3. Commit with a clear **why**, push, and open a PR with `gh pr create`.
4. Wait for all CI checks to pass (`gh pr checks <N>`), then merge with
   `gh pr merge <N> --squash --delete-branch`. **Never pass `--auto`**: `main` has no required
   status checks configured, so `--auto` merges immediately even while checks are pending or red.
5. Confirm the PR is merged (`gh pr list --state open`) and sync/prune `main` locally. Deploy runs
   automatically on merge to `main`.
