import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The main rulesets reject a direct push (non-fast-forward + the required
// claim-check), so publish.yml must not push the version bump back to main.
// Versions are bumped in a PR before tagging; the workflow only checks them.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const workflow = readFileSync(join(repoRoot, ".github", "workflows", "publish.yml"), "utf-8");
const CHECK_STEP = "Check package versions match the tag";
const PACKAGES = ["parser", "cli"];
const PUBLISH_STEP = "Publish packages to npm (Trusted Publishing + provenance)";

// npm refuses the OIDC login for this repo (npm/cli#9969), so the step falls
// back to a staged publish. The fake npm logs each write call with its token.
const FAKE_NPM = `#!/bin/sh
case "$1" in
  view) [ "$FAKE_NPM_MODE" = "published" ] && exit 0; exit 1 ;;
  publish)
    echo "publish \${NODE_AUTH_TOKEN:-no-token}" >> "$FAKE_NPM_LOG"
    [ "$FAKE_NPM_MODE" = "oidc-ok" ] && exit 0
    echo "npm error code E404" >&2; exit 1 ;;
  stage)
    echo "stage-$2 \${NODE_AUTH_TOKEN:-no-token}" >> "$FAKE_NPM_LOG"
    [ "$FAKE_NPM_MODE" = "stage-fails" ] && exit 1
    exit 0 ;;
esac
`;

// Return the `run: |` block of the named step, de-indented.
function stepRun(yaml: string, name: string): string {
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start < 0) throw new Error(`publish.yml has no step named "${name}"`);
  const run = lines.findIndex((line, index) => index > start && line.trim() === "run: |");
  const indent = (lines[run + 1] ?? "").search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() && line.search(/\S/) < indent) break;
    body.push(line.slice(indent));
  }
  return body.join("\n");
}

// Spawns ~10 short node processes per fixture; allow for a loaded machine.
const SLOW_MS = 120_000;

let dir: string;

function makeFixture(): void {
  dir = mkdtempSync(join(tmpdir(), "tasksmd-publish-"));
  mkdirSync(join(dir, "scripts"));
  copyFileSync(join(repoRoot, "scripts", "sync-versions.sh"), join(dir, "scripts", "sync-versions.sh"));
  copyFileSync(join(repoRoot, "scripts", "changelog.mjs"), join(dir, "scripts", "changelog.mjs"));
  for (const pkg of PACKAGES) {
    mkdirSync(join(dir, "packages", pkg), { recursive: true });
    copyFileSync(
      join(repoRoot, "packages", pkg, "package.json"),
      join(dir, "packages", pkg, "package.json"),
    );
  }
  execFileSync("bash", ["scripts/sync-versions.sh", "1.2.3"], { cwd: dir, stdio: "ignore" });
  // Stage the bumped files: `git diff` compares the work tree with the index,
  // which equals HEAD in the workflow's fresh checkout.
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["add", "."], { cwd: dir });
}

function runCheck(version: string): { code: number; output: string } {
  const script = stepRun(workflow, CHECK_STEP);
  try {
    const output = execFileSync("bash", ["-e", "-c", script], {
      cwd: dir,
      env: { ...process.env, VERSION: version },
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, output };
  } catch (error) {
    const failed = error as { status: number; stdout: string };
    return { code: failed.status, output: failed.stdout };
  }
}

describe("publish workflow", () => {
  it("never pushes to main and needs only read access to contents", () => {
    expect(workflow).not.toContain("git push");
    expect(workflow).toContain("contents: read");
    expect(workflow).not.toContain("contents: write");
  });

  it("checks versions before it publishes", () => {
    const check = workflow.indexOf(`- name: ${CHECK_STEP}`);
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(workflow.indexOf("- name: Publish packages to npm"));
  });

  it("keeps the manual OIDC check apart from the publish job", () => {
    // A manual run must never publish, and a release must never run the check.
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("if: github.event_name == 'workflow_dispatch'");
    expect(workflow).toContain("if: github.event_name == 'release'");
    const script = readFileSync(join(repoRoot, "scripts", "check-npm-oidc.mjs"), "utf-8");
    expect(script).not.toContain("npm publish --");
    // Both tokens are masked before anything else is printed about them.
    expect(script).toContain("::add-mask::${idToken}");
    expect(script).toContain("::add-mask::${body.token}");
  });

  describe("version check step", () => {
    beforeEach(makeFixture, SLOW_MS);
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("passes when the tag matches the bumped package versions", () => {
      expect(runCheck("1.2.3").code).toBe(0);
    }, SLOW_MS);

    it("fails with a fix hint when the tag does not match", () => {
      const result = runCheck("1.2.4");
      expect(result.code).not.toBe(0);
      expect(result.output).toContain("::error::");
      expect(result.output).toContain("bash scripts/sync-versions.sh 1.2.4");
    }, SLOW_MS);
  });

  describe("publish step", () => {
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "tasksmd-publish-step-"));
      mkdirSync(join(dir, "bin"));
      writeFileSync(join(dir, "bin", "npm"), FAKE_NPM);
      chmodSync(join(dir, "bin", "npm"), 0o755);
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    function runPublish(mode: string, token: string): { code: number; output: string; calls: string[] } {
      const log = join(dir, "npm.log");
      writeFileSync(log, "");
      const result = spawnSync(
        "bash",
        ["--noprofile", "--norc", "-eo", "pipefail", "-c", stepRun(workflow, PUBLISH_STEP)],
        {
          cwd: repoRoot,
          env: {
            ...process.env,
            BASH_ENV: "",
            PATH: `${join(dir, "bin")}:${process.env.PATH}`,
            FAKE_NPM_MODE: mode,
            FAKE_NPM_LOG: log,
            NODE_AUTH_TOKEN: "",
            NPM_TOKEN: token,
            GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
          },
          encoding: "utf-8",
        },
      );
      return {
        code: result.status ?? 1,
        output: `${result.stdout}${result.stderr}`,
        calls: readFileSync(log, "utf-8").split("\n").filter(Boolean),
      };
    }

    it("publishes through OIDC and leaves the token unused", () => {
      const { code, calls } = runPublish("oidc-ok", "stage-secret");
      expect(code).toBe(0);
      expect(calls).toEqual(["publish no-token", "publish no-token"]);
    }, SLOW_MS);

    it("stages each package with the token when the OIDC publish fails", () => {
      const { code, output, calls } = runPublish("oidc-fails", "stage-secret");
      expect(code).toBe(0);
      expect(calls).toEqual([
        "publish no-token",
        "stage-publish stage-secret",
        "publish no-token",
        "stage-publish stage-secret",
      ]);
      expect(output).toContain("::warning::");
      expect(output).toContain("npm stage approve");
    }, SLOW_MS);

    it("fails and names the missing secret when there is no token", () => {
      const { code, output, calls } = runPublish("oidc-fails", "");
      expect(code).toBe(1);
      expect(calls).toEqual(["publish no-token"]);
      expect(output).toContain("::error::");
      expect(output).toContain("NPM_TOKEN");
    }, SLOW_MS);

    it("fails when the staged publish fails too", () => {
      expect(runPublish("stage-fails", "stage-secret").code).not.toBe(0);
    }, SLOW_MS);

    it("skips a version that npm already has", () => {
      const { code, calls } = runPublish("published", "stage-secret");
      expect(code).toBe(0);
      expect(calls).toEqual([]);
    }, SLOW_MS);

    it("gives the token to the publish step only", () => {
      expect(workflow.match(/secrets\.NPM_TOKEN/g)).toHaveLength(1);
      expect(workflow.indexOf("secrets.NPM_TOKEN")).toBeGreaterThan(workflow.indexOf(`- name: ${PUBLISH_STEP}`));
    });
  });
});
