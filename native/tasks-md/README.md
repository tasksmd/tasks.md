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
tasks-md lint --require-prereg --prereg-allowlist=legacy.txt TASKS.md
```

Pass files together to check IDs and blockers across queues. A directory includes
direct Markdown files and nested `TASKS.md` files. See the [rule list](../../packages/lint/).
`--fix` removes completed tasks, adds missing field dashes and collapses blank lines.
`--require-prereg` checks ID blocks. List exempt IDs one per line.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Validation passed. |
| 1 | Validation failed or lint could not read a discovered file. Each problem is one line on stderr. |
| 2 | Usage error, missing path, empty discovery or unreadable issue body. |

## Develop

```bash
cd native/tasks-md
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```
