# Contributing to TASKS.md

Thanks for your interest in TASKS.md. This repo defines the TASKS.md format
and ships a small set of tools (`parser`, `lint`, `cli`, and the agent skills in
[`skills/`](skills/)) that make
the format useful for humans and AI agents.

This is a small personal open-source project. Contributions of all sizes
are welcome — typo fixes, new examples, bug reports, and feature proposals.

## Code of Conduct

Everyone interacting in this project is expected to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Please read it before contributing.

## Quick start

```bash
git clone https://github.com/tasksmd/tasks.md.git && cd tasks.md && bash scripts/setup.sh
```

`scripts/setup.sh` is the one setup command. It runs `npm ci`, `npm run build`,
`npm test`, and `npm run lint`, installs the git hooks, and ends with
`tasks doctor`. It is safe to re-run and needs no sudo.

The [native linter](native/tasks-md/) needs stable Rust and Cargo. The TypeScript tools use an npm workspace. Each package lives under `packages/`:

| Package             | Purpose                                             |
|---------------------|-----------------------------------------------------|
| `@tasks-md/parser`  | Parse TASKS.md files into structured tasks          |
| `@tasks-md/cli`     | `tasks` command for everyday queue management       |

The canonical format lives in [`spec.md`](spec.md); examples live in
[`examples/`](examples/).

## The verify gate

The quickest way is `npm run check`: it runs build, test, lint, the user-story
e2e tests, and a secret scan through Turborepo, which skips any step whose
inputs did not change (`NO_CACHE=1 npm run check` runs everything). Each step's
time goes to `.metrics/events.jsonl`. The commands it wraps are:

```bash
npm run build
npm test
npm run lint
tasks-md lint TASKS.md
```

Every task in the queue needs the five rule-#9 fields (Hypothesis,
Measurement, Success, Pivot, Anchor); `npm run lint` fails without them. The
pre-commit hook runs a [gitleaks](https://github.com/gitleaks/gitleaks) secret
scan on staged files, so install it once (`brew install gitleaks`).

When a change can affect a user story, also run `npm run e2e`. It packs every
package, installs the tarballs into an empty folder like a new user would, and
runs one test file per story in `tests/e2e/` (`usNN-*.test.mjs`, a happy case
and an error case each).

These four commands are what CI runs on every PR. If they pass locally, CI
should pass too. For docs-only changes, `npm run lint` plus the last command
are usually enough.

When you touch the static site, also run:

```bash
npm run build:site
```

If you change `package-lock.json`, run
`node scripts/check-lockfile-integrity.mjs --base origin/main`.
CI names any package whose integrity hash changes without a version bump.
Investigate the source of the change before accepting new package contents.
To run the fixtures, use `node --test scripts/check-lockfile-integrity.test.mjs`.

## Finding something to work on

Open tasks for this repo live in
[GitHub issues labeled `tasks.md`](https://github.com/tasksmd/tasks.md/issues?q=is%3Aopen+label%3Atasks.md).
Look for a `priority/P0` or `priority/P1` issue with no assignee.

This repo declares `task_backend: github-issues` in `Agentfile.yaml`, so issues
are its one source of tasks; there is no `TASKS.md`. Each issue body is the task
template (ID, Hypothesis, Measurement, Success, Pivot, Anchor). Claim by
assigning yourself, and close it with `Closes #<n>` in your PR. See
[`spec.md` § Task backends](spec.md#task-backends).

Tasks follow the format defined in [`spec.md`](spec.md). If you're unsure
which priority a task should be, P2 is a safe default.

## Pull requests

1. Fork the repo and branch off `main` (`fix/...`, `feat/...`, or
   `docs/...` are all fine).
2. Keep commits scoped. Staging with `git add <specific-files>` is safer
   than `git add -A` when other work is in flight.
3. Write a PR description that explains *why* the change is needed, not
   just *what* changed.
4. If you used an AI coding agent to write any part of the change, say
   so in the PR body. "Written with an AI agent, reviewed by me before
   pushing" is enough.
5. CI runs the verify gate from above; fix any failures before asking for
   review.

Small, focused PRs get reviewed faster than large ones. When in doubt,
split.

## Reporting bugs and proposing features

Open a [GitHub issue](https://github.com/tasksmd/tasks.md/issues) describing:

- What you expected to happen
- What actually happened
- Minimal steps to reproduce (for bugs) or a concrete use case (for
  features)

For format-level proposals, please read [`spec.md`](spec.md) first and
reference the relevant section.

## Releasing (maintainers only)

A release is a tag and GitHub release notes. Nothing goes to npm. Follow
[docs/release-and-ci.md § Release](docs/release-and-ci.md#release).

## License and attribution

By contributing, you agree that your contributions will be licensed under
the [MIT License](LICENSE) of this project. You retain copyright on your
contributions.

Please do not include proprietary code or documentation from any employer
or other third party in contributions to this repo.
