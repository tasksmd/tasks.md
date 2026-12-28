# Release and CI gotchas

Read this before you change `.github/workflows/`, `scripts/sync-versions.sh`,
or the release process. It moved here from `AGENTS.md`.

CI and release have sharp edges that cost real debugging time. They are
captured here so they don't recur:

- **Nothing goes to npm.** The `@tasks-md/*` packages are retired. No workflow
  publishes them.
- **`scripts/sync-versions.sh` must skip the private `@tasks-md/conformance`.**
  Bumping its cross-reference to `^<version>` makes `npm ci` try to fetch the
  unpublished package from the registry -> 404. It stays pinned `*` so it always
  resolves to the local workspace.
- **CI's `npm ci` may resolve through a registry mirror**, which can time out
  (`ETIMEDOUT`) on brand-new dependency versions that aren't mirrored yet (a fresh
  `yaml@2.9.0` broke CI this way — the workspaces config is now dependency-free
  JSON). Prefer mature, already-mirrored dependency versions; trust the GitHub
  Actions run over a local `npm view` (a registry mirror can lag the public registry).
- **`tasks-claim-check` is advisory by default** (warns, never blocks, so it never
  red-X's a bootstrap or docs PR) — but **armed on this repo**: `TASKS_CLAIM_ENFORCE=1`
  plus a required `claim-check` ruleset, so an unclaimed code PR is blocked. Re-arm
  here or on any dogfood repo in one action with `scripts/arm-enforcement.sh`. The
  workflow installs the published cli at a **pinned** `CLI_VERSION` (not `@latest`) so
  the required gate stays reproducible. It stays at 0.10.2, the last version on npm.
  A tooling failure (the cli did not install, has no `check-push`, or crashed)
  prints `claim-check could not run (cli/tooling problem)`, not the no-claim
  message. It fails closed when enforcing and warns when advisory. Only a
  `check-push` exit with a `rejected:` line counts as a missing claim.
- **The `tasks-snapshot` projection builds + runs the *local* cli**, not
  `npx @tasks-md/cli` (the generic `fleet init` form). Because this repo is the
  cli's own source, the published package is redundant and `npx` is subject to
  registry mirror lag right after a release (a fresh publish 404s / fails to
  install on CI). The workflow does `npm ci` + `npm run build` +
  `node packages/cli/dist/cli.js render`. `fleet init` skips existing files, so
  this intentional divergence survives a re-run. The render still skips
  gracefully on failure (temp-file swap), so it never truncates `TASKS.md`. The
  `tasks-claim-check` workflow keeps the generic `npx` form (it's advisory).

## Hosted CI

CI runs on GitHub's standard runners. They are free for a public repository.
Never add a paid runner.

- **The gate.** `ci.yml` runs `lint`, `test`, `e2e`, `action-dogfood` and
  `workflow-dogfood` on every pull request and every push to `main`.
  They are the hosted copy of `npm run build`, `npm test`, `npm run lint`,
  and `npm run e2e`. `native-tasks-md.yml` runs `cargo fmt`, `clippy`, and
  `cargo test` for `native/tasks-md` when that folder changes. The lint job
  runs the native binary on `examples/`. The test job compares native CLI
  results with saved npm outputs. The reusable workflow pins the composite
  action by SHA. That action builds the locked crate from its own checkout.
  Packed e2e tests install the native binary in a temporary prefix for US01 and US05.
- **Lockfile integrity.** The parallel `lockfile-integrity` job runs the
  [fixtures and check](../CONTRIBUTING.md#the-verify-gate) without installing
  dependencies. It compares the checkout with the PR base SHA or the commit
  before a push to `main`. A changed hash for the same package version or
  an unreadable lockfile fails the job. Other jobs install independently.
- **Pin every action by commit SHA**, with the version in a comment:
  `uses: actions/checkout@<40-hex-sha> # v7.0.1`. A tag can move; a SHA cannot.
  To update a pin, read the SHA with
  `gh api 'repos/actions/checkout/tags?per_page=5'`.
- **Pin the runner image** (`ubuntu-24.04`), not `ubuntu-latest`.
- **Start from a read-only token.** Each workflow sets
  `permissions: contents: read`. Only `tasks-snapshot.yml` (pushes the
  snapshot branch) asks for more.
- **No secrets.** No workflow reads a repository secret. Never use
  `pull_request_target`.
- **Checkout keeps no credentials** (`persist-credentials: false`), except in
  `tasks-snapshot.yml`, which must push.
- **Superseded runs stop.** `ci.yml` cancels an older run of the same pull
  request. A run on `main` is never cancelled.
- **Every job has a timeout** (`timeout-minutes: 20`).
- **Required check.** Only `claim-check` is required by a ruleset. Wait for
  all the CI jobs before you merge anyway.
- **Not covered here.** `tasks fleet init` still writes tag-pinned workflows
  for other repos (`packages/cli/src/commands/fleet.ts`).

Check the pins: this must print `0`.

```bash
grep -rhE --include='*.yml' 'uses: [^.]' .github | grep -vcE '@[0-9a-f]{40}'
```

## Release

A release is a tag and GitHub release notes. Standing approval from the owner on
2026-10-16: an agent may cut one **without asking**, only when every check holds:

1. **The version bump is merged.** A PR that ran
   `bash scripts/sync-versions.sh <version>` (it also writes `CHANGELOG.md`) is
   on `main`.
2. **The gate is green on `main`'s head** (`gh run list --branch main --workflow CI -L 1`).
3. **The version is new** (`git ls-remote --tags origin v<version>` prints nothing).

```bash
gh release create "v<version>" --target "$(git rev-parse origin/main)" --generate-notes
```

## Native lint action archives

When the native linter or composite action changes, commit those changes first.
In a second commit, update the full action SHA in `.github/workflows/tasks-lint.yml`
to that commit. Verify `workflow-dogfood` runs the new revision before merging.

The Actions runner follows links when staging remote actions. The optional
`scripts/check-zero-ship-streak.mjs` symlink points outside the shipped files.
Keep its `export-ignore` entry in `.gitattributes` so the runner can unpack the
archive. The local action check alone cannot catch this. The reusable workflow
check downloads the pinned action as a consumer would.
