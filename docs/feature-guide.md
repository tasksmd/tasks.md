# Which tasks.md features are worth your time?

For one repo with a few agents, start with a short [Markdown queue](../examples/),
one acceptance check per task and [local lint](../native/tasks-md/README.md).
If you already use GitHub Issues, keep the queue there. Use the
[task-ops skill](../skills/task-ops/SKILL.md) with authenticated `gh`.
There is no need to maintain a second queue.

## What changes the order?

| If you see this | Move this up | What to check |
|---|---|---|
| Two agents start the same task | [Git-native claims](../spec.md#fleet-coordination) | File claims depend on other writers seeing the edit. Git-native claims use a shared Git ref so only one competing claim wins. Budget time for lease recovery. |
| Tasks disappear from a cross-repo pick | [Workspace selection](../packages/cli/src/commands/workspaces.ts) | Check the roots and backends first. The CLI skips repos when it cannot list their tasks. Use `gh` for GitHub Issues. |
| A closed task keeps coming back | [Tracker import](user-stories/06-issue-tracker-flows-to-agents.md) | Check whether the upstream ticket is still open. Removing a local task does not close the ticket. |
| Reviewers keep asking how to verify work | [Acceptance criteria](../spec.md#metadata) | Give one command and its expected result. Add a plan when reviewers need to agree on the approach first. |

## How to read the scores

These are estimates for a small team. Each score is **2 × usefulness − setup − upkeep**.
A higher score means more benefit for the attention required. Equal scores share
a rank. For example, lint and a file queue both score 7. Lint takes more setup,
while a queue needs more frequent edits.

| Rating | Usefulness | Setup | Upkeep |
|---|---|---|---|
| 1 | Specialist task | Read or start writing | Check only on failure |
| 2 | Occasional need | One command or small edit | Quick check or edit |
| 3 | Regular workflow | Configure and verify a tool | Regular triage |
| 4 | Avoids repeated handoffs | Coordinate access or migration | Review decisions or exceptions |
| 5 | Essential for picking or verifying work | Test a shared service across writers | Own ongoing operations |

## Ranked features

The [install guide](../INSTALL.md) covers skills and the native linter.
The `tasks` commands below refer to the [CLI built from source](../packages/cli/README.md#install).

| Rank | Feature | Usefulness | Setup | Upkeep | Score | What you get and what you maintain |
|---:|---|---:|---:|---:|---:|---|
| 1 | [File queue](../spec.md#format) | 5 | 1 | 2 | 7 | Work offline. Keep P0–P3 current and remove finished tasks. |
| 1 | [Native lint](../native/tasks-md/README.md) | 5 | 2 | 1 | 7 | Run `tasks-md lint TASKS.md` to catch duplicate IDs and malformed tasks. Fix flagged entries. |
| 3 | [Task briefs](../spec.md#metadata) | 5 | 1 | 3 | 6 | Reduce clarification by writing acceptance checks and keeping file pointers current. |
| 4 | [Agent pickup](../skills/next-task/SKILL.md) | 5 | 2 | 3 | 5 | Let `/next-task` pick work or give it an exact task ID. Review the result. |
| 4 | [File queue setup](../skills/setup/SKILL.md) | 4 | 2 | 1 | 5 | Scaffold the queue and agent instructions. Check the initial edits and lint result. |
| 6 | [Queue reports](../packages/cli/README.md#api) | 4 | 2 | 2 | 4 | Use `tasks stats` for a file queue overview and `tasks diff` to review changes. |
| 6 | [Dependencies](../spec.md#blockers) | 4 | 1 | 3 | 4 | Use IDs and `Blocked by` to order work. Update references when dependencies change. |
| 8 | [GitHub Issues](../skills/task-ops/SKILL.md) | 4 | 3 | 2 | 3 | Keep work in the tracker. Configure labels and access, then check assignments. |
| 9 | [Queue review](../skills/review-tasks/SKILL.md) | 3 | 2 | 2 | 2 | Preview stale tasks with `/review-tasks --dry-run`. Decide which to keep. |
| 10 | [Workspaces](../spec.md#workspaces) | 3 | 3 | 2 | 1 | Pick across repos with `tasks pick --workspace <path>`. Keep roots current. |
| 11 | [Tracker import](../packages/cli/README.md#api) | 3 | 3 | 3 | 0 | Import GitHub, Jira or Linear tickets into a file queue. Check credentials and reconcile changes upstream. |
| 12 | [Git-native claims](../spec.md#fleet-coordination) | 3 | 5 | 4 | −3 | Prevent duplicate claims. Set up the shared ref and monitor stale leases. |
