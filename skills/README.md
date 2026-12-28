# Agent skills

Each skill is one plain folder: `skills/<name>/SKILL.md` with `name` and `description` front matter, plus optional `references/`. Every agent loads the same folder. There are no per-agent copies and no generator: edit the folder, and that is the release.

| Skill | What it does |
|---|---|
| [`next-task`](next-task/SKILL.md) | Uses the declared queue for picking, exact ID lookup, claims and completion. On `github-issues` it lists open issues without reading `TASKS.md`. It honors active `/ship-it` mode and the standard `standing-audit-gap-loop` task. |
| [`task-ops`](task-ops/SKILL.md) | One task operation (list, pick, claim, release, complete, add, enrich, pick across workspaces) on the declared backend. On the github-issues backend it runs `gh issue` directly. |
| [`review-tasks`](review-tasks/SKILL.md) | Review every open task for truth, usefulness and priority against the code and history, then clean the queue. Pass `--dry-run` for a report only. |
| [`lint-tasks`](lint-tasks/SKILL.md) | Run the native `tasks-md lint` on every TASKS.md file together, monorepo packages included. On GitHub issues it checks each open task body with `tasks-md check-issue`. |
| [`migrate`](migrate/SKILL.md) | Move a repo's queue from the file backend to the collision-free git-native backend without losing a task. |
| [`setup`](setup/SKILL.md) | Set up tasks.md in a repo: TASKS.md, the AGENTS.md section, and the skills for your agent. |

## Install

Run `npx -y skills add tasksmd/tasks.md --skill '*' -y` in your repo. From a clone, `tasks install` copies every skill folder into each detected agent's skills directory. `--agent <name>` installs for one agent even when its directory does not exist yet; `--all` installs for every agent.

| Agent | Skills directory |
|---|---|
| Claude Code | `.claude/skills/<name>/` |
| OpenAI Codex (and other agents that read `.agents/`) | `.agents/skills/<name>/` |
| Cursor | `.cursor/skills/<name>/` |
| Gemini CLI | `.gemini/skills/<name>/` |

Without Node, clone this repo and copy the folders by hand: `cp -r skills/* .claude/skills/`.

## Task operations

The task mutations — `create`, `update`, `review`, `claim`, `release`, `complete`, `cancel`, `render` — are backend-neutral operations, not separate skills. The `task-ops` skill maps each one to the `tasks` CLI (file and git-native backends) or to `gh issue` (github-issues backend). See [`spec.md` § "Agent-mediated task operations"](../spec.md#agent-mediated-task-operations).
