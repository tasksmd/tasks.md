---
name: next-task
description: Pick and work on a task from the declared queue. Use when the user says "next task", "work on the next thing", "what should I work on", wants to start an autonomous coding loop, passes an exact task ID like `/next-task my-task-id`, runs the standard `standing-audit-gap-loop` audit task, or wants task draining to honor active `/ship-it` mode.
allowed-tools: Bash, Read, Write, Edit, MultiEdit, Grep, Glob, LS
---

# Next Task

If a task ID is supplied, target that exact task; otherwise pick the highest-priority unblocked task from the queue and work on it autonomously. Queue mode loops until the queue is empty or the user stops you; targeted mode stops after that task is shipped or explained.

In this skill, `tasks <command>` means `npx -y @tasks-md/cli@0.10.2 <command>` when `tasks` is not on `PATH`. That npm version gets no more updates. On the file backend without Node.js, edit `TASKS.md` by hand.

## Ship-it mode

At the start of every invocation, check the current conversation for active `/ship-it` mode. If the user invoked `/ship-it` earlier in this session and has not explicitly disabled it, `/next-task` inherits that standing approval for the current repository or approved repo family.

When ship-it mode is active:

- keep all `/next-task` picking, claiming, planning, blocker, and forbidden-work rules intact;
- after task implementation, run the delivery path defined by `/ship-it` for the current repo: verification, explicit-file staging, commit, feature-branch push, PR create/update, CI watch/fix, merge when checks and repo rules allow, canonical branch reconciliation, documented mirror/release steps, safe worktree cleanup, and tooling-repo latest-recommended-updates refresh;
- do not stop at "committed", "pushed", or "PR opened" unless a hard blocker remains;
- in queue mode, continue to the next task after each shipped task until the queue is empty or the user stops you; in targeted mode, stop after the requested task is shipped or blocked;
- do not treat ship-it mode as approval for actions `/ship-it` still forbids: public comments/reviews/messages, protected-branch direct pushes, unsafe force pushes, package publishes outside an allowed own-tool release path, or work owned by another human/agent.

If ship-it mode is inactive, keep the default `/next-task` behavior: commit the task, push the feature branch, open or update the PR, then stop only where this command says to stop.

## Backend mode

At each git root, read `task_backend:` in `Agentfile.yaml`, then `.agents/tasks.config.yaml`, then `backend` in `.tasksmd.json`. Default to `tasks-md` if undeclared. Stop on conflicts. Apply the selected column throughout, including references and follow-up tasks. **Never read, create or edit TASKS.md on github-issues.** Skip file-only reference steps. File edits and task commits below apply only to the file backend.

## Pre-flight stop check

Stop on an orchestrator warning of `productive_zero_ship` or `diminishing_returns`. On every backend except `github-issues`, run `node scripts/check-zero-ship-streak.mjs` if present. Exit on first-line `STOP` (exhausted audit cascade or fully blocked queue).

## Context snapshot

For GitHub, list open tasks first. Use the declared `repo` (`-R owner/repo`) for every issue command and substitute the configured `label` if present. Raise `--limit` until the result count is below it before ranking or declaring a target missing. A failed read is not an empty queue.

```bash
gh issue list --label tasks.md --state open --json number,title,body,labels,assignees --limit 200
```

| Step | File backend | github-issues |
| --- | --- | --- |
| Snapshot and target | Read root TASKS.md. Search all repo TASKS.md files for exact IDs. | Use the issue number as ID (`/next-task 42`). Also accept exact nonnumeric `**ID**:` aliases in bodies. |
| Resume and pick | Check claim suffixes and priority sections. | Skip assigned issues unless ownership is proven below. Rank free issues by `priority/P0` through `priority/P3` (also `p0`–`p3` or critical/high/medium/low). Default to P2. |
| Blockers | Check reasons and unresolved IDs. | Skip nonempty `**Blocked**:` and open dependencies. Resolve IDs against bodies and check issue references with `gh issue view <n> --json state`. |
| Claim or release | Add or remove `(@you)` (best-effort). | Recheck that the issue is free, then `gh issue edit <n> --add-assignee @me`. Verify assignment. If someone else also claimed it, release only your new claim and repick or stop for a target. |
| Empty or blocked | Enrich eligible blocks before roaming. | Check all open issues for eligible blocks before roaming. |
| Add or update | Edit the task block. | Use `task-ops` to create a labeled issue or update its body. |
| Finish | Remove the full block in the completion commit. If missed, amend before pushing. | Merge closes via `Closes #<n>` in the PR body (`Closes owner/repo#<n>` across repos). Without a PR, including audit-only work, run `gh issue close <n> --reason completed` only with explicit permission. Otherwise report and stop. |

**Ownership applies throughout.** `@me` is a shared account. Resume or release an existing assignment only when your branch, PR or session history proves this work is yours. Otherwise treat it as claimed, even if it looks stale. Never release it.

Respect [write permissions](#refuse-forbidden-work). Without permission, report the needed issue change and leave the queue untouched.

**git-native** uses live `tasks list` / `tasks pick`. Never edit the generated snapshot. Use `tasks claim <id>` (save `claimId`, repick on a lost race), `tasks unclaim <id>`, `tasks create "<title>"`, `tasks update <id>` and `tasks complete <id>`.

Capture git state once per snapshot:

```bash
git status --short && git branch --show-current && git log --oneline -5
```

## Workspace detection

For untargeted file queues, if `~/.config/tasks-md/workspaces.json` declares ≥ 1 workspace, you can pick across **multiple repos** instead of just `./TASKS.md` (spec.md § Workspaces). Before falling through to single-repo mode:

1. Run `tasks workspaces list` (or check the config). If workspaces are configured, surface them: *"Configured workspaces (<count>): tooling (<count> repos), work (<count> repos). Pick across all, scope to one, or single-repo? [all/<name>/single]"* and honor the answer.
2. Pick across workspaces with `tasks next --json` (no flag aggregates all configured), `tasks next --workspace <name>`, or `tasks next --workspaces <p1,p2>`. The result names `<workspace>::<repo>:<task-id>` — `cd` into that repo's checkout before claiming and doing the work.
3. Cross-workspace `**Blocked by**: <workspace>::<repo>#<task-id>` (and cross-repo `<repo>#<task-id>`) references are resolved by the picker; single-repo `<task-id>` keeps working.
4. If no config exists but `tasks workspaces detect` finds workspaces, offer the one-time `tasks workspaces add <path>`. Otherwise, proceed in single-repo mode below.

## Policies

On the file backend, check for `<!-- policy: ... -->` HTML comments. These are project rules you must follow throughout the session:

- **File-level policies** (between `# Tasks` and first `## P*`) apply to every task
- **Section-level policies** (after a `## P*` heading) apply only to tasks in that section

Read all policies before picking a task. Follow them alongside the task's own metadata. If a policy conflicts with a task's instructions, the policy takes precedence — it's the project owner's rule.

## Optional task-ID argument

Trim the optional argument and match the exact ID from the snapshot. Never fuzzy-match.

- `/next-task` — queue mode: follow the decision tree, resume work, pick P0→P3, and roam or audit when the current queue is empty.
- `/next-task <task-id>` — targeted mode: locate exactly one task whose ID equals `<task-id>`. Targeted mode bypasses priority ordering and "hardest first", but never bypasses policies, claims, blockers, forbidden-work checks, verification, or backend completion.

If a target ID is provided, handle it before [Resume unfinished work](#resume-unfinished-work) and [Pick a task](#pick-a-task):

1. **Missing** — if no task has that ID, report that `<task-id>` was not found and stop. Do not pick another task, roam, or run the audit.
2. **Duplicate** — if more than one task has that ID, report every matching path or issue number and stop so the queue can be fixed.
3. **Claimed** — if the target is claimed by another agent, report the claim and stop. If it is claimed by you, resume it.
4. **Blocked** — if it has a non-empty `**Blocked**:` reason, or any `**Blocked by**:` reference that remains open, report the blocker(s) and stop.
5. **Actionable** — claim it (or keep your existing claim). When an open PR, branch, or worktree already carries this task ID, check it out and continue from there (see [Continue open work](#continue-open-work)) instead of starting fresh. Then continue at [Refuse forbidden work](#refuse-forbidden-work), [Plan](#plan-complex-tasks-only), and [Claim and do the work](#claim-and-do-the-work). When it completes, ship it and stop; do not fall through to generic queue mode unless the user invokes `/next-task` again.

If the targeted task is refused because it requires forbidden work, report the reason, record it only where permitted, and stop.

## Standing audit loop tasks

A task is a standing audit loop when its `**ID**:` is `standing-audit-gap-loop` or its `**Tags**:` include `standing-loop`. When selected in queue mode or targeted mode:

1. Treat `**Details**:` and `**Files**:` as the repo-specific audit brief. If they are sparse, fall back to README.md, AGENTS.md, user stories, examples, package scripts, and recent git history.
2. Audit only: read files, run local read-only checks, and inspect behavior as needed, but do not implement code or docs fixes discovered by the audit.
3. Add or refine actionable tasks in the queue with IDs, tags, details, files, and acceptance criteria. Avoid duplicates by checking existing task IDs and summaries first.
4. Complete the standing task through its backend after recording follow-ups. Report if the audit found no gaps.
5. Stop after the audit. The next `/next-task` invocation can implement the newly queued work.

## Decision tree

Read the context snapshot and follow the first matching branch:

**Uncommitted changes on a feature branch** → check if they belong to a claimed task. If yes, skip to [Finish the work](#finish-the-work). If unrelated, preserve them and continue:
1. Inspect the dirty files with `git diff -- <path>`.
2. If your task can avoid those files, leave them untouched and keep working.
3. If you must touch a dirty file, edit on top of the current contents so both sets of changes survive.
4. Stage only your paths or hunks. Never stage unrelated edits.
5. Never `git stash`, `git reset --hard`, `git checkout --`, or ask the user what to do just because the tree is dirty.

**On main, uncommitted changes** → preserve them too. If they belong to unfinished work, create or switch to that task branch and continue there. If they are unrelated or from another agent, leave main untouched and create a fresh branch or worktree from the current HEAD for your task. Do not stash or discard the existing changes.

**On a feature branch, no uncommitted changes** → check if there's a claimed task for this branch in the selected queue. If yes, skip to [Finish the work](#finish-the-work). If not, switch to main.

**On main, clean** → continue to [Continue open work](#continue-open-work).

**Shared-file rule** → `TASKS.md`, `README.md`, and agent config files often contain unrelated edits from another agent. Do not treat that as a stop signal. Apply your change on top of the live file, then stage only your exact hunk so both changes survive.

## Continue open work {#continue-open-work}

Before you pick a new task, look for work that already started: an open PR or
draft PR of yours (for example one that `/wrap-up` parked), a pushed branch
with no PR, or a worktree with commits. Finishing it is cheaper than new work,
and it goes stale fast.

```bash
gh pr list --author @me --state open --json number,isDraft,headRefName,title,body,mergeable,statusCheckRollup
git for-each-ref --format='%(refname:short) %(upstream:short) %(upstream:track)' refs/heads
git worktree list
```

With the agentbrew `wrap-up` skill installed,
`bash ~/.claude/skills/wrap-up/scripts/open-work.sh .` prints all of this in one pass.

Match each item to a task: the task ID in the branch name, a `Task:` line in
the PR body, a `Closes #<n>` link to a queued issue, or a task whose `**PR**:` field names the PR. Then:

1. **A queued task that is not blocked and not claimed by another agent** →
   claim it (or keep your claim), check out the branch in a worktree, read the
   PR's `## Pending` list and the task's `**Resume**:` line, and continue at
   [Finish the work](#finish-the-work). Fix red checks and conflicts on your
   own PR; do not skip them. When nothing is pending and the checks pass, mark
   a draft ready (`gh pr ready <number>`) and [Ship it](#ship-it).
2. **A blocked task** (its `**Blocked**:` line names a human step) → leave it,
   name it in your report, and look at the next item.
3. **No task** → your own branch with real commits gets a task (the PR or
   branch title), then case 1. Another agent's or a bot's branch stays as it is.

Several resumable items: take the one tied to the highest-priority task.
Only when nothing is resumable, continue to [Tidy open PRs](#tidy-open-prs).

## Tidy open PRs

Quickly land or close dangling PRs before picking new work:

```bash
gh pr list --state open --json number,title,author,headRefName,headRepositoryOwner,baseRefName,mergeable,reviewDecision,statusCheckRollup
```

- Checks pass + no conflicts → merge by the repo's normal merge path; if ship-it mode is active, use `/ship-it` ownership, CI, and admin/bypass-merge rules before merging
- Checks failing or conflicts → skip (your own PRs were handled in [Continue open work](#continue-open-work))
- Stale (>7 days, no linked task) → only close under the repo/global PR-close rules (reasoned closing comment + branch deletion when safe); otherwise skip

Then sync:

```bash
git pull --rebase
git branch --merged main | grep -v '^\*\|main\|master'
# delete each merged local branch: git branch -d <branch>
```

If there were no open PRs, skip the sync — you're already up to date from the context snapshot.

## Find the queue

Use the selected queue from the snapshot. Refresh after changes.

**If the queue has no actionable tasks** — meaning the queue is literally empty, or
every remaining task is either claimed by another agent, has an unresolved
`**Blocked by**:`, or has a non-empty `**Blocked**:` reason (see
[Refuse forbidden work](#refuse-forbidden-work)):

1. First, check for [blocked tasks you can enrich](references/enrich-blocked-tasks.md#enrich-blocked-tasks). When a
   task is blocked but its `**Last-enriched**` field is missing or older than 7
   days, spend this turn adding read-only research notes so the developer has an
   easier time picking it up once the block resolves. Enrichment never touches
   the `**Blocked**` or `**Blocked by**` lines.
2. If every blocked task is freshly enriched (or there are no blocked tasks at
   all), proceed to [Empty queue: roam to the next repo](references/empty-queue.md#empty-queue).

**Large or complex tasks are still actionable.** A P0 epic with 5 acceptance
criteria is not "no actionable tasks" — it needs decomposition, not avoidance.

**When all remaining tasks are large/complex:** Decompose the highest-priority one:
1. Pick the first unclaimed, unblocked task (P0 → P1 → P2 → P3)
2. Break it into 2-4 sub-tasks in the queue (same priority, add `**Parent**: <original-id>`)
3. Each sub-task should be one-commit-sized (1-3 files)
4. File backend commit: `chore: decompose <task-id> into sub-tasks`
5. Implement the first sub-task
6. Do NOT run the audit while decomposable tasks exist

### Enrich blocked tasks {#enrich-blocked-tasks}

Full steps: [references/enrich-blocked-tasks.md](references/enrich-blocked-tasks.md).

### Empty queue: roam to the next repo {#empty-queue}

Full steps: [references/empty-queue.md](references/empty-queue.md).

## Resume unfinished work

Look only for proven claims of your own (see [ownership](#context-snapshot)):

- **Found + work is done but not committed** → skip to [Ship it](#ship-it)
- **Found + work is in progress** → skip to [Finish the work](#finish-the-work)
- **Found + stale (no related code)** → release your claim, pick fresh
- **None found** → continue to [Pick a task](#pick-a-task)

## Pick a task

When no task ID was provided, walk **P0 → P1 → P2 → P3** in order. Within each level, prefer:

1. Tasks whose **ID** appears in another task's `**Blocked by**` — completing them unblocks others
2. Tasks with no `**Blocked by**`, or whose blockers are resolved
3. Skip tasks claimed or assigned to others
4. **Hardest first** — architectural, multi-file, or ambiguous tasks over simple ones

Treat a task with a non-empty `**Blocked**:` line as blocked even if it has no `**Blocked by**` — that field is for external constraints (see [Refuse forbidden work](#refuse-forbidden-work)) and should be skipped until the reason is resolved.

If everything is blocked or claimed, tell the user and suggest unblocking actions.


## Refuse forbidden work {#refuse-forbidden-work}

Before claiming a task, check whether completing it would require an action that is **blocked by default** for agents running autonomously. These actions must not happen unless the user explicitly approves them in the current session.

**Blocked by default** (refuse unless the user approved this exact action in-session):

- **Slack / Teams / Discord** — posting messages, DMs, thread replies, notifying reactions, channel creation, setting status on the user's behalf
- **Jira / Linear / Asana issues** — creating issues, posting comments, changing status or assignee, editing watchers, creating linked issues
- **GitHub issues** — `gh issue create`, `gh issue comment`, `gh issue edit|close|reopen` except the self-assignment operations below
- **GitHub PR review-side writes** — `gh pr comment`, `gh pr review`, review-body comments, requesting reviewers, assignee changes, labels that trigger notifications or automation
- **Public git writes** — `gh repo create`, `gh release create`, pushing to `main`/`master` of a public remote, force-pushing shared branches
- **Package registries** — `npm publish`, `cargo publish`, `pip upload`, `gem push`, and equivalents
- **Email / SMS / pager / ntfy / phone notifications** — anything that pages a real person

**Allowed by default** (normal agent workflow — no extra approval needed):

- **GitHub queue only** — in the declared repo, `gh issue edit <n> --add-assignee @me` to claim free work or `gh issue edit <n> --remove-assignee @me` to release your proven claim. No other edits.
- **Opening pull requests** — `gh pr create` including title and body is OK. Pushing the feature branch the PR tracks is OK. Editing your own PR description and title after the fact is OK.
- **Reading anything** — Slack search, Jira view, `gh pr|issue view`, browsing dashboards
- **Local-only actions** — commits on feature branches, writing files, TASKS.md updates, local test runs

When a task requires a blocked-by-default action that the user has not approved:

1. **Do not claim and do not attempt the action.** An untasked "post to Slack" is still a post to Slack.
2. If permitted, record `**Blocked**:` through the selected backend with an actionable reason. Start the reason with a short code so future sessions can recognize the pattern at a glance. Recommended codes: `needs-user-approval`, `needs-credentials`, `policy-refused`, `needs-external-action`.

   Example edit to TASKS.md:

   ```markdown
   - [ ] Post v1.2 release summary in #eng-announcements
     - **ID**: slack-release-notes
     - **Blocked**: needs-user-approval — posting publicly in Slack as the user
       requires explicit per-session approval. Ask the user to post this themselves
       or confirm before unblocking.
   ```

3. File backend only: stage only that hunk of `TASKS.md` and commit with a conventional message such as `chore: block <task-id> (<short-code>)`. Do not push an approval request anywhere public — the block lives in the file.
4. Stop for a target. Otherwise skip the blocked task and continue.

Only unblock a task (remove the `**Blocked**:` line) when the user has explicitly approved the exact action in the current session — quoting the surface, recipient, and text if applicable — or when the external constraint has otherwise been resolved (credentials issued, legal sign-off received, etc.). Never reuse an approval across sessions.

If the task is blocked purely because of a task-dependency (not an external constraint), use `**Blocked by**: <id>` instead; that mechanism is for the dependency graph and is resolved automatically when the blocker task is completed and removed.

## Plan and validate

A task is **trivial** when ALL THREE hold:

- touches a single file (excluding `TASKS.md` itself),
- estimated under 30 minutes of changes,
- the fix is obvious (typo, formatting, single-line correction, comment edit).

Trivial tasks skip planning — implement directly under [Claim and do the work](#claim-and-do-the-work).

**Non-trivial tasks (the default):**

1. **Check for an existing plan.** If `docs/plans/<task-id>.md` exists AND its last `**Verdict**:` line in the `## Reviewer verdict` section is `approved`, skip to step 4. The plan is reusable across sessions; only re-validate if the code has drifted significantly since the plan was written.

2. **Write the plan.** Read `writing-plans` before authoring when it is
   installed. Create `docs/plans/<task-id>.md` by copying
   `docs/templates/plan-template.md`. Every plan must begin with **Overall goal
   and vision**, then state material alternatives, source-backed current facts,
   scope, reuse candidates, numbered work, risks, acceptance criteria, and
   rollout/regression coverage. Every numbered task must state **Why**,
   dependency or parallelism, owner/boundary, acceptance evidence, and an exact
   verification.

   For a cross-repo, host, embedded-surface, or state integration, define the
   boundary before implementation: authoritative source of each datum,
   transport, versioning, validation, updates/resets, and error/retry behavior.
   If an embedded surface receives host context, use a versioned
   `HostBootstrapPayload` rather than assuming the host's private state is
   portable. Separate Redux store ownership from domain-state provenance. If
   `task-command-center` is installed, use its
   `references/implementation-plan-template.md` for this class of plan.

   Every required section is mandatory; the reviewer subagent will flag a
   missing section. Stage and commit only the plan file:

   ```bash
   git add docs/plans/<task-id>.md
   git commit -m "docs: plan for <task-id>"
   ```

   Use a **standard Conventional Commits type** for these process commits —
   `@commitlint/config-conventional` (and equivalent commit-msg hooks) reject a
   non-standard `plan:` type. `docs:` fits the plan file; the rule-#9
   file-backend pre-registration that edits `TASKS.md` uses `chore:` (matching `chore: enrich`).

3. **Validate with a reviewer subagent.** Launch a subagent with the **`reviewer`** profile (canonical for this workflow). If the agent's agentbrew config doesn't expose `reviewer`, fall back in order: `qa-engineer` (for test-heavy tasks) → `researcher` (for ambiguity-resolution tasks). If none of the three is available, halt and escalate to the operator with the one-line message `reviewer-subagent unavailable: tried reviewer, qa-engineer, researcher — please configure one of these in agentbrew`. The subagent MUST read: the plan file, the selected task (issue body, live git-native record or file block), the files listed in the task's `**Files**:` field, and the relevant project docs (`AGENTS.md`, `vision.md` if present). It writes a verdict + reasons into the plan file under a `## Reviewer verdict` heading:

   ```markdown
   ## Reviewer verdict
   - **Verdict**: approved | needs-revision | reject
   - **Reviewer**: <subagent-profile>
   - **Date**: YYYY-MM-DD
   - **Concerns**:
     <bulleted list — empty when approved>
   ```

   - `approved` → commit (`docs: validate plan for <task-id>`), continue to step 4.
   - `needs-revision` → revise the plan to address each concern, then re-run validation. Max 3 cycles before escalating to the operator. If the subagent returns text that does not parse as a `## Reviewer verdict` block, treat that as one of the 3 cycles with concern "reviewer output unparseable".
   - `reject` → the task as specified is not implementable; report to the operator and stop.

4. **Pre-register the metric (rule-#9).** For non-trivial tasks whose recurrence rate is observable, update the task metadata through its backend with `**Hypothesis**`, `**Success**`, `**Pivot**`, `**Measurement**` (an exact runnable shell command — no English instructions), and `**Anchor**` (literature citation). The plan's **Acceptance criteria** section is the source of truth; the rule-#9 fields are its falsifiable shape. Commit the pre-registration in the same `docs: plan for <task-id>` commit as the plan if practical, otherwise as `chore: pre-register <task-id>`. If the **Measurement** isn't yet runnable (no counter, no log line, no test harness), open a preparation PR that lands the instrumentation first, then return with real before/after numbers. Trivial fixes where CI already enforces the metric are exempt.

5. **Implement.** Continue to [Claim and do the work](#claim-and-do-the-work).

The plan file lives as long as the task does. When the task ships, the plan file can be deleted in the same commit (history lives in git log) or kept as documentation if it'd serve future readers — the author's call.

## Claim and do the work

Claim through the [backend table](#context-snapshot) unless already yours.

Create a branch and do the work:

```bash
git checkout -b <branch-name>
```

- Follow **Details**, **Files**, and **Acceptance** in the task metadata
- Check AGENTS.md for build, test, and lint commands
- Make minimal, focused edits — fix the root cause, not the symptom
- Run verification (test/lint/typecheck) before moving on

**Renew your lease on long tasks (git-native).** Leases expire, and an expired
claim is reclaimable by another agent — so on work that runs longer than the
lease window, periodically renew it so you are not stolen from mid-task:

```bash
tasks heartbeat <id> --claim <token>   # <token> is the claim_id printed by `tasks claim`
```

Lost the token, or never saw one (a migration created your claim)? Read it back
from the `claimId` field of your claimed task:

```bash
tasks list --json | jq -r '.[] | select(.id == "<id>") | .claimId'
```

A renew is rejected (non-zero exit) if you are no longer the owner or your
fencing token is stale — that is your signal that the task was reclaimed and you
should stop. Backends without leases (the file backend) report `unsupported` and
need no heartbeat.

## Scout while you work

While implementing, you have deep context about the code you're touching. **Actively look for gaps and record them as new tasks.** This happens naturally as you read and modify code — don't treat it as a separate pass.

**What to look for:**
- Bugs, edge cases, missing error handling in code you're reading
- Missing tests for critical code paths you discover
- Leftover TODO, FIXME, or HACK markers in files you touch
- Stale comments or docs referencing changed/deleted code
- Code duplication near your changes
- Security concerns (hardcoded secrets, missing validation, unsafe patterns)
- Inconsistencies with project conventions from AGENTS.md

**How to record:**
- Record new tasks in the selected queue under the appropriate priority:
  - **P1** — bugs, security issues, broken behavior
  - **P2** — missing tests, code health, stale docs
  - **P3** — refactoring, nice-to-haves, minor DX improvements
- Include **Files** and **Details** so the next agent has context
- Keep descriptions actionable — "Fix X in Y" not "X seems wrong"
- Do NOT stop current work to fix discoveries — just record and move on
- File backend only: include TASKS.md additions in your commit when you ship the current task

**Goal:** Every completed task should leave the queue with more queued improvements than when you started. You're not just executing tasks — you're scouting the terrain for future work.

**HARD RULE:** Before shipping any PR, check: did you discover anything while working? If yes, record it through the backend. If you're not sure, you didn't look hard enough — re-read the files you touched and find at least one improvement. An empty scout log means you weren't paying attention.

## Finish the work {#finish-the-work}

Verify the implementation is complete:

- All acceptance criteria from the task are met
- Tests pass, lint is clean
- No unrelated changes are staged
- On git-native run `tasks complete <id>`. Otherwise follow the [Finish row](#context-snapshot).

## Ship it {#ship-it}

**Ship-it mode active** — after verification and task completion, follow the active `/ship-it` delivery path for the current repo or approved repo family. That means continue beyond the commit/PR-open point through CI watch/fix, merge when checks and repo rules allow, local branch reconciliation, documented mirror/release steps, safe redundant-worktree cleanup, and tooling-repo latest-recommended-updates refresh. Stop only for a hard blocker that `/ship-it` itself would stop on, and report the exact blocker.

**Ship-it mode inactive** — use the baseline task-completion path:

```bash
git add <changed-files>
# If TASKS.md has unrelated edits, stage only your task hunk before committing.
git commit -m "<type>: <description>"
git push
gh pr create --title "<type>: <description>" --body "<summary and any closing reference from the Finish row>"
```

If rebase conflicts on TASKS.md: re-read the file, re-apply only your task change on top of the current contents, stage only that hunk, then `git rebase --continue`.

## Loop

```bash
git checkout main 2>/dev/null || git checkout master && git pull --rebase
```

In queue mode, refresh the [snapshot](#context-snapshot) and pick the next task. Continue until the queue is empty or the user stops you. In targeted mode, stop after shipping the target task.

---

## Constraints

- **Do not ask which task to pick in queue mode** — when no target ID is supplied, walk P0→P3 and pick the first unblocked, unclaimed task. Asking wastes the user's time.
- **Do not ask for confirmation before starting** — announce the chosen task in one line and begin.
- **Auto-roam when the queue is empty in queue mode** — check each repo's declared queue for work in other repos. Audit only after verifying all queues are empty or blocked. In targeted mode, stop on missing, blocked, or completed targets.
- **File backend only: do not mark tasks `[x]`** — remove the entire block. Checked-off tasks clutter the queue. A task with code changes committed but still present in TASKS.md is **not done**.
- **Do not stop after one task in queue mode** — loop until the queue is empty or the user interrupts. In targeted mode, work only the requested ID and then stop.
- **Do not claim tasks already claimed by another agent** — skip `(@agent-name)` unless it's your own stale claim.
- **Do not run blocked-by-default actions** — see [Refuse forbidden work](#refuse-forbidden-work). Instead of attempting a Slack/Jira/issue-comment/publish action, add `**Blocked**: <reason>` to the task so it's skipped in future sessions.
- **Enrich before roaming** — when every remaining task is blocked, run [Enrich blocked tasks](references/enrich-blocked-tasks.md#enrich-blocked-tasks) instead of jumping straight to another repo. Read-only research on the task's `**Research**:` field leaves the next session (or the human) with less work to do.
- **Audit findings become tasks** — when all repos are empty, run the 5-tier cascade, write findings as tasks, and implement the highest-priority one. Only stop when all tiers are clean (terminal state).
