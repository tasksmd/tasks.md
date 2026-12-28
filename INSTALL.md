# Install tasks.md with your AI agent

This file is a playbook for an AI coding agent (Claude Code, Cursor, Codex,
Gemini CLI). A person points their agent at this file. It works for a new repo and for an update, and it is
safe to rerun.

1. **Ask: use or contribute?** Use means adding a task queue to the person's
   repo. Contribute means working on tasks.md itself: clone
   `https://github.com/tasksmd/tasks.md`, run `bash scripts/setup.sh`, and
   read [CONTRIBUTING.md](CONTRIBUTING.md).
2. **Set up the queue.** Install the skills with
   `npx -y skills add tasksmd/tasks.md --skill '*' -y`, then follow
   [skills/setup/SKILL.md](skills/setup/SKILL.md) step by step.
3. **Check and fix.** `tasks-md lint TASKS.md` must exit 0
   (`brew install fyodoriv/tap/tasks-md`, or see [tasks-md](native/tasks-md/)).
4. **First run.** Show the person `/next-task` on one task from the queue.
5. **Telemetry.** Tell the person in one line: the `skills` installer counts
   installs; `DISABLE_TELEMETRY=1` turns that off.
6. **Report.** Say what you created and paste the lint result. Offer to file
   an issue or PR for anything that could work better
   ([CONTRIBUTING.md](CONTRIBUTING.md)).
