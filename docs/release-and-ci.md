# Release and CI gotchas

Read this before you change `.github/workflows/`, `scripts/sync-versions.sh`,
or the release process. It moved here from `AGENTS.md`.

The tag-triggered release (`.github/workflows/publish.yml`) and CI have sharp
edges that cost real debugging time — captured here so they don't recur:

- **npm OIDC Trusted Publishing needs npm >= 11.5.1.** Node 22 ships npm 10.x,
  which signs the provenance statement but **cannot authenticate the publish via
  OIDC** — the publish `PUT` 404s (`'<pkg>@<version>' is not in this registry`)
  even with a correct Trusted Publisher configured. The signature is: provenance
  signs, then 404 on PUT. `publish.yml` runs `npm install -g npm@latest` after
  `setup-node` for exactly this reason; do not remove it.
- **Trusted Publishers are configured per-package on npmjs.com**, not in the repo.
  `@tasks-md/parser` and `@tasks-md/cli` must each
  list `tasksmd/tasks.md` -> `publish.yml` (no environment). Without that rule the
  publish `PUT` 404s (`npm error 404 Not Found - PUT .../@tasks-md%2fparser`), as
  the v0.10.3 run did on 2026-10-01 after the repo was recreated. The owner sets
  both once with `scripts/setup-npm-trusted-publishing.sh` (see below).
- **OIDC publish fails for this repository today.** The likely cause: GitHub
  gives repositories created after 2026-07-15 an immutable OIDC subject
  (`repo:owner@<id>/name@<id>:…`), and npm answers the token exchange with
  `404 package not found` ([npm/cli#9969](https://github.com/npm/cli/issues/9969)).
  This is not proven by a controlled test. The trust rules list the right
  values; do not recreate them. See
  [§ Staged publish fallback](#staged-publish-fallback).
- **A re-run uses the workflow file of the release tag.** A fix in
  `publish.yml` reaches npm only through a new release tag.
- **`publish.yml` never pushes to `main`.** The `main` rulesets (no
  non-fast-forward, required `claim-check`) reject a push from the release job.
  Bump versions in a PR with `bash scripts/sync-versions.sh <version>` before you
  tag. The script also regenerates `CHANGELOG.md` (`scripts/changelog.mjs
  --release <version> --write`), so the bump PR carries the new section. The workflow only checks the tag against `package.json` and stops before
  publishing on a mismatch.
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
  the required gate stays reproducible; bump it when `check-push` changes.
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
  The npm publish and trust scripts cover only the parser and CLI.
- **Pin every action by commit SHA**, with the version in a comment:
  `uses: actions/checkout@<40-hex-sha> # v7.0.1`. A tag can move; a SHA cannot.
  To update a pin, read the SHA with
  `gh api 'repos/actions/checkout/tags?per_page=5'`.
- **Pin the runner image** (`ubuntu-24.04`), not `ubuntu-latest`.
- **Start from a read-only token.** Each workflow sets
  `permissions: contents: read`. Only `tasks-snapshot.yml` (pushes the
  snapshot branch) and `publish.yml` (`id-token: write` for npm OIDC) ask for
  more.
- **One secret.** Only the `stage` job of `publish.yml` reads a secret,
  `NPM_TOKEN`, from the `npm-stage` environment
  ([§ Staged publish fallback](#staged-publish-fallback)). Never add another,
  and never use `pull_request_target`.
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

## Autonomous release

Standing approval from the owner on 2026-10-16: an agent may publish a
release to npm **without asking**, but only when every check below holds.
If any check fails, stop and report it. Do not work around it.

The owner does one thing once, in a real terminal (npm asks for 2FA):

```bash
npm login
bash scripts/setup-npm-trusted-publishing.sh
```

The script checks `npm whoami`, adds the `tasksmd/tasks.md` -> `publish.yml`
trusted publisher to each package, skips a package that already has it, and
reports (never revokes) a package that trusts something else. It stores no
token. Re-running it is safe.

### Preconditions (all must hold)

1. **Trust is set.** The queue has no open task for the owner's one-time
   `setup-npm-trusted-publishing.sh` run (`tasks list --json`).
2. **The version bump is merged.** A PR that ran
   `bash scripts/sync-versions.sh <version>` is merged to `main`, and every
   `packages/*/package.json` on `origin/main` has that version.
3. **The gate is green on `main`'s head.** In a fresh worktree at
   `origin/main`: `npm ci && npm run build && npm test && npm run lint` exits 0,
   and the latest `CI` run on that commit passed
   (`gh run list --branch main --workflow CI -L 1`).
4. **The version is new.** For each published package,
   `npm view <pkg>@<version> version` prints nothing (not yet on npm), and the
   tag `v<version>` does not exist (`git ls-remote --tags origin v<version>`).

### Publish

```bash
sha=$(git rev-parse origin/main)          # the commit you just verified
gh release create "v<version>" --target "$sha" --generate-notes
gh run watch "$(gh run list --workflow publish.yml -L 1 --json databaseId -q '.[0].databaseId')" --exit-status
for p in @tasks-md/parser @tasks-md/cli; do npm view "$p" version; done
```

The release event runs `publish.yml`, which publishes through Trusted
Publishing (OIDC) with provenance. Every `npm view` must print `<version>`,
except after a staged publish, which waits for the maintainer.

### Staged publish fallback

When `npm publish` fails with the login 404 (`E404` on the `PUT`), the
`publish` job packs the built files, and the `stage` job runs `npm stage
publish` with the `NPM_TOKEN` secret. Any other failure stays red and stages
nothing. After staging, the run passes with a warning, and nothing is public
yet. An agent stops there and asks the maintainer to approve with 2FA.

Approve in this order. npm has `parser` and `cli` at 0.10.2, so a public
`cli` 0.11.x with no public `parser` breaks installs with `ETARGET`.

```bash
npm stage list @tasks-md/parser              # prints the stage id
npm stage approve <stage-id>
npm view @tasks-md/parser@<version> version  # must print <version>
npm stage list @tasks-md/cli
npm stage approve <stage-id>
```

The token:

- A granular token with **Read and write (stage only)** access to
  `@tasks-md/parser` and `@tasks-md/cli` only, **Bypass 2FA** off, and a short
  expiry (30 days or less). Only the maintainer creates and stores it.
- It cannot publish a version directly, but it **can still move dist-tags and
  deprecate versions**. npm says a stage-only token is not a security boundary
  ([about access tokens](https://docs.npmjs.com/about-access-tokens)). Treat a
  leak as serious: revoke the token and check `npm dist-tag ls`.
- It lives in the `npm-stage` environment, not in the repository secrets. Limit
  that environment to `v*` tags and require a maintainer's review.

A second run for a version that is already staged fails. Approve or reject the
staged version first. Remove the `stage` job and the secret when npm can log in
again.

### Never

- Never use an npm token outside the `stage` job, never give an agent
  the token, and never publish from a laptop (`npm publish`
  stays human-only outside `publish.yml`).
- Never re-run a failed publish blindly. Read the run log first. A 404 on
  `PUT` means npm did not accept the OIDC login. `npm publish` hides the
  reason, so ask npm directly: `gh workflow run publish.yml`, then read the
  `oidc-check` job. It prints the claims and npm's answer for each package
  (`scripts/check-npm-oidc.mjs`) and publishes nothing. If `npm trust list
  <pkg>` shows no rule, reopen the owner's setup task.
- Never unpublish to undo a bad release. Ship a fixed patch version.

After a release, bump `CLI_VERSION` in `.github/workflows/tasks-claim-check.yml`
when `check-push` changed.


## Native lint action archives

When the native linter or composite action changes, commit those changes first.
In a second commit, update the full action SHA in `.github/workflows/tasks-lint.yml`
to that commit. Verify `workflow-dogfood` runs the new revision before merging.

The Actions runner follows links when staging remote actions. The optional
`scripts/check-zero-ship-streak.mjs` symlink points outside the shipped files.
Keep its `export-ignore` entry in `.gitattributes` so the runner can unpack the
archive. The local action check alone cannot catch this. The reusable workflow
check downloads the pinned action as a consumer would.
