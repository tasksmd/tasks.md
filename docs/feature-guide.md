# tasks.md features by usefulness and attention

Start with a short priority queue, clear acceptance criteria, and a linter. Add agent commands when you want to hand off execution. Choose a tracker, workspace, or fleet setup when the way you work calls for it.

This guide covers the features in the current source tree. See the [installation guide](../INSTALL.md) for setup. Check the [GitHub releases](https://github.com/tasksmd/tasks.md/releases) and [npm package](https://www.npmjs.com/package/@tasks-md/cli) separately because tags and registry versions can differ.

## How the ranking works

The default reader maintains one repo with one or a few coding agents. Each row gives three scores from 1 to 5.

| Score | Usefulness (U) | Setup attention (S) | Recurring attention (R) |
|---|---|---|---|
| 1 | Rare or specialist need | Read or use it as-is | Runs in the background or takes a glance |
| 2 | Occasional convenience | One command or small edit | A quick check or a few fields |
| 3 | Helps a regular workflow | Configure and verify a tool | Review, triage, or maintain it regularly |
| 4 | Removes a recurring handoff or avoids rework | Coordinate a migration, access, or CI change | Review substantive decisions or handle exceptions |
| 5 | Core to deciding, doing, or verifying work | Set up and test multi-writer infrastructure | Own ongoing operational failures and policy |

Rank uses **2 × U − S − R**, high to low. Ties favor higher usefulness, then lower recurring attention. Rows that still tie share the same rating. The scores use source and behavior evidence for a qualitative assessment of workflow costs and likely benefits. They are estimates of human attention, independent of elapsed runtime, agent token use, or measured adoption.

## Ranked catalog

| Rank | Feature | U / S / R | Score | User benefit and attention cost | Evidence |
|---:|---|:---:|---:|---|---|
| 1 | Lint and CI validation | 5 / 2 / 1 | 7 | Catch invalid task shape, broken metadata, duplicate IDs and backend conflicts before they confuse a reader. Run locally, in a hook, or in CI. Use `tasks watch --fix` to lint on save and remove checked-off tasks. Respond when a check fails. | [Linter rules and API](../packages/lint/README.md), [CI example](../README.md#github-action) |
| 2 | Markdown backlog and P0–P3 | 5 / 1 / 2 | 7 | Capture work where people and agents already read it. Priority makes urgency explicit. Git gives offline access, review, history, and portability. Keep priorities current and remove finished blocks in file mode. | [Format](../spec.md#format), [completion](../spec.md#completion), [examples](../examples/) |
| 3 | Task briefs and verifiable outcomes | 5 / 1 / 3 | 6 | Details, file pointers, acceptance checks, and verification commands reduce clarification and help reviewers confirm the outcome. Estimates and risks help scope the work. Use write sets, provenance, milestones, or custom fields when a workflow consumes them. | [Metadata](../spec.md#metadata), [rich task story](user-stories/08-rich-task-metadata.md) |
| 4 | Queue and targeted agent runs | 5 / 2 / 3 | 5 | `/next-task` can resume existing work or pick and execute eligible work. An exact task ID narrows the run to one task. Review changes, decisions, and delivery under repo permissions. | [Command source](../commands/next-task.md), [queue stories](user-stories/) |
| 5 | One-prompt setup and install checks | 4 / 2 / 1 | 5 | Scaffold a queue and project instructions, install agent variants, and check the result. Rerun to repair missed setup. Review the initial project changes and doctor output. | [Install](../INSTALL.md), [setup command](../commands/setup.md), [setup story](user-stories/10-one-prompt-setup.md) |
| 6 | Read, filter, pick, and report from the CLI | 4 / 2 / 2 | 4 | Use `list`, `pick`/`next`, `stats`, and `diff` to find work, inspect blockers and queue changes, or script reports. JSON output serves scripts. Review any signal that needs action. | [CLI reference](../packages/cli/README.md), [queue health story](user-stories/07-monitor-queue-health.md) |
| 7 | Stable IDs, dependencies, and explicit blockers | 4 / 1 / 3 | 4 | IDs enable exact pickup and references. `Blocked by` preserves work order. `Blocked` records a reason so an agent can skip work that needs a human or an external change. Update blockers when conditions change. | [IDs](../spec.md#task-ids), [blockers](../spec.md#blockers), [order story](user-stories/04-agents-work-in-right-order.md) |
| 8 | File claims and task lifecycle | 4 / 1 / 3 | 4 | A visible claim helps collaborators skip occupied work or resume their own. Edit task fields in Markdown. The CLI can create, claim, release, complete, cancel, and render in file mode. Coordinate stale claims and merges on a shared file. | [Claiming](../spec.md#claiming), [task operations](../packages/cli/README.md#task-operations-backend-neutral) |
| 9 | Shared GitHub Issues queue | 4 / 3 / 2 | 3 | Keep one team-visible queue. Issue bodies use the task template, labels set priority, and assignees show ownership. GitHub handles issue history and closure. Configure access and labels, and handle assignment collisions where necessary. | [GitHub backend](../spec.md#the-github-issues-backend), [adapter](../packages/cli/src/backend/github-issues.ts) |
| 10 | Task policies, tags, and routing | 3 / 1 / 2 | 3 | File and section policies keep local instructions near the work. Tags help agents filter or route tasks by specialty. Keep the vocabulary small and review rules when they change. | [Policies](../spec.md#policies), [tag routing](../spec.md#tag-based-routing) |
| 11 | Per-person files and subtasks | 3 / 1 / 2 | 3 | Separate files let collaborators own independent queues. Nested checkboxes and parent links break down a larger outcome while keeping context. Reconcile ownership when work spans queues. | [Multiple files](../spec.md#multiple-files), [subtasks](../spec.md#sub-tasks), [separate queues story](user-stories/05-separate-queues-per-member.md) |
| 12 | Plans, review, and pre-registration | 4 / 2 / 4 | 2 | Plans and acceptance evidence expose wrong assumptions before implementation. Optional strict lint for Hypothesis, Measurement, Success, Pivot, and Anchor makes decisions auditable. Budget time for authoring and review. | [Plan template](templates/plan-template.md), [pre-registration checks](../packages/lint/README.md#opt-in-rule-9-pre-registration) |
| 13 | Task tools over MCP | 3 / 3 / 1 | 2 | An MCP client can filter the queue, pick, claim, release, complete, add and enrich tasks, or find eligible work across workspaces. Configure the server and its repo scope once. Exact-ID pickup and enrichment apply to file mode. | [MCP setup and tools](../packages/mcp/README.md) |
| 14 | Blocked-task research and queue review | 3 / 2 / 2 | 2 | `/review-tasks` checks whether tasks are still true and actionable. Blocked-task enrichment preserves research and its freshness so the next session can start further ahead. Review proposed edits and unblock work with new evidence. | [Review command](../commands/review-tasks.md), [enrichment](../spec.md#enriching-blocked-tasks) |
| 15 | Workspaces and cross-repo dependencies | 3 / 3 / 2 | 1 | Pick across discovered or configured repo groups. Qualified IDs and `Blocked by` references make ordering visible across repos or workspaces. Maintain roots and check which repos the picker sees. It can skip unreachable backends. Cross-repo blocker checks apply to Markdown entries. | [Workspaces](../spec.md#workspaces), [examples](../examples/README.md) |
| 16 | Local events, doctor, checkup, and telemetry controls | 2 / 2 / 1 | 1 | Diagnose installs and queue operations with content-free events. Maintainers can review checks and adoption indicators. Remote counting depends on the telemetry configuration. Check only when a signal needs attention. | [Observability](observability.md), [metrics](metrics.md), [maintainer cadence](../RECURRING.md) |
| 17 | TypeScript parser and task template API | 2 / 2 / 1 | 1 | Build on a typed parse result, backend declaration reader, selection helpers, and task template parsing and rendering. This saves custom parsing for integration authors. | [Parser API](../packages/parser/README.md), [public exports](../packages/parser/src/index.ts) |
| 18 | Tracker import and merge | 3 / 3 / 3 | 0 | Import GitHub, Jira, or Linear work into a file-backed queue for file-native agents. Priority and tag mapping standardize the intake. Set credentials, review sync output, and close work upstream so a later import does not recreate the task. | [Sync commands](../packages/cli/README.md), [tracker import story](user-stories/06-issue-tracker-flows-to-agents.md) |
| 19 | Backend migration and command generation | 2 / 3 / 1 | 0 | Migrate an existing file queue to GitHub Issues or Git-native while keeping task context. Generate per-agent command files from shared sources so maintainers update one copy. Review the migration plan and result before normal work resumes. | [Migration](../spec.md#moving-a-queue-to-github-issues), [migration command](../commands/migrate.md), [command generation](../ARCHITECTURE.md#cross-agent-command-generation) |
| 20 | Standing audits and empty-queue discovery | 2 / 2 / 2 | 0 | A named audit run can add follow-up work and stop. Queue mode also has an empty-queue discovery and audit flow. Curate the scope and review what gets added. These are agent workflows you invoke. | [Standing audit loops](../spec.md#standing-audit-loops), [queue workflow](../commands/next-task.md) |
| 21 | Git-native fleet coordination | 3 / 5 / 4 | −3 | Atomic claims avoid duplicate ownership under contention. Leases, heartbeat and fencing help recover from stale workers. A claim check can enforce ownership, and the generated snapshot aids reading. Set up the remote ref and CI and maintain event log health. | [Fleet spec](../spec.md#fleet-coordination), [conformance](../packages/conformance/README.md), [CI setup](release-and-ci.md) |
| 22 | Backend conformance for adapter authors | 1 / 4 / 2 | −4 | Test format, operation, and collision-free properties against the capability classes an adapter supports. This gives implementers a repeatable check. Build the harness and run it from the source workspace. The conformance package is private to this repo. | [Conformance classes and runner](../packages/conformance/README.md) |

## Where your ranking changes

| Your situation | Move up | What it buys you |
|---|---|---|
| You work alone or offline | Markdown queue, lint, acceptance criteria | Capture and verify work with a file and a local check. |
| Your team already works in GitHub Issues | GitHub Issues backend | Keep the existing tracker as the source and avoid reconciling a second active queue. |
| Jira or Linear owns the upstream backlog | Tracker import | Give file-based agents a local view. Check which system owns completion before scheduling imports. |
| You choose work across many repos | Workspaces and cross-repo blockers | See eligible work across roots and preserve dependency order. |
| Concurrent workers repeatedly contend for tasks | Git-native leases and claims | Spend setup and maintenance attention to prevent overlapping ownership. |
| You maintain tooling used by multiple agent clients | Parser, MCP, command generation, conformance | Reuse a shared template and test the capability you expose. |

## Choose one queue source per repo

| Path | Where work lives | What to account for |
|---|---|---|
| File backend (`tasks-md`) | Editable `TASKS.md` | Claims are best-effort and depend on when other writers see the edit. |
| GitHub Issues backend | Labeled GitHub issues | Requires authenticated `gh` and repo access. Issue assignment is best-effort. Use tracker-aware tooling for this queue. The current shared `/next-task` command still has file-oriented pickup steps ([tracked issue](https://github.com/tasksmd/tasks.md/issues/72)). |
| Git-native backend | The `tasks-claims` ref | Read the ref for current state. `TASKS.md` is a generated view where projection is enabled. Only one competing claim wins. The winner depends on which push succeeds first. |
| Jira declaration | The Jira project named by your config | The template and declaration exist. The CLI offers Jira import, and live operations need a separate integration. |
| Tracker import | A file-backed queue fed by GitHub, Jira, or Linear | Import runs separately from the live backend. Sync maps open tickets into Markdown and can merge with local tasks. |

[Backend declarations and constraints](../spec.md#task-backends) · [Architecture and data flow](../ARCHITECTURE.md#backends)

## Find the matching reference

| Surface | Where to look |
|---|---|
| Task text, checkboxes, IDs, metadata, policies, blockers, claims, completion and standing loops | [Specification](../spec.md) |
| Setup, queue pickup, exact-ID runs, lint, review, and Git-native migration | [Agent commands](../commands/README.md) |
| `init`, `install`, `generate-commands`, `watch`, `pick`/`next`, `list`, `stats`, `diff`, and `doctor` | [CLI command reference](../packages/cli/README.md#api) |
| `create`, `update`, `claim`, `unclaim`, `complete`, `cancel`, `heartbeat`, and `render` | [CLI task operations](../packages/cli/README.md#task-operations-backend-neutral) |
| `sync github`, `sync jira`, and `sync linear`, including deprecated aliases | [Tracker import](user-stories/06-issue-tracker-flows-to-agents.md) |
| `migrate`, `fleet init`, `fleet stats`, `fleet compact`, and `check-push` | [CLI command reference](../packages/cli/README.md#api) and [fleet coordination](../spec.md#fleet-coordination) |
| `workspaces list`, `workspaces add`, and `workspaces detect` | [Workspace model](../spec.md#workspaces) and [CLI command reference](../packages/cli/README.md#api) |
| `telemetry status`, `telemetry on`, `telemetry off`, and `telemetry send` | [Field telemetry](observability.md#field-telemetry) |
| `list_tasks`, `pick_task`, `claim_task`, `unclaim_task`, `complete_task`, `add_task`, `enrich_task`, and `find_next_task_across_workspaces` | [MCP tool reference](../packages/mcp/README.md#api) |
| Parser, linter, and backend contracts for integrators | [Parser](../packages/parser/README.md), [linter](../packages/lint/README.md), and [conformance](../packages/conformance/README.md) |

## What supports the ranking

- The [spec](../spec.md), [commands](../commands/README.md), and package references link to the shipped surfaces. The [example files](../examples/README.md) show the format in context.
- The [user stories](user-stories/) link to behavior and failure-path tests. These cover examples such as task selection, setup, queue analysis, and tracker import. The [conformance suite](../packages/conformance/README.md) exercises backend properties.
- [Project metrics](metrics.md) track adoption, package downloads and workflow signals. Those measurements support usage and maintenance decisions. Measured per-feature attention, time savings, and user preference data would be needed to validate or change these scores.
