# Architecture

> Spec-first design. The format ([`spec.md`](spec.md)) is canonical; everything else is a reference implementation.

This file is the root-level architecture summary that the `load-project-context` rule expects. See [`AGENTS.md`](AGENTS.md) for editing rules and the per-package READMEs for implementation detail.

## Layered structure

```
   ┌──────────────────────────────────────────────────────────────┐
   │ spec.md  +  examples/  +  commands/*.md (canonical sources)   │
   │                  THE SPEC — canonical                         │
   └──────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┼─────────────────┐
            ▼                 ▼                 ▼
   ┌────────────────┐ ┌──────────────┐ ┌────────────────┐
   │ @tasks-md/     │ │ tasks-mcp    │ │ @tasks-md/cli  │
   │   parser       │ │              │ │  (`tasks` bin) │
   │ @tasks-md/lint │ │ MCP server   │ │                │
   └────────────────┘ └──────────────┘ └────────────────┘
                              │
                              ▼
   ┌──────────────────────────────────────────────────────────────┐
   │       commands/{claude,codex,cursor,gemini}/                 │
   │       (regenerated from canonical sources by `tasks           │
   │       generate-commands` — never hand-edit)                   │
   └──────────────────────────────────────────────────────────────┘
```

## Repo layout

```text
tasks.md/
+-- spec.md                         # Canonical TASKS.md format spec
+-- README.md                       # User-facing docs and quick start
+-- Agentfile.yaml                  # Repo-local agentbrew MCP manifest
+-- examples/                       # Valid TASKS.md example files
+-- commands/
|   +-- next-task.md                # Shared canonical /next-task source
|   +-- lint-tasks.md               # Shared canonical /lint-tasks source
|   +-- review-tasks.md             # Shared canonical /review-tasks source
|   +-- claude/skills/*/SKILL.md    # Claude Code skill variants
|   +-- codex/skills/*/SKILL.md     # OpenAI Codex skill variants
|   +-- cursor/*.md                 # Cursor command variants
|   +-- gemini/*.toml               # Gemini CLI command variants
+-- packages/
|   +-- parser/                     # @tasks-md/parser TypeScript package
|   +-- lint/                       # @tasks-md/lint and tasks-lint binary
|   +-- mcp/                        # tasks-mcp server
|   +-- conformance/                # Backend capability checks
|   +-- cli/                        # @tasks-md/cli and tasks binary
```

## Packages

| Package | Path | Role |
|---|---|---|
| `@tasks-md/parser` | [`packages/parser/`](packages/parser/) | Parse a TASKS.md file into a typed tree: sections, tasks, metadata (`**ID**`, `**Tags**`, `**Details**`, `**Files**`, `**Acceptance**`, `**Blocked by**`), claim suffixes, policy comments, sub-tasks. Zero runtime dependencies. |
| `@tasks-md/lint` | [`packages/lint/`](packages/lint/) | Validate a TASKS.md against the spec. Ships the `tasks-lint` binary. Used by every agent's `/lint-tasks` skill plus CI in repos that adopt it. |
| `tasks-mcp` | [`packages/mcp/`](packages/mcp/) | Model Context Protocol server. Exposes TASKS.md operations (list, pick, claim, unclaim, complete, add, enrich, and workspace pick) as MCP tools that any MCP-aware agent can call. |
| `@tasks-md/cli` | [`packages/cli/`](packages/cli/) | The `tasks` CLI binary. Supports task pickup and changes, tracker imports, workspace selection, fleet setup, and agent command generation. |
| `@tasks-md/conformance` | [`packages/conformance/`](packages/conformance/) | Test format, operation, and claim guarantees. |

The packages are TypeScript strict-ESM, Node 18+. The workspace at the repo root coordinates them via npm workspaces.

## Cross-agent command generation

Every `/next-task`, `/lint-tasks`, `/setup`, `/migrate`, and `/review-tasks` invocation in every supported agent comes from one canonical markdown file per command:

| Canonical | Generated variants |
|-----------|--------------------|
| `commands/next-task.md` | `commands/claude/skills/next-task/SKILL.md`, `commands/codex/skills/next-task/SKILL.md`, `commands/cursor/next-task.md`, `commands/gemini/next-task.toml` |
| `commands/lint-tasks.md` | `commands/claude/skills/lint-tasks/SKILL.md`, `commands/codex/skills/lint-tasks/SKILL.md`, `commands/cursor/lint-tasks.md`, `commands/gemini/lint-tasks.toml` |
| `commands/setup.md` | `commands/claude/skills/setup/SKILL.md`, `commands/codex/skills/setup/SKILL.md`, `commands/cursor/setup.md`, `commands/gemini/setup.toml` |
| `commands/migrate.md` | `commands/claude/skills/migrate/SKILL.md`, `commands/codex/skills/migrate/SKILL.md`, `commands/cursor/migrate.md`, `commands/gemini/migrate.toml` |
| `commands/review-tasks.md` | `commands/claude/skills/review-tasks/SKILL.md`, `commands/codex/skills/review-tasks/SKILL.md`, `commands/cursor/review-tasks.md`, `commands/gemini/review-tasks.toml` |

Skill variants are folders, installed with `cp -r`. A canonical file can wrap rarely-needed detail in `<!-- reference: <name> -->` … `<!-- /reference -->`; the generator writes that block to the skill's `references/<name>.md` and leaves the heading and a link in `SKILL.md`. Cursor and Gemini variants keep the text inline.

Run `npx tasks generate-commands` after editing a canonical source. The `commands-drift` CI job rejects any PR where a generated variant diverges.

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

The same flow runs whether the agent invokes `tasks-mcp` (MCP path), the `tasks` CLI (subprocess path), or just reads the file directly (parser-library path). The diagram above is the **file backend** — the default. Generated backends keep the identical parser/CLI/MCP surface but change where state lives (see Backends).

## Backends

The task template is portable across backends. The queue source, supported operations, and claim guarantees vary. Compare them in the [feature guide](docs/feature-guide.md#choose-one-queue-source-per-repo).

| Backend | Source of truth | Claim | Snapshot |
|---|---|---|---|
| **File** (`tasks-md`, default) | `TASKS.md` (human-editable) | best-effort `(@agent)` | the file *is* the surface |
| **Git-native** | append-only `tasks-claims` event log | collision-free git ref compare-and-swap | `TASKS.md` is a generated, single-writer snapshot |
| **GitHub Issues** | open issues with the marker label | best-effort issue assignment | the issue list is the surface |
| **Jira** | Jira project named in the declaration | handled in Jira or a separate live integration | CLI import provides a read view |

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

The log is the sole source of truth; `TASKS.md` is a materialized view, so a stale snapshot is cosmetic. Leases and heartbeats are part of Git-native. Projection and server-side enforcement depend on the deployment. See [`spec.md` § Fleet coordination](spec.md#fleet-coordination) and [`docs/plans/deterministic-fleet-claiming.md`](docs/plans/deterministic-fleet-claiming.md).

## Verification

| Surface | Gate |
|---|---|
| TASKS.md edits | `npm run lint` + `npx -y @tasks-md/lint TASKS.md` |
| Spec / parser / lint / MCP / CLI changes | `npm run build` + `npm test` + lint |
| README / website changes | `npm run build:site` |

See [`AGENTS.md` § "Verification Gate"](AGENTS.md#verification-gate) for the full per-change matrix.

## Where to read next

| You're here to… | Read |
|---|---|
| Understand the format | [`spec.md`](spec.md) + [`examples/`](examples/) |
| Pick a task | [open issues](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md) + [`commands/next-task.md`](commands/next-task.md) |
| Validate a TASKS.md | `packages/lint/README.md` |
| Wire MCP to your agent | `packages/mcp/README.md` |
| Add a new agent variant | [`AGENTS.md` § "Canonical Source Boundaries"](AGENTS.md#canonical-source-boundaries) |
| Plan your work | [`docs/templates/plan-template.md`](docs/templates/plan-template.md) |
