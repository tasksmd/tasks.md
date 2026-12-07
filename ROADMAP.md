# Roadmap

> Where tasks.md is and what's next. See [`VISION.md`](VISION.md) for the strategic frame and [GitHub issues labeled `tasks.md`](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md) for the active work queue.

This file is the root-level milestone summary that the `load-project-context` rule expects. Detailed work is tracked in [GitHub issues](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md); user-facing capabilities are documented in [`docs/user-stories/`](docs/user-stories/).

Use the [feature guide](docs/feature-guide.md) to compare capabilities by usefulness and attention.

## Capability tracker

| Capability | Status | Captured by |
|---|---|---|
| **Spec v1** — canonical TASKS.md format | ✅ Stable | [`spec.md`](spec.md), [`examples/`](examples/) |
| **Parser** — typed tree from TASKS.md | ✅ Stable | [`@tasks-md/parser`](packages/parser/) |
| **Lint** — validates TASKS.md against spec | ✅ Stable | [`@tasks-md/lint`](packages/lint/) + `tasks-lint` bin |
| **MCP server** — TASKS.md ops as MCP tools | ✅ Stable | [`tasks-mcp`](packages/mcp/) |
| **CLI** — `tasks` binary (list / pick / claim / complete) | ✅ Stable | [`@tasks-md/cli`](packages/cli/) |
| **Cross-agent command generation** — single source of truth for `/next-task` + `/lint-tasks` | ✅ Stable | [`commands/`](commands/) + `tasks generate-commands` + `commands-drift` CI |
| **Per-agent variants** — Claude Code, Codex, Cursor, Gemini CLI. Windsurf and Devin variants removed 2026-10-08 | ✅ Shipped | [`commands/{claude,codex,cursor,gemini}/`](commands/) |
| **One-prompt setup** — paste one prompt; the agent runs `commands/setup.md` (init + AGENTS.md merge + self-install + verify) | ✅ Shipped | [`commands/setup.md`](commands/setup.md), [user story 10](docs/user-stories/10-one-prompt-setup.md) |
| **Plan-first workflow** — agents write `docs/plans/<task-id>.md` before non-trivial work, validated by a reviewer subagent | ✅ Stable | [`docs/plans/next-task-plan-first-workflow.md`](docs/plans/next-task-plan-first-workflow.md), [`docs/templates/plan-template.md`](docs/templates/plan-template.md) |
| **Git-native fleet coordination (G7)** — collision-free claims + leases/heartbeats + path-scoped enforcement + blocked-by, covered by the conformance suite | ✅ Shipped | [`docs/plans/deterministic-fleet-claiming.md`](docs/plans/deterministic-fleet-claiming.md), [`packages/conformance/`](packages/conformance/), [`VISION.md` G7](VISION.md) |
| **Workspace mode** — `tasks pick` aggregates across repos in one or more workspaces | ✅ Shipped | [`spec.md` § Workspaces](spec.md#workspaces), [`packages/cli/src/commands/workspaces.ts`](packages/cli/src/commands/workspaces.ts) |
| **Backend migration** | ✅ Shipped | [Migration command](commands/migrate.md), [GitHub Issues migration](spec.md#moving-a-queue-to-github-issues) |
| **Site / docs hub** — public website at tasksmd.github.io | ✅ Live | [tasksmd.github.io/tasks.md](https://tasksmd.github.io/tasks.md/) |

## Active focus

The repo uses GitHub Issues as its queue. The [open issues](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md) hold the current work, including release tasks and tracker-aware agent pickup. File and Git-native modes remain available to consumers.

## Adoption signals

Adoption is the only metric that matters. Today the spec lands in `~/apps/tooling/agentbrew`, `~/apps/tooling/dotfiles`, some private repos, and any repo any of those agents touch. The npm packages have weekly download counts on the badges in [`README.md`](README.md).

When a new agent vendor ships first-class `/next-task` support, that's a milestone-worthy event — file it under "agent integrations" in [`docs/user-stories/`](docs/user-stories/) and link the upstream PR.

## Where work happens

| Surface | Authoritative file | Cadence |
|---|---|---|
| Open tasks | [GitHub issues](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md) (P0–P3 labels) | Continuous |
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
