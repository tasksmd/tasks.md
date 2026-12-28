# @tasks-md/cli

Unified CLI for [TASKS.md](https://github.com/tasksmd/tasks.md) task queue management — pick tasks, sync from issue trackers, watch + auto-fix, and monitor queue health.

## Install

This npm package gets no more updates. Version 0.10.2 stays available:

```bash
npx -y @tasks-md/cli@0.10.2 pick
```

Newer commands on this page, such as `telemetry` and `migrate --to github-issues`, need a build from a clone (`bash scripts/setup.sh`). To set up a repo, use the [skills](../../README.md#installation).

## Use

```bash
tasks init                            # scaffold TASKS.md + AGENTS.md task section
tasks install                         # install /next-task for detected agents
tasks pick                            # pick the highest-priority unblocked task
tasks list --unclaimed --unblocked    # enumerate pickable work
tasks stats                           # queue overview + throughput from git log
tasks diff                            # what changed since HEAD
tasks watch --fix                     # auto-lint TASKS.md on save
tasks sync github --merge             # sync GitHub Issues into TASKS.md
tasks telemetry status                # anonymous usage counts: status, on, off, send --dry-run
```

`tasks pick` is the read-only counterpart of `/next-task` — same priority sort, blocker resolution, and `standing-loop` skip — but it makes no claim, no commit, and no file edit. See [the user stories](../../docs/user-stories/) for runnable walkthroughs of every command.

## API

| Command | Flags | What it does |
|---------|-------|--------------|
| `init` | `--install` | Scaffold TASKS.md with P0–P3 headings and add the Task Management section to AGENTS.md. Ends by pointing to `tasks doctor`; with `--install` it runs the doctor and exits nonzero on a `✗` |
| `install` | `--all`, `--agent <name>`, `--hooks` | Copy every skill folder from [`skills/`](../../skills/) into each detected agent's skills directory (Claude Code, Codex, Cursor, Gemini CLI). Auto-detects unless `--all`. An unknown `--agent` name exits 2 and lists the known agents |
| `pick` | `--tags <a,b>`, `--json` | Pick the highest-priority unblocked, unclaimed task. `--tags` is a soft preference. `--json` emits `{picked: false}` or `{picked, summary, priority, file, line, metadata, candidates, unblocks}` |
| `list` | `--priority <P0..P3>`, `--tag <t>`, `--unclaimed`, `--unblocked`, `--json` | Enumerate every task that matches. Default output is `<priority>\t<id>\t<summary>` per line; `--json` returns `{id, summary, priority, tags, blocked, claimed, file, line}` records. A priority outside P0-P3 exits 2 (case-insensitive) |
| `stats` | `--json` | Queue overview by priority + throughput counted from `git log` |
| `diff` | `[<ref>]`, `--json` | Show TASKS.md changes since the given git ref (default `HEAD`) |
| `watch` | `[<dir>]`, `--fix` | Watch TASKS.md and auto-lint on save. `--fix` reuses `tasks-md lint --fix` to remove `[x]` completed tasks. Logs one content-free event per lint run ([observability](../../docs/observability.md)); `TASKS_EVENTS=0` turns it off |
| `sync <provider>` | provider-specific (below) | Sync issues from `github`, `jira`, or `linear` into TASKS.md |
| `migrate` | `--to`, `--apply`, `--repo`, `--label`, `--guard`, `--json` | Move the queue to another backend (dry-run unless `--apply`). `--to git-native` (default) imports `TASKS.md` into the event log; `--to github-issues` opens one issue per task (template as body, `tasks.md` + `priority/P*` labels), skips titles that are already open, and skips any issue whose `--guard` command exits non-zero |
| `fleet init` | `--backend`, `--agent`, `--all` | Idempotent one-prompt fleet install: writes `.tasksmd.json`, `lefthook.yml`, the projection workflow, installs agent commands, and prints ruleset guidance |
| `fleet stats` | — | Contention metrics for the git-native `tasks-claims` log (events by type, open/claimed/done, stale leases, reclaim count, contention ratio vs the 20% Phase-4 tripwire). Names each corrupt event as `<commit>:<path>` so you can `git show` it |
| `fleet compact` | — | Rewrite the `tasks-claims` log to a fold-equivalent minimum (drops terminal tasks; preserves open-task state). Single-writer maintenance |
| `doctor` | `--quiet` | Verify the fleet install — backend config, agent commands, lefthook, claims ref, projection workflow, stale leases, compaction, enforcement level. Every `⚠`/`✗` line is followed by `fix:` and the command. Exits nonzero on a hard failure |
| `check-push <paths...>` | `--task`, `--claim` | Path-scoped claim gate: allows doc-only pushes, requires a live claim + matching `Task-Claim` token for code (incl. code under `docs/`). The shared primitive behind the client hook, the CI required check, and the `pre-receive` recipe |
| `workspaces list` | `--json` | List configured and auto-detected workspaces. `--json` prints `{configured: [{name, root, repos}], detected: [root]}` so scripts need not read `workspaces.json` |

### Task operations (backend-neutral)

These run against the active backend (`tasks-md` or `git-native`; see [`spec.md` § Task backends](../../spec.md#task-backends)). On `github-issues` they exit with an error that names the `gh issue list` command: agents run `gh issue` directly, as the [`task-ops` skill](../../skills/task-ops/SKILL.md) shows. `--backend <kind>` overrides per-invocation; `--as <actor>` sets the claim identity (default `$TASKS_ACTOR`); `--json` emits a structured result so agent skills never parse prose. An operation a backend cannot perform returns a typed `unsupported` result and a nonzero exit code rather than pretending to succeed.

| Command | Flags | What it does |
|---------|-------|--------------|
| `create <title>` | `--priority`, `--body`, `--tag`, `--as`, `--json` | File a new task |
| `update <id>` | `--title`, `--priority`, `--body`, `--tag`, `--as`, `--json` | Update a task's fields (file backend is human-editable → `unsupported`) |
| `claim <id>` | `--as`, `--json` | Claim a task. Best-effort on the file backend; collision-free (with a `claimId` fencing token) on git-native. Read a lost token back from the `claimId` field of `tasks list --json` |
| `unclaim <id>` | `--as`, `--json` | Release a claimed task back to the queue |
| `complete <id>` | `--as`, `--json` | Complete a task (remove the block / append a `completed` event) |
| `cancel <id>` | `--as`, `--claim`, `--json` | Drop a task without completing the work. On git-native, `--claim <token>` rejects a stale or foreign fencing token, like `complete`, `unclaim`, `update`, and `heartbeat` |
| `render` | `--json` | Print the human-readable `TASKS.md` snapshot from the backend (the file itself for `tasks-md`; the folded log for git-native) |

`tasks sync <provider>` is the canonical sync surface. The legacy `sync-issues`, `sync-jira`, and `sync-linear` commands still work but print a deprecation warning the first time you call them.

```bash
tasks sync github [--repo OWNER/REPO] [--label LABEL] [--output FILE] [--merge]
tasks sync jira [--project KEY] [--jql QUERY] [--output FILE] [--merge] [--max N]
tasks sync linear --team KEY [--project NAME] [--filter JSON] [--output FILE] [--merge] [--max N]
```

GitHub label → priority: `critical|p0` → P0, `high|p1` → P1, `medium|p2` → P2 (default), `low|p3` → P3 (highest-priority label wins). Jira priority name → priority: `Highest|Blocker|Critical` → P0, `High` → P1, `Medium` → P2 (default), `Low|Lowest` → P3. Linear numeric priority → priority: `1` → P0, `2` → P1, `3` → P2, `4|0` → P3. IDs use the `issue-`, `jira-PROJ-`, or `linear-TEAM-` prefix so `--merge` can identify previously synced tasks. See [Story 06](../../docs/user-stories/06-issue-tracker-flows-to-agents.md) for the full walkthrough.

`--json` returns the same shape across `pick`, `list`, `stats`, and `diff`. The library API exports the same functions for programmatic use:

```ts
import { loadAllTasks, pickBestTask, listTasks, getQueueStats, getQueueDiff } from "@tasks-md/cli";

const taskFiles = loadAllTasks(process.cwd());
const best = pickBestTask(taskFiles);
const tasks = listTasks(taskFiles, { unclaimedOnly: true, unblockedOnly: true });
```

Install [tasks-md](../../native/tasks-md/) on PATH for `tasks watch`, `tasks install --hooks` and fleet hooks. New hooks print the Cargo install command if the binary is missing. Existing hooks keep their contents. Replace the old lint command with `tasks-md lint` when updating them.

Run `tasks-md lint --require-fields TASKS.md` directly to require **Why**,
**What**, **Start here** and **Ambition**. Watch keeps the default field rules.

Watch runs `tasks-md lint` on each changed file. If `--fix` cannot write a file, watch reports the error and retries on the next save. If lint exits without a summary, watch suggests checking the installed version and file path. Run `tasks-md lint TASKS.md packages/` for cross-file validation.

## Read migration guard input once

`tasks migrate --to github-issues` runs the guard once per candidate issue.
It sends the title, a blank line and the body to the command on stdin.
A nonzero exit skips that issue. If a search reads to the end of stdin,
a second command cannot read the title. Save the input before either check.

This dry run skips issues that mention "crash rate" or have the exact title
"Already filed". Remove the example conditions or adapt them before applying.

```sh
tasks migrate --to github-issues --guard '
  issue=$(cat) || exit 1
  ! printf "%s\n" "$issue" | grep -q "crash rate" &&
  test "$(printf "%s\n" "$issue" | head -n 1)" != "Already filed"
'
```

## See also

- [Specification](../../spec.md) — the canonical TASKS.md format
- [Root README](../../README.md) — project overview and quick start
- [`tasks-md lint`](../../native/tasks-md/) — TASKS.md linter
- [`@tasks-md/parser`](../parser/) — shared TypeScript parser
- [Agent skills](../../skills/) — `next-task`, `task-ops`, and the other workflows agents run
- [User stories](../../docs/user-stories/) — runnable walkthroughs for every command

## License

[MIT](../../LICENSE)
