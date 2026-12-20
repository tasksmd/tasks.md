---
name: setup
description: Set up tasks.md in this repo. Use when the user says "set up tasks.md", "use tasks.md in this repo", "install the task queue", or pastes the one-prompt setup block from the README.
allowed-tools: Bash, Read, Write, Edit, Grep, Glob, LS
---

## Set up tasks.md in this repo

Set up the [TASKS.md](https://github.com/tasksmd/tasks.md) task queue and the `/next-task` workflow for THIS repo and for the agent you are. Do it end to end, idempotently, then verify and report. Never overwrite existing user content.

### Steps

1. **Confirm the repo root.** Run `git rev-parse --show-toplevel`. All paths below are relative to it. If this is not a git repo, tell the user and stop.

2. **Create `TASKS.md` if missing.** If there is no `TASKS.md` at the root, create one with a `# Tasks` header and `## P0`–`## P3` sections. Never overwrite an existing `TASKS.md` — leave it as is.

3. **Merge the Task Management section into `AGENTS.md`.** Ensure `AGENTS.md` has exactly one `## Task Management` section telling agents to read `TASKS.md`, pick the highest-priority unblocked task, claim it with their id, and remove the block on completion. If the section already exists, leave it. With Node present, `npx -y @tasks-md/cli init` does steps 2–3 idempotently.

4. **Install the skills for yourself.** Every skill is one plain folder (`skills/<name>/SKILL.md`) that each agent loads as is:
   - **Node present:** `npx -y @tasks-md/cli install --agent <your-agent>` (`claude`, `codex`, `cursor` or `gemini`) — `--agent` force-installs even if your config dir does not exist yet.
   - **No Node:** copy each folder from [`skills/`](https://github.com/tasksmd/tasks.md/tree/main/skills) into your agent's skills directory (see [`skills/README.md`](https://github.com/tasksmd/tasks.md/blob/main/skills/README.md) for the path).

5. **(Optional) GitHub repo extras — offer, do not force.**
   - Add the reusable lint workflow `.github/workflows/tasks-lint.yml`.
   - For a **fleet or any multi-contributor repo** (more than one writer on the queue): switch to the collision-free **git-native** backend with the `/migrate` command — or run `npx -y @tasks-md/cli migrate --apply` (imports the current `TASKS.md` into the `tasks-claims` log) **then** `npx -y @tasks-md/cli fleet init`, then `lefthook install`. Run `migrate --apply` before `fleet init` so a populated queue is never lost. See [`spec.md` § Fleet coordination](https://github.com/tasksmd/tasks.md/blob/main/spec.md#fleet-coordination).

6. **Verify before reporting done.**
   - Check `tasks-md lint TASKS.md` exits 0. If the command is missing, install it with `cargo install --locked --git https://github.com/tasksmd/tasks.md tasks-md` (stable Rust). See [native setup](https://github.com/tasksmd/tasks.md/tree/main/native/tasks-md).
   - `AGENTS.md` has exactly one `## Task Management` section.
   - Your own `next-task` skill folder exists at the right project-local path.
   - Last, with Node present: `npx -y @tasks-md/cli doctor` prints no `✗` line. Fix each `⚠` it can (the line names the command).

7. **Report.** Tell the user what you created/installed, paste the `tasks doctor` result, and say that they can now run `/next-task`.

### Idempotency + Node-optional fallback

Re-running is safe: it merges, never clobbering an existing `TASKS.md` or duplicating the `AGENTS.md` section. If `npx`/Node is available, prefer `tasks init` + `tasks install --agent <your-agent>`; otherwise write `TASKS.md`, the `AGENTS.md` `## Task Management` section, and copy the skill folders directly from the spec — the format is plain markdown, no tooling required.
