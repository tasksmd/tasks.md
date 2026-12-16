# tasks-md (native)

`tasks-md` is a small native binary. It checks that a task issue body fills
the five pre-registration fields: Hypothesis, Measurement, Success, Pivot and
Anchor. It has no dependencies and needs no Node.js.

## Install

```bash
cargo install --path native/tasks-md
```

A Homebrew formula in the owner's tap is planned.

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

## Exit codes

| Code | Meaning |
|---|---|
| 0 | All five fields are filled. |
| 1 | One or more fields are missing or blank. Each problem is one line on stderr. |
| 2 | Usage error, or the file cannot be read. |

## Develop

```bash
cd native/tasks-md
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```
