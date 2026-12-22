# Roadmap

> Where tasks.md is and what's next. See [`VISION.md`](VISION.md) for the strategic frame and [GitHub issues labeled `tasks.md`](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md) for the active work queue.

This file is the root-level milestone summary that the `load-project-context` rule expects. Detailed work is tracked in [GitHub issues](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md); user-facing capabilities are documented in [`docs/user-stories/`](docs/user-stories/).

## Capability tracker

| Capability | Status | Captured by |
|---|---|---|
| **Spec v1** — canonical TASKS.md format | ✅ Stable | [`spec.md`](spec.md), [`examples/`](examples/) |
| **Parser** — typed tree from TASKS.md | ✅ Stable | [`@tasks-md/parser`](packages/parser/) |
| **Lint** — validates TASKS.md against spec | ✅ Stable | [`tasks-md lint`](native/tasks-md/) |
| **Task operations skill** — list, pick, claim, release, complete, add, enrich on any backend; runs `gh issue` on GitHub issues. Replaced the `tasks-mcp` server (removed 2026-12-15; the published npm package is frozen) | ✅ Shipped | [`skills/task-ops/`](skills/task-ops/SKILL.md) |
| **CLI** — `tasks` binary (list / search / claim / complete) | ✅ Stable | [`@tasks-md/cli`](packages/cli/) |
| **Plain skill folders** — one `skills/<name>/SKILL.md` per workflow that every agent loads as is. Replaced the per-agent command generator on 2026-12-15 | ✅ Shipped | [`skills/`](skills/) |
| **Per-agent install** — `tasks install` copies the skill folders for Claude Code, Codex, Cursor, and Gemini CLI. Windsurf and Devin support removed 2026-10-08 | ✅ Shipped | [`skills/README.md`](skills/README.md) |
| **One-prompt setup** — paste one prompt; the agent runs the `setup` skill (init + AGENTS.md merge + self-install + verify) | ✅ Shipped | [`skills/setup/SKILL.md`](skills/setup/SKILL.md), [user story 10](docs/user-stories/10-one-prompt-setup.md) |
| **Plan-first workflow** — agents write `docs/plans/<task-id>.md` before non-trivial work, validated by a reviewer subagent | ✅ Stable | [`docs/plans/next-task-plan-first-workflow.md`](docs/plans/next-task-plan-first-workflow.md), [`docs/templates/plan-template.md`](docs/templates/plan-template.md) |
| **Git-native fleet coordination (G7)** — collision-free claims + leases/heartbeats + path-scoped enforcement + blocked-by, proven by the 12-property conformance suite | ✅ Shipped | [`docs/plans/deterministic-fleet-claiming.md`](docs/plans/deterministic-fleet-claiming.md), [`packages/conformance/`](packages/conformance/), [`VISION.md` G7](VISION.md) |
| **Workspace mode** — `next-task` aggregates TASKS.md across nested repos in one or more workspaces, backend-aware | ✅ Shipped | [`spec.md` § Workspaces](spec.md#workspaces), [`packages/parser/src/workspace.ts`](packages/parser/src/workspace.ts) |
| **Dogfood git-native (G8)** — canonical repo converted to git-native (`TASKS.md` is now a generated snapshot) + one-shot `/migrate` command shipped | ✅ Shipped | [`.tasksmd.json`](.tasksmd.json), [`skills/migrate/SKILL.md`](skills/migrate/SKILL.md), [`VISION.md` G8](VISION.md) |
| **Site / docs hub** — public website at tasksmd.github.io | ✅ Live | [tasksmd.github.io/tasks.md](https://tasksmd.github.io/tasks.md/) |

## Road to June 2027

The order is in [VISION.md § What comes first](VISION.md#what-comes-first).

| By | Number | What a visitor can see or run |
|---|---|---|
| 2027-01-31 | every `blocks` row of the floor passes | `npx -y @tasks-md/cli --version` prints the version on `main` ([#57](https://github.com/tasksmd/tasks.md/issues/57)) |
| 2027-05-31 | first reviewed run: about 20 cases, 3 trials each, one named model | a table of pass shares, with and without the skill, and one command that repeats it ([#86](https://github.com/tasksmd/tasks.md/issues/86)) |
| 2027-06-30 | at least 90% of runs pass with the skill, 15 points above the first run | the same table, before and after the skill fixes |

The test waits for the skill eval runner in
[agentbrew](https://github.com/fyodoriv/agentbrew). If that runner is not ready
by 2027-03-31, the maintainer decides between a later date and a small runner here.

## What stops

Until the track has its result, this work serves neither the floor nor the track.
It stays in the queue at P3:

- new fleet commands: rebase, orphan closing, stale sweep
  ([#60](https://github.com/tasksmd/tasks.md/issues/60)–[#62](https://github.com/tasksmd/tasks.md/issues/62));
- research on other task lists ([#63](https://github.com/tasksmd/tasks.md/issues/63));
- a custom domain and maintainer programs ([#65](https://github.com/tasksmd/tasks.md/issues/65), [#66](https://github.com/tasksmd/tasks.md/issues/66));
- local metrics for stories that no one is waiting on ([#78](https://github.com/tasksmd/tasks.md/issues/78)).

Adoption outreach ([#64](https://github.com/tasksmd/tasks.md/issues/64)) stays at P2, because it answers the 2027-10-16 kill rule that an agent outside this repo reads `TASKS.md`.

The non-goals and kill criteria in [VISION.md](VISION.md) stay as they are.

## Adoption signals

Adoption is the only metric that matters. Today the spec lands in `~/apps/tooling/agentbrew`, `~/apps/tooling/dotfiles`, some private repos, and any repo any of those agents touch. The npm packages have weekly download counts on the badges in [`README.md`](README.md).

When a new agent vendor ships first-class `/next-task` support, that's a milestone-worthy event — file it under "agent integrations" in [`docs/user-stories/`](docs/user-stories/) and link the upstream PR.

## Where work happens

| Surface | Authoritative file | Cadence |
|---|---|---|
| Open tasks | [`TASKS.md`](TASKS.md) (P0–P3) | Continuous |
| Plans for non-trivial tasks | [`docs/plans/<task-id>.md`](docs/plans/) | Per-task |
| User stories | [`docs/user-stories/`](docs/user-stories/) (numbered) | New US per shipped capability |
| Spec definition | [`spec.md`](spec.md) | Conservative; breaking changes are spec-version bumps |
| Architecture | [`ARCHITECTURE.md`](ARCHITECTURE.md) + [`AGENTS.md`](AGENTS.md) | Updated in same commit as behavior changes |

## Out-of-scope (won't do)

Per [`VISION.md` § "Non-goals"](VISION.md#non-goals):
- A GUI / project-management tool
- A workflow engine / routing layer
- A graph database for blocked-by edges
- Per-vendor format extensions (every TASKS.md works for every agent)
