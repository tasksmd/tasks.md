# tasks-md (native)

`tasks-md` is a small native binary. It checks that a task issue body fills
the five pre-registration fields: Hypothesis, Measurement, Success, Pivot and
Anchor. It also checks file queues. Neither command needs Node.js at runtime.

## Install

```bash
# From any repo
cargo install --locked --git https://github.com/tasksmd/tasks.md tasks-md
# From this checkout
cargo install --locked --path native/tasks-md
```

Use stable Rust. Put the Cargo bin directory on PATH for `tasks watch` and generated hooks.

## Use

```bash
tasks-md check-issue body.md
gh issue view 12 --json body --jq .body | tasks-md check-issue -
```

`check-issue` reads two body shapes:

- Issue Form sections: a `### Hypothesis` heading, then the value. GitHub
  writes `_No response_` for an empty field. The task form in
  `.github/ISSUE_TEMPLATE/task.yml` makes this shape.
- Bullet lines: `- **Hypothesis**: value` or `- **Hypothesis:** value`.

A field fails when it is absent (`missing: Pivot`) or when its value is empty,
only whitespace, or `_No response_` (`blank: Anchor`). Field names match
without regard to case.

## File queues

```bash
tasks-md lint TASKS.md packages/
tasks-md lint --fix TASKS.md
tasks-md lint --check-touches --check-citations --check-ui-priority TASKS.md
tasks-md lint --require-prereg --prereg-allowlist=legacy.txt TASKS.md
```

Pass files together to check IDs and blockers across queues. A directory includes
direct Markdown files and nested `TASKS.md` files.
`--fix` removes completed tasks, adds missing field dashes and collapses blank lines.
Choose any combination of these optional checks. Each reports errors on the offending line.

- `--require-fields` lists missing **Why**, **What**, **Start here** and
  **Ambition** on each open task’s checkbox line. Labels ignore case. Give
  each field a nonblank value on its first line. No ID is needed. Combine
  with `--require-prereg` to check pre-registration on ID blocks too.
- `--check-touches` checks each **Touches** field for a comma-separated list of
  repo-relative paths or globs, such as `` `src/**`, docs/*.md ``. Use forward slashes.
  Empty items, whitespace inside paths, absolute paths and parent steps fail.
  The check does not expand globs or require the files to exist.
- `--check-citations` checks local Markdown links in task titles and indented
  task lines relative to the queue file. It ignores fragments and queries.
  Backticked citations such as `src/lib.rs:42` resolve from the nearest Git
  root or the queue directory outside Git. Only file existence is checked.
  The linter never fetches URLs or validates line numbers.
- `--check-ui-priority` rejects P3 tasks with the exact `ui` tag in **Tags**
  (case-insensitive). Use P0, P1 or P2 for these tasks.

`--require-prereg` checks ID blocks. List exempt IDs one per line. Blank lines and `#` comments are ignored.
Allowlisted blocks with missing fields count as grandfathered. Quality warnings do not block lint.

### File rules

| Rule | What it catches |
|------|-----------------|
| Header | First line must be `# Tasks` |
| Priority order | `## P0` through `## P3`, in ascending order |
| Valid priorities | Only P0–P3 (P4+ is an error) |
| Checkbox format | Tasks must use `- [ ]` syntax |
| No completed tasks | `- [x]` on top-level tasks should be removed, not checked off |
| Task placement | Tasks must appear after a priority heading |
| ID format | `**ID**:` values must be kebab-case |
| Unique IDs | No duplicate IDs within a file or across files |
| Valid blockers | `**Blocked by**:` IDs must exist somewhere |
| Empty `**Blocked**` | `**Blocked**:` must have a non-empty reason |
| Stale `**Blocked**` | `**Blocked**:` must not say `DELIVERED`; complete and remove the task instead |
| Empty `**Research**` | `**Research**:` must have a non-empty value |
| ISO `**Last-enriched**` | Must be `YYYY-MM-DD` |
| No orphaned metadata | `**ID**:`, `**Tags**:`, etc. must nest under a task |
| Dashed metadata | A field is a list item (`  - **Field**: value`); parsers ignore a bare `**Field**:` line |
| One value per field | A task repeats no top-level field; a repeat usually means a lost `- [ ]` line merged two tasks |
| Policy in comment | `policy:` directives must live inside `<!-- ... -->` |
| Policy not empty | `<!-- policy: -->` with no directive text is an error |
| Unclosed comments | HTML comments must have a closing `-->` |
| One task source | At the repo root: `Agentfile.yaml` `task_backend:`, `.agents/tasks.config.yaml`, and `.tasksmd.json` must agree; under `github-issues` or `jira`, `TASKS.md` must hold no tasks |
| Rule-#9 fields *(opt-in)* | With `--require-prereg`: each ID block must have **Hypothesis**, **Success**/**Acceptance**, **Pivot**, **Measurement**, **Anchor** |
| Rule-#9 quality *(warning)* | With `--require-prereg`: warns when **Measurement** has no command in backticks, **Pivot** repeats **Success**, or **Anchor** names no year, URL, or DOI |

If `.tasksmd.json` fails to parse, check for missing quotes and trailing commas.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Validation passed. |
| 1 | Validation failed or lint could not read a discovered file. Each problem is one line on stderr. |
| 2 | Usage error, missing path, empty discovery or unreadable issue body. |

## Develop

From the repo root, run `npm test -w packages/cli -- test/lint` to compare the
native command with the [npm fixture results](../../packages/cli/test/lint/npm-results.json)
captured at 9370d2e. These pin exit codes, both output streams and fixed files.
The comparison allows only the temporary directory and the command name in the usage line to change.

```bash
cd native/tasks-md
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```
