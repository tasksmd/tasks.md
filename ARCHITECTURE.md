# Architecture

> Spec-first design. The format ([`spec.md`](spec.md)) is canonical; everything else is a reference implementation.

This file is the root-level architecture summary that the `load-project-context` rule expects. See [`AGENTS.md`](AGENTS.md) for editing rules and the per-package READMEs for implementation detail.

## Layered structure

```
   ┌──────────────────────────────────────────────────────────────┐
   │ spec.md  +  examples/                                         │
   │                  THE SPEC — canonical                         │
   └──────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┴─────────────────┐
            ▼                                   ▼
   ┌────────────────┐                  ┌────────────────┐
   │ @tasks-md/     │                  │ @tasks-md/cli  │
   │   parser       │                  │  (`tasks` bin) │
   │ @tasks-md/lint │                  │                │
   └────────────────┘                  └────────────────┘
                              │
                              ▼
   ┌──────────────────────────────────────────────────────────────┐
   │ skills/<name>/SKILL.md — plain folders every agent loads;     │
   │ they call the `tasks` CLI, or `gh issue` on GitHub issues     │
   └──────────────────────────────────────────────────────────────┘
```

## Repo layout

```text
tasks.md/
+-- spec.md                         # Canonical TASKS.md format spec
+-- README.md                       # User-facing docs and quick start
+-- Agentfile.yaml                  # Repo-local agentbrew manifest (task backend, MCP servers)
+-- examples/                       # Valid TASKS.md example files
+-- skills/
|   +-- README.md                   # What each skill does and where agents load it
|   +-- next-task/SKILL.md          # The task loop
|   +-- task-ops/SKILL.md           # One task operation on the declared backend
|   +-- review-tasks/SKILL.md       # Queue review
|   +-- lint-tasks/ migrate/ setup/ # Lint, backend migration, one-prompt setup
+-- packages/
|   +-- parser/                     # @tasks-md/parser TypeScript package
|   +-- lint/                       # @tasks-md/lint and tasks-lint binary
|   +-- cli/                        # @tasks-md/cli and tasks binary
+-- native/tasks-md/                # Native `tasks-md check-issue` (Rust, no dependencies)
+-- .github/ISSUE_TEMPLATE/task.yml # Task Issue Form with the five pre-registration fields
```

## Packages

| Package | Path | Role |
|---|---|---|
| `@tasks-md/parser` | [`packages/parser/`](packages/parser/) | Parse a TASKS.md file into a typed tree: sections, tasks, metadata (`**ID**`, `**Tags**`, `**Details**`, `**Files**`, `**Acceptance**`, `**Blocked by**`), claim suffixes, policy comments, sub-tasks. Zero runtime dependencies. |
| `@tasks-md/lint` | [`packages/lint/`](packages/lint/) | Validate a TASKS.md against the spec. Ships the `tasks-lint` binary. Used by the `lint-tasks` skill plus CI in repos that adopt it. |
| `@tasks-md/cli` | [`packages/cli/`](packages/cli/) | The `tasks` CLI binary: list, pick, claim, complete and the other task operations on the file and git-native backends, plus `tasks install` for the skills. |

Every package is TypeScript strict-ESM, Node 18+. The workspace at the repo root coordinates them via npm workspaces.

## Cross-agent skills

Every agent loads the same plain folder: `skills/<name>/SKILL.md` with `name` and `description` front matter, plus optional `references/`. There are no per-agent copies and no generator. `tasks install` copies each folder into the agent's skills directory (`.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.gemini/skills/`); `AGENT_MAPPINGS` in [`packages/cli/src/commands/install.ts`](packages/cli/src/commands/install.ts) is the one list of agents.

The `task-ops` skill replaces the old `tasks-mcp` server. It maps each operation to the `tasks` CLI (file and git-native backends) or to `gh issue` (github-issues backend). The CLI keeps no GitHub wrapper of its own.

## Data flow — single task pickup

```
agent /next-task                                          ↓
                ┌── reads TASKS.md (lib: @tasks-md/parser)  ↓
                │                                           ↓
                ├── filters: P0 → P1 → P2 → P3,             ↓
                │   blocked-by satisfied,                   ↓
                │   not already claimed                     ↓
                │                                           ↓
                ├── writes draft plan (if non-trivial)      ↓
                │   to docs/plans/<task-id>.md              ↓
                │   from docs/templates/plan-template.md    ↓
                │                                           ↓
                ├── claims by appending (@agent-id)         ↓
                │                                           ↓
                └── implements + removes task entirely      ↓
                    in the same commit                      ↓
```

The same flow runs whether the agent invokes the `tasks` CLI (subprocess path) or just reads the file directly (parser-library path). The diagram above is the **file backend** — the default. Other backends change where state lives (see Backends).

## Backends

The skills work the same on every backend ([`spec.md` § Task backends](spec.md#task-backends)); only the source of truth and the claim mechanics differ:

| Backend | Source of truth | Claim | Snapshot |
|---|---|---|---|
| **File** (`tasks-md`, default) | `TASKS.md` (human-editable) | best-effort `(@agent)` | the file *is* the surface |
| **Git-native** | append-only `tasks-claims` event log | collision-free git ref compare-and-swap | `TASKS.md` is a generated, single-writer snapshot |
| **GitHub Issues** | open issues with the marker label | issue assignee (`gh issue edit --add-assignee`) | the issue list is the surface; agents run `gh issue` directly |

### Git-native data flow

```
agent /next-task  (backend = git-native)
   ├── fetch tasks-claims ref → fold(log) → open tasks
   ├── pick P0→P1→P2→P3, blocked-by satisfied, unclaimed
   ├── claim: append claimed{claim_id} event → git push (atomic CAS)
   │     ├── fast-forward accepted → won; claim_id is the fencing token
   │     └── non-fast-forward rejected → yield, pick the next task
   ├── implement on a feature branch (commits carry Task:/Task-Claim: trailers)
   └── complete: append completed event → push
                                          │
   scheduled projection job (on tasks-claims push):
       render fold(log) → TASKS.md → single-writer PR  (agents never hand-edit it)
```

The log is the sole source of truth; `TASKS.md` is a materialized view, so a stale snapshot is cosmetic. Robust leases/heartbeats, the projection job, and server-side claim enforcement are phased — see [`spec.md` § Fleet coordination](spec.md#fleet-coordination) and [`docs/plans/deterministic-fleet-claiming.md`](docs/plans/deterministic-fleet-claiming.md).

## Verification

| Surface | Gate |
|---|---|
| TASKS.md edits | `npm run lint` + `npx -y @tasks-md/lint TASKS.md` |
| Spec / parser / lint / CLI / skill changes | `npm run build` + `npm test` + lint |
| README / website changes | `npm run build:site` |

See [`AGENTS.md` § "Verification Gate"](AGENTS.md#verification-gate) for the full per-change matrix.

## Where to read next

| You're here to… | Read |
|---|---|
| Understand the format | [`spec.md`](spec.md) + [`examples/`](examples/) |
| Pick a task | [`skills/next-task/SKILL.md`](skills/next-task/SKILL.md) |
| Validate a TASKS.md | `packages/lint/README.md` |
| Run one task operation | [`skills/task-ops/SKILL.md`](skills/task-ops/SKILL.md) |
| Add a new agent | [`AGENTS.md` § "Canonical Source Boundaries"](AGENTS.md#canonical-source-boundaries) |
| Plan your work | [`docs/templates/plan-template.md`](docs/templates/plan-template.md) |
