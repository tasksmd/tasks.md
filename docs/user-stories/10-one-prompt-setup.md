# 10. One-prompt setup

> **I am a developer and I want to tell my agent to use tasks.md in my repo — in one step.**

- **Metric**: `next_task_installs` in [docs/metrics.md](../metrics.md): public repos with this project's `/next-task` skill installed; goal ≥ 50 by 2027-06-30. Guard: setup re-runs that duplicate the Task Management section or overwrite `TASKS.md`: 0 (`npm run e2e`, US10).
- **Tests**: `tests/e2e/us10-one-prompt-setup.test.mjs` (happy: two runs, one section, doctor passes; error: an existing `TASKS.md` is never overwritten)

Adoption should cost one prompt, not a nine-command walkthrough. The developer pastes a single block into whatever agent they already use, and the agent does the entire setup end to end — no CLI knowledge required.

## What the developer does

Run the [README install command](../../README.md#installation):

```bash
npx -y skills add tasksmd/tasks.md --skill '*' -y
```

Then tell their agent:

```text
Set up tasks.md in this repo.
```

## What the agent does

The agent follows the [`setup` skill](../../skills/setup/SKILL.md) — one plain skill folder that Claude Code, Codex, Cursor, and Gemini CLI all load as is, so the steps are identical across agents (VISION G2):

1. **Confirm the repo root** (`git rev-parse --show-toplevel`).
2. **Create `TASKS.md`** if missing (never overwrite an existing one).
3. **Merge** the `## Task Management` section into `AGENTS.md` — exactly once.
4. **Install its own skills.** The install command did this. If the folder is missing, rerun it or copy the folders.
5. **Verify**: `tasks-md lint TASKS.md` exits 0, `AGENTS.md` has exactly one `## Task Management` section, the `next-task` skill folder exists.
6. **Report** what it did.

## Why it's safe to re-run

Every step is idempotent — the skill merges and never clobbers, the installer overwrites only its own skill folders, and the `AGENTS.md` section is never duplicated. Asking again converges to the same state.

## Node-optional

The install command needs Node.js. Without it, copy the skill folders with git. The queue itself is plain markdown with no tool dependency.

## GitHub-repo extras (optional)

The agent can offer to add the reusable lint CI workflow (`.github/workflows/tasks-lint.yml`) and, for any repo with **more than one writer** (a multi-contributor project, or a fleet of machines each running parallel agents on one queue), run `/migrate` to switch to the collision-free [git-native backend](../../spec.md#fleet-coordination) without losing the existing queue.

## Related

- [`skills/setup/SKILL.md`](../../skills/setup/SKILL.md) — the setup workflow (one folder for every agent)
- [Story 01](01-agents-know-what-to-work-on.md) — `tasks init` scaffolding
- [Story 03](03-agents-work-through-queue.md) — `tasks install` auto-detect
