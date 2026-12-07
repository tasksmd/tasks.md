# tasks-mcp

[![npm](https://img.shields.io/npm/v/tasks-mcp)](https://www.npmjs.com/package/tasks-mcp)

MCP server for [TASKS.md](https://github.com/tasksmd/tasks.md) — exposes queue tools to MCP-compatible clients.

## Install

```bash
npm install -g tasks-mcp
```

Or run directly with npx:

```bash
npx -y tasks-mcp
```

## Use

Add the server to your MCP client config. Example for Claude Code:

```json
{
  "mcpServers": {
    "tasks": {
      "command": "npx",
      "args": ["tasks-mcp"],
      "env": { "TASKS_MCP_DIR": "/path/to/your/repo" }
    }
  }
}
```

In file mode, the server discovers TASKS.md files from the Git root and parses them with [the shared parser](../parser/). In a Git-native or GitHub Issues repo, list, pick, claim, unclaim, complete, and add call the CLI. The server uses the repo-local `node_modules/.bin/tasks` when present and otherwise calls `npx -y @tasks-md/cli`. The resolved CLI version needs to support the backend you use. Git-native claims are atomic. GitHub Issues uses best-effort assignment. Exact-ID pickup and enrichment work on Markdown tasks. Backend-backed creation forwards title, priority, details, and tags.

To build from source:

```bash
cd packages/mcp
npm install
npm run build
npm start
```

## API

| Tool | What it does |
|------|--------------|
| `list_tasks` | List tasks with optional `priority`, `tag`, `unclaimed_only`, `unblocked_only` filters. Same predicates as `tasks list` |
| `pick_task` | In file mode, walks P0→P3, skips blocked / claimed / `standing-loop`, scores by unblocking impact. Pass `task_id` to target an exact `**ID**` (returns `missing` / `duplicate` / `already_claimed` / `blocked` / `ready` / `resumed` / `claimed`); pass `agent_name` to claim or resume |
| `claim_task` | Claim a task. File backend: appends `(@agent-name)` to the line; Git-native and GitHub Issues delegate to `tasks claim`. In file mode, an exact ID wins before a summary substring match |
| `unclaim_task` | Release a claim. File backend: removes `(@agent-name)`; generated backend: delegates to `tasks unclaim`. Same ID-then-summary lookup as `claim_task` |
| `complete_task` | Complete a task. File backend: removes the block; generated backend: delegates to `tasks complete`. Same lookup as `claim_task` |
| `add_task` | File a task. File backend: inserts under the priority heading; generated backend: delegates to `tasks create` |
| `find_next_task_across_workspaces` | Pick across optional `workspaces` roots or use the per-user workspace config. |
| `enrich_task` | Append research notes to a blocked task and stamp `**Last-enriched**`. Never modifies `**Blocked**` / `**Blocked by**` |

| Variable | Default | Purpose |
|----------|---------|---------|
| `TASKS_MCP_DIR` | `process.cwd()` | Working directory for TASKS.md discovery |

For file-mode mutation tools (`claim_task`, `unclaim_task`, `complete_task`, `enrich_task`), exact `**ID**` matching wins even when an earlier task summary contains the same query. In file mode, use `pick_task` with `task_id` when you need ID-only behavior that reports `missing`, `duplicate`, `blocked`, or `claimed` instead of falling back to summaries.

## Events

Each tool call appends one content-free JSONL event (tool name, ok, outcome
code, duration, and the user story it serves; never task text) to
`~/.local/state/tasks-md/events.jsonl`. Set `TASKS_EVENTS=0` to turn it off or
`TASKS_EVENTS_FILE=<path>` to move it. Details:
[docs/observability.md](../../docs/observability.md).

## See also

- [Feature guide](../../docs/feature-guide.md) — compare benefits and attention costs.
- [Specification](../../spec.md) — the canonical TASKS.md format
- [Root README](../../README.md) — project overview and quick start
- [`@tasks-md/cli`](../cli/) — CLI backend operations and setup
- [`@tasks-md/lint`](../lint/) — TASKS.md linter
- [`@tasks-md/parser`](../parser/) — shared parser the server calls

## License

[MIT](../../LICENSE)
