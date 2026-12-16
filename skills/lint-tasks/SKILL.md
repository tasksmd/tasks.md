---
name: lint-tasks
description: Validate the task queue against the tasks.md spec. Use when the user says "lint tasks", "check tasks", "validate tasks", or before committing changes to TASKS.md. On the github-issues backend it checks every open task issue body with `tasks-md check-issue`; otherwise it discovers all TASKS.md files in the repo (including monorepo packages) and runs the linter on each.
---

# Lint Tasks

Validate all `TASKS.md` files in the current repo against the [tasks.md spec](https://github.com/tasksmd/tasks.md/blob/main/spec.md).

## Context snapshot

```bash
git_root=$(git rev-parse --show-toplevel 2>/dev/null || echo ".")
```

## GitHub issues backend

If `Agentfile.yaml`, `.agents/tasks.config.yaml` or `.tasksmd.json` declares `github-issues`, there is no `TASKS.md` to lint. Check each open task issue body for the five pre-registration fields instead (`tasks-md` is the native checker in [`native/tasks-md`](https://github.com/tasksmd/tasks.md/tree/main/native/tasks-md)):

```bash
gh issue list --label tasks.md --state open --json number --jq '.[].number' > "$TMPDIR/task-issues.txt"
while read -r n; do
  gh issue view "$n" --json body --jq .body | tasks-md check-issue - >/dev/null 2>"$TMPDIR/check-$n.txt" \
    || echo "#$n: $(tr '\n' ' ' < "$TMPDIR/check-$n.txt")"
done < "$TMPDIR/task-issues.txt"
```

Report each issue it names (`#12: missing: Pivot`), or "all task issues pass". Fix a body with `gh issue edit <n> --body-file <body.md>` only when the user asks. Stop here; the rest of this skill is for `TASKS.md` files.

## Lint file queues

Use [tasks-md](https://github.com/tasksmd/tasks.md/tree/main/native/tasks-md). Pass all queues together so IDs and blockers resolve across packages. Run in Bash.

```bash
queues=()
while IFS= read -r -d '' file; do queues+=("$file"); done < <(
  find "$git_root" \( -name node_modules -o -name .git \) -prune -o -type f -name TASKS.md -print0
)
if (( ${#queues[@]} )); then tasks-md lint "${queues[@]}"; else echo "No TASKS.md files"; fi
```

## Fix mode

When asked, run `tasks-md lint --fix "${queues[@]}"` to remove completed tasks, add missing metadata dashes and collapse extra blank lines.

## What the linter checks

- `# Tasks` heading exists as the first line
- Priority sections are `## P0`, `## P1`, `## P2`, `## P3` in ascending order
- Tasks use checkbox format: `- [ ] Task description`
- Task IDs are kebab-case and unique across all files
- `**Blocked by**` references point to existing task IDs (no dangling references)
- Metadata uses bold labels indented under the task, including `**ID**:`, `**Tags**:`, `**Details**:`, `**Files**:`, `**Acceptance**:`, `**Plan**:`, `**Blocked by**:`, `**Blocked**:`, `**Parent**:`, `**Research**:`, `**Last-enriched**:`
- No `[x]` completed tasks (completed tasks should be removed entirely)

## After linting

If errors are found:
1. Show the errors to the user
2. Offer to fix them (auto-fix for formatting, manual guidance for structural issues)
3. Re-run the linter to confirm all issues are resolved

If all files pass:
1. Report success with file count

## Plan-file convention (operator review, not enforced)

<!-- Plan-file convention: documentation only, not enforced in v1.
     Promoted to a hard CI gate via the follow-up task lint-tasks-md-plan-required-gate. -->

When you review a TASKS.md file, prefer claimed (`(@agent-id)`) tasks that have
a matching `docs/plans/<task-id>.md` file alongside the implementation. The
file's absence is a smell, not an error — trivial tasks (single file, <30
minutes, obvious fix) legitimately skip the plan step per the `/next-task`
"Plan and validate" rules. `tasks-md lint` does NOT fail when a plan file is
missing; the operator catches this in PR review. A hard CI gate is deferred to
a follow-up task; see `lint-tasks-md-plan-required-gate`.
