# AGENTS.md - tasks.md guide for agents

## Start here

`tasks.md` defines the TASKS.md task-queue spec (`spec.md`) and ships the tools
around it: `packages/parser`, `native/tasks-md`, `packages/cli`,
plus the agent skills (`next-task`, `task-ops`, `review-tasks`, …) as plain folders in `skills/`. The
canonical repo is `github.com/tasksmd/tasks.md`, branch `main`. It is public.

Read this file first. Then open only the doc that the routing table names. Do
not read `README.md` end to end; it is the user landing page. `CLAUDE.md` is a
symlink to this file. The docs map is [`docs/README.md`](docs/README.md).

## Commands

An npm workspace repo. Run commands from the repo root.

| Task | Command |
|---|---|
| Set up from scratch (install, build, test, lint, hooks, doctor) | `bash scripts/setup.sh` |
| Install | `npm ci` |
| Type-check and build every package | `npm run build` |
| All tests | `npm test` |
| Cached gate: build, test, lint (+ e2e, secret scan in `full`) | `npm run check` (`bash scripts/check.sh fast`; `NO_CACHE=1` forces all) |
| Repo-wide checkup (health, gate, stories, metrics, speed, P0s, audit) | `npm run checkup` |
| One package's tests | `npm test -w packages/<name>` |
| User-story e2e tests (packed install, one file per story) | `npm run e2e` |
| Lint docs drift, counts, docs contract (and TASKS.md if one appears) | `npm run lint` |
| Print metrics (adoption, downloads, gate speed) | `bash scripts/metrics.sh` |
| Rebuild the website | `npm run build:site` |
| Run the local CLI | `node packages/cli/dist/cli.js <command>` (after `npm run build`) |

### Verification gate

- Fastest full check: `npm run check` (Turborepo skips steps whose inputs did not change; a step's inputs live in `turbo.json`).
- Docs-only edits: `npm run lint`.
- Spec, parser, lint, CLI, or skill behavior: `npm run build`, `npm test`, `npm run lint`, and `npm run e2e` when a user story can change.
- README or website changes: add `npm run build:site` when rendered output can change.

Do not claim work is complete until those commands pass.

## Where to change what

| I want to… | Change | Update this doc too |
|---|---|---|
| Change the format | `spec.md` | README examples, `examples/`, parser, lint, CLI docs and skills ([rules](docs/editing-rules.md#spec-propagation)) |
| Change parsing | `packages/parser/src/` | `packages/parser/README.md` |
| Add or change a lint rule | `native/tasks-md/src/lint/` | `native/tasks-md/README.md` |
| Change a CLI command | `packages/cli/src/` | `packages/cli/README.md`, README |
| Change a skill (`next-task`, `task-ops`, `review-tasks`, …) | `skills/<name>/SKILL.md` | README, `skills/README.md` |
| Add an agent | `AGENT_MAPPINGS` in `packages/cli/src/commands/install.ts` | `skills/README.md`, [ARCHITECTURE.md](ARCHITECTURE.md#cross-agent-skills) |
| Change the website | `docs/template.html`, `scripts/build-site.js` | none (`docs/index.html` is generated) |
| Change the native `tasks-md` binary | `native/tasks-md/` (Rust, `cargo test`) | `native/tasks-md/README.md` |
| Change CI or release | `.github/workflows/`, `scripts/sync-versions.sh`, `scripts/setup-npm-trusted-publishing.sh` | [docs/release-and-ci.md](docs/release-and-ci.md) |
| Add or change an example | `examples/` (must stay valid TASKS.md) | README if it shows a new feature |
| Add a top-level doc | `docs/<name>.md` | a row in [docs/README.md](docs/README.md) |
| Record a costly-to-reverse decision | `docs/decisions/NNNN-<slug>.md` (ADR) | a row in [docs/decisions/README.md](docs/decisions/README.md) |

## Rules

Full text: [docs/editing-rules.md](docs/editing-rules.md).

1. TypeScript packages are strict ESM for Node.js 18+.
2. Markdown examples stay valid TASKS.md: `# Tasks`, `## P0`–`## P3`, checkbox tasks, indented bold metadata. Fence code with a language tag.
3. Prefer small, obvious APIs. Merge overlapping tools or flags instead of adding new ones.
4. Publishing (`npm publish`, releases, PRs, pushes) needs explicit current-session operator approval. Exception: an npm release via `gh release create` when every check in [docs/release-and-ci.md § Autonomous release](docs/release-and-ci.md#autonomous-release) holds (owner, 2026-10-16).
5. Never bypass hooks with `--no-verify`.
6. Commit only scoped files. Never `git add -A`, `git add .`, `git reset --hard`, or `git clean -fd`.

### Canonical source boundaries

Root docs and `skills/` folders are the truth. Installed copies in agent config
directories are copies made by `tasks install`; never edit them. Edit only the canonical
`skills/<name>/SKILL.md` folders; every agent loads the same folder, so there is nothing to regenerate. Windsurf and Devin support was removed; Augment is frozen. Details:
[docs/editing-rules.md](docs/editing-rules.md#canonical-source-boundaries).

### Task queue

This repo keeps its tasks in **GitHub issues** (`Agentfile.yaml` declares
`task_backend: github-issues`). There is no `TASKS.md` here; never create one.
List with `gh issue list --label tasks.md --state open`. File with
`gh issue create --label tasks.md --label priority/P2` and the task template as
the body (rule-#9 fields included), or the **Task** Issue Form on the web.
Check a body first with `tasks-md check-issue <body.md>` (`native/tasks-md`). Claim by assigning yourself
(`gh issue edit <n> --add-assignee @me`). Finish by merging a PR whose body says
`Closes #<n>`. Non-trivial tasks need a plan in `docs/plans/<issue-number>.md`.
Full policy: [docs/editing-rules.md](docs/editing-rules.md#task-queue-policy).

## Gotchas

- A `TASKS.md` with tasks at the repo root fails `npm run lint`: the backend is `github-issues`, so issues are the one source.
- The `tasks-claim-check` workflow passes early when the base branch declares `task_backend: github-issues`. No `Task:` / `Task-Claim:` trailers are needed. The `tasks-claims` ref is kept only as history.
- Every issue body carries the five rule-#9 fields as `- **Hypothesis**:` … `- **Anchor**:` lines ([rules](docs/editing-rules.md#task-queue-policy)).
- A global `core.hooksPath` makes `lefthook install` refuse; `scripts/setup.sh` warns and goes on. Those shared hooks run instead of this repo's.
- The pre-commit hook scans staged files with gitleaks (`brew install gitleaks`). `CHANGELOG.md` is generated by `scripts/changelog.mjs`; never edit it by hand.
- A test that reads a root file (`.github/`, `scripts/`, …) needs that path in its `turbo.json` inputs, or the cached gate can skip it.
- Event logs are content-free (`docs/observability.md`). Tests run with `TASKS_EVENTS=0` (root `vitest.config.mjs`).
- Every CLI command logs a `cli` run event. Story metrics filter `component != "cli"`. Telemetry tests use fake endpoints; never read or print a PostHog key. README `## Proof` is generated: `node scripts/proof.mjs record && node scripts/proof.mjs readme`.
- E2E tests in `tests/e2e/` bind a local HTTP server (the Jira fake). In the agent sandbox that fails with `listen EPERM`; run `npm run e2e` outside it.
- The backend is read from `Agentfile.yaml` `task_backend:`, `.agents/tasks.config.yaml`, and `.tasksmd.json` (`packages/parser/src/backend-declaration.ts`). Keep them in agreement; lint fails otherwise.
- `.agents/requirements.yaml` maps each agentbrew new-project area to the file that meets it. Change a mapped file, keep the map true.
- Inside this repo, `npx @tasks-md/cli` resolves the unbuilt local package. Run `npm run build`, then `node packages/cli/dist/cli.js`.
- A skill is `skills/<name>/SKILL.md` with `name` and `description` front matter and at least 3 lines of steps. `npm run lint:skills` checks that shape and that every `gh issue` command in a skill uses flags the installed `gh` knows. The agentbrew revamp check also needs one line that starts with `gh issue`.
- The owner's global gitignore lists `TASKS.md`. Fixture git repos in tests need `GIT_CONFIG_GLOBAL=/dev/null`.
- In the agent sandbox, git push, ssh, and `npm ci` network access can fail. Run them outside the sandbox.
- CI may install through a lagging registry mirror. Release, OIDC, and ruleset traps: [docs/release-and-ci.md](docs/release-and-ci.md).
- Hosted CI is free and hardened: pin each action by commit SHA, keep `ubuntu-24.04`, a read-only token, and no secrets beyond the one in publish ([rules](docs/release-and-ci.md#hosted-ci)).

## Delivery

1. Assign yourself an issue (`gh issue edit <n> --add-assignee @me`), then branch `type/short-description` from `main` in a worktree.
2. Make the change with its tests and its docs.
3. Run the verification gate above.
4. Commit with a conventional header.
5. Push and open a PR. The body says `Closes #<n>` and has `## Summary`, `## Details`, `## Docs`, and `## Visual proof` (a pasted terminal transcript).
6. Wait for every CI check, then squash-merge (the issue closes). Remove the worktree and branch.
7. Release: bump with `bash scripts/sync-versions.sh <version>` in a PR, then follow [§ Autonomous release](docs/release-and-ci.md#autonomous-release). Never publish with a token or from a laptop.

## Docs upkeep

- Every behavior change updates its docs in the same PR. The routing table names the doc.
- A gotcha that cost you time goes into `## Gotchas` in the same PR, or becomes a check.
- Every PR body has a `## Docs` section: the docs you changed, or `Docs: none — <reason>`.
- A new top-level `docs/*.md` file needs a row in [docs/README.md](docs/README.md). `npm run lint` runs `scripts/check-docs-contract.mjs`, which checks this file's sections and size, the docs map, the README opening, and that each user story names an outcome metric (test counts only as a `Guard:`) and existing tests.
- The contract: agentbrew `docs/agent-guide-baseline.md`.
