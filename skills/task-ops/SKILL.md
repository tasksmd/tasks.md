---
name: task-ops
description: Run one task operation (list, pick, claim, release, complete, add, enrich, or pick across workspaces) on the repo's declared task backend. Use when the user says "add a task", "list the tasks", "claim task X", "release it", "mark it done", "add research to that task", or when another skill such as /next-task needs one of these steps. On the github-issues backend it runs `gh issue` directly.
allowed-tools: Bash, Read, Write, Edit, Grep, Glob, LS
---

# Task operations

One operation at a time, on the backend this repo declares. Each step below names the exact command. Never edit a generated `TASKS.md` by hand.

## 1. Find the backend

Check these places at the git root, in this order:

1. `task_backend:` in `Agentfile.yaml` (and `repo:` for the GitHub repo).
2. `task_backend:` in `.agents/tasks.config.yaml`.
3. `"backend"` in `.tasksmd.json`.

Nothing declared anywhere: the file backend (`tasks-md`).

If two places declare different backends, stop and tell the user which files disagree; do not guess. Otherwise use the first one you found and the matching section below.

## 2. github-issues backend

GitHub issues are the only source. There is no `TASKS.md`; never create one. A task is an open issue with the `tasks.md` label and one `priority/P0`..`priority/P3` label. Add `--repo <owner/repo>` when the declared `repo:` is not the current repo.

| Operation | Command |
|---|---|
| list | `gh issue list --label tasks.md --state open` |
| pick | the list below, then the lowest priority label without an assignee or an open blocker |
| claim | `gh issue edit <n> --add-assignee @me` |
| release | `gh issue edit <n> --remove-assignee @me` |
| complete | merge a PR whose body says `Closes #<n>`; close by hand only for work with no PR |
| add | `gh issue create` with the task template body (below) |
| enrich | `gh issue comment <n>` with a `**Research**` note |

Steps:

```bash
gh issue list --label tasks.md --state open --json number,title,labels,assignees,body --limit 200
gh issue view <n> --json number,title,body,labels,assignees
gh issue edit <n> --add-assignee @me
gh issue edit <n> --remove-assignee @me
gh issue close <n> --reason completed --comment "Done in <commit or link>."
gh issue create --label tasks.md --label priority/P2 --title "<title>" --body-file <body.md>
gh issue comment <n> --body-file <research.md>
```

- **Pick:** sort open issues by priority label (P0 first, then the oldest). Skip any issue with an assignee. Skip an issue whose body has `**Blocked by**:` naming an issue that is still open (`gh issue view <m> --json state`).
- **Claim:** after `--add-assignee @me`, view the issue again. If another assignee is also on it, release yours and pick again.
- **Add:** the body must fill the five pre-registration fields with real values; ask the user for any you cannot ground. `gh issue create` cannot submit an Issue Form, so when the repo has one (`.github/ISSUE_TEMPLATE/`) write the form's fields as `### Hypothesis` … `### Anchor` sections (the shape GitHub writes for a form). Otherwise use these lines:

```markdown
- **Hypothesis**: <the observable improvement>
- **Measurement**: <a runnable command>
- **Success**: <a numeric threshold>
- **Pivot**: <the threshold that makes you stop or change course>
- **Anchor**: <a citation: issue, doc, or data>
```

  When `tasks-md` is installed, run `tasks-md check-issue <body.md>` before `gh issue create`. Do not file a body it rejects.
- **Enrich:** comment with `**Research**: <findings>` and, when you learn them, `**Files**:` and `**Acceptance**:` lines. Edit the body (`gh issue edit <n> --body-file <body.md>`) only to fix a wrong field.

## 3. git-native and file backends

The `tasks` CLI resolves both backends. On git-native it is the only safe way to write; on the file backend it edits `TASKS.md` for you. Run `npx -y @tasks-md/cli@0.10.2 <command>` when `tasks` is not on `PATH`. 0.10.2 is the last version on npm.

| Operation | Command |
|---|---|
| list | `tasks list --json` |
| pick | `tasks pick --json` |
| claim | `tasks claim <id>` (git-native returns a `claimId`; a lost race exits nonzero, so pick again) |
| release | `tasks unclaim <id>` |
| complete | `tasks complete <id>` |
| add | `tasks create "<title>" --priority P2` |
| enrich | `tasks update <id> --body "<details with the new **Research**, **Files** or **Acceptance** lines>"`; on the file backend you may edit the task block directly |

## 4. Pick across workspaces

When `~/.config/tasks-md/workspaces.json` lists workspaces, `tasks next --json` picks across all of them (`--workspace <name>` scopes it). The result names `<workspace>::<repo>:<task-id>`. Change into that repo, then run the operation for that repo's own backend.

## 5. Report

Say which backend you used, the exact command you ran, and its result (issue number or task id). If a command fails, quote its error and stop; do not retry with another backend.
