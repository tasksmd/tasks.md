# Editing rules — full text

[`AGENTS.md`](../AGENTS.md) keeps a short summary of these rules and links here.
This file keeps the full text: code style, canonical sources, command and spec
propagation, the Agentfile, and the git-native task queue policy.

## Code Style

- TypeScript packages are strict ESM modules targeting Node.js 18+.
- Keep Markdown examples valid TASKS.md files: first line `# Tasks`, sections
  `## P0` through `## P3`, checkbox tasks, and indented bold metadata labels.
- Use fenced code blocks with a language tag, especially `markdown` for TASKS.md
  examples.
- Prefer small, obvious APIs. If two tools or flags overlap, merge behavior
  instead of adding another public command.
- Keep docs and tooling behavior in sync. README drift is a bug.
- Public publishing actions such as `npm publish`, creating releases, opening or
  merging pull requests, and pushing remote branches require explicit
  current-session operator approval. One standing exception (owner,
  2026-10-16): an npm release through `gh release create` when every check in
  [release-and-ci.md § Autonomous release](release-and-ci.md#autonomous-release)
  holds.

## Canonical Source Boundaries

The root docs and command files are the source of truth. Installed copies under
agent config directories are generated mirrors; do not edit those mirrors.

### Removed agent variants

Windsurf and Devin support was removed on 2026-10-08. Do not re-add their
command variants, install targets, docs, tests, or tasks. Augment (Auggie)
stays frozen: do not touch it.

### Skill Propagation

Each skill is one plain folder, `skills/<name>/SKILL.md`, that every agent
loads as is. There are no per-agent variants and no generator: edit the folder
and the change is done. `tasks install` copies the folders into each agent's
skills directory; the map is in
[ARCHITECTURE.md § Cross-agent skills](ARCHITECTURE.md#cross-agent-skills).

A commit subject that a skill prescribes (`git commit -m "..."`, or a
backtick span such as `` `chore: block <id>` `` on a line about committing) must
use a standard Conventional Commits type. `npm run lint` runs
`scripts/check-command-commit-types.mjs`, which fails on any other type.

To keep a skill body under 500 lines, move rarely-needed detail to
`skills/<name>/references/<topic>.md` and link it from `SKILL.md`.

Other files that may need to change in the same commit when behavior
shifts:

- `README.md` "What it does" step list and `skills/README.md` when
  user-facing behavior changes.
- `examples/complex-tasks.md` when the change illustrates a new format
  feature.

After changing a repeated term or command step, run a targeted search such as:

```bash
grep -r "<changed-term>" skills/ examples/ README.md spec.md
```

### Spec Propagation

- A metadata field change in `spec.md` must update README examples, affected
  examples, parser/linter behavior, CLI docs, and every skill that reads
  or writes that field.
- A new workflow step must update README's "What it does" list and
  `skills/next-task/SKILL.md`.
- Examples must remain valid and should demonstrate new format features when
  they would help agents learn the pattern.

## Agentfile

`Agentfile.yaml` declares the task backend and repo-local agent integrations:

```yaml
task_backend: github-issues
repo: tasksmd/tasks.md

mcp:
  - context7
  - github
```

If you edit `Agentfile.yaml`, run `agentbrew sync` from the repo root so the MCP
configuration is deployed to all managed agents. Do not add generated agent
config files to this repo; keep shared agent tools in `skills/` or the
appropriate source repo.

## Task Queue Policy

This repo keeps its tasks in **GitHub issues**: `Agentfile.yaml` declares
`task_backend: github-issues`, so issues are the one source of tasks. There is
no `TASKS.md`; `npm run lint` fails if one with tasks appears. (It ran on the
git-native backend until 2026-11-29; the `tasks-claims` ref is kept as history.)

- Find work with `gh issue list --label tasks.md --state open`. **Repo policy**
  (the queue is tech-lead-curated): pick in priority order (`priority/P0` first),
  focus on hardening user stories and simplifying CLI features, and do **not**
  roam beyond the `tasks.md` repo.
- **Claim before working:** `gh issue edit <n> --add-assignee @me`. An issue
  that already has an assignee is taken; pick another.
- For non-trivial tasks, write a plan to `docs/plans/<task-id>.md` by copying
  `docs/templates/plan-template.md`, then validate it with a reviewer subagent
  (`reviewer` profile, fallback chain `qa-engineer` → `researcher`). Read
  `writing-plans` when it is installed. Plans lead with overall goal/vision and
  alternatives, distinguish facts from proposals, and use numbered tasks with
  why, dependencies/parallelism, evidence, and verification. Cross-system
  plans also define the source, transport, versioned bootstrap contract, and
  state provenance. Commit the plan + the appended `## Reviewer verdict` block
  (`**Verdict**: approved`) before any implementation commit lands. Trivial
  tasks — single file under 30 minutes with an obvious fix — skip the plan
  step. See `skills/next-task/SKILL.md` § "Plan and validate" for the full rules.
- **Pre-register every task.** Each issue body is the task template and needs
  five lines: `- **Hypothesis**:`, `- **Measurement**:`, `- **Success**:`,
  `- **Pivot**:`, `- **Anchor**:`. File with
  `gh issue create --label tasks.md --label priority/P2 --title "…" --body "…"`.
- **Complete by merging** a PR whose body says `Closes #<n>`. Close an issue
  you drop with a comment that says why.
- If a task requires public writes, external purchases, publishing, or another
  blocked action, label it `blocked` and say why in a comment instead of
  attempting it.
- Commit only scoped files or hunks. Never use `git add -A`, `git add .`,
  `git reset --hard`, `git checkout --`, or `git clean -fd` in a multi-agent
  worktree.
The backend-aware snippet that other repos copy, and the known downstream
drift, live in [docs/task-policy-snippet.md](docs/task-policy-snippet.md).
