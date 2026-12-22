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
const STAGE_STEP = "Stage packages for maintainer approval";

// The fake npm logs each write call. Like the real one, it runs a package
// script on publish unless --ignore-scripts is set; the script logs what it
// can read from the environment.
const FAKE_NPM = `#!/bin/sh
case "$1" in
  view) [ "$FAKE_NPM_MODE" = "published" ] && exit 0; exit 1 ;;
  pack)
    name=$(basename "$PWD")
    while [ $# -gt 0 ]; do [ "$1" = "--pack-destination" ] && dest=$2; shift; done
    echo "pack $name" >> "$FAKE_NPM_LOG"
    : > "$dest/tasks-md-$name-1.2.3.tgz"
    exit 0 ;;
  publish|stage)
    case " $* " in
      *" --ignore-scripts "*) ;;
      *) echo "script saw [\${NPM_TOKEN:-}\${NODE_AUTH_TOKEN:-}]" >> "$FAKE_NPM_LOG" ;;
    esac ;;
esac
case "$1" in
  publish)
    echo "publish $(basename "$PWD")" >> "$FAKE_NPM_LOG"
    case "$FAKE_NPM_MODE" in
      oidc-ok) exit 0 ;;
      network) echo "npm error code ECONNRESET" >&2; exit 1 ;;
      view-404) echo "npm error code E404" >&2; echo "npm error 404 Not Found - GET https://registry.npmjs.org/x" >&2; exit 1 ;;
    esac
    echo "npm error code E404" >&2
    echo "npm error 404 Not Found - PUT https://registry.npmjs.org/@tasks-md%2fparser - Not found" >&2
    exit 1 ;;
  stage)
    echo "stage-$2 $(basename "$3") \${NODE_AUTH_TOKEN:-no-token}" >> "$FAKE_NPM_LOG"
    [ "$FAKE_NPM_MODE" = "stage-fails" ] && exit 1
    exit 0 ;;
esac
`;

// The lines of one job: from "  <name>:" to the next job.
function job(yaml: string, name: string): string {
  const lines = yaml.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  if (start < 0) return "";
  const end = lines.findIndex((line, index) => index > start && /^ {2}[\w-]+:/.test(line));
  return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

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

  describe("publish and stage steps", () => {
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "tasksmd-publish-step-"));
      mkdirSync(join(dir, "bin"));
      mkdirSync(join(dir, "staged"));
      writeFileSync(join(dir, "bin", "npm"), FAKE_NPM);
      chmodSync(join(dir, "bin", "npm"), 0o755);
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    // Run one step with the environment the workflow gives it: the token is
    // set only when the step's job reads the secret.
    function runStep(jobName: string, stepName: string, mode: string, token = "stage-secret") {
      const block = job(workflow, jobName);
      const log = join(dir, "npm.log");
      const output = join(dir, "output");
      writeFileSync(log, "");
      writeFileSync(output, "");
      const result = spawnSync(
        "bash",
        ["--noprofile", "--norc", "-eo", "pipefail", "-c", stepRun(block, stepName)],
        {
          cwd: jobName === "publish" ? repoRoot : dir,
          env: {
            ...process.env,
            BASH_ENV: "",
            PATH: `${join(dir, "bin")}:${process.env.PATH}`,
            FAKE_NPM_MODE: mode,
            FAKE_NPM_LOG: log,
            NODE_AUTH_TOKEN: "",
            NPM_TOKEN: block.includes("secrets.NPM_TOKEN") ? token : "",
            RUNNER_TEMP: dir,
            GITHUB_OUTPUT: output,
            GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
          },
          encoding: "utf-8",
        },
      );
      return {
        code: result.status ?? 1,
        output: `${result.stdout}${result.stderr}`,
        calls: readFileSync(log, "utf-8").split("\n").filter(Boolean),
        outputs: readFileSync(output, "utf-8").trim(),
      };
    }
    const publish = (mode: string) => runStep("publish", PUBLISH_STEP, mode);

    it("never shows the token to a package script", () => {
      const { calls } = publish("oidc-fails");
      expect(calls.join("\n")).not.toContain("stage-secret");
      expect(calls.filter((call) => call.startsWith("script saw"))).toEqual([]);
    }, SLOW_MS);

    it("stays red on a network error and stages nothing", () => {
      const { code, calls, outputs } = publish("network");
      expect(code).not.toBe(0);
      expect(calls).toEqual(["publish parser"]);
      expect(outputs).toBe("");
    }, SLOW_MS);

    it("stays red on a 404 that is not from the publish PUT", () => {
      const { code, calls } = publish("view-404");
      expect(code).not.toBe(0);
      expect(calls).toEqual(["publish parser"]);
    }, SLOW_MS);

    it("publishes through OIDC and asks for no staging", () => {
      const { code, calls, outputs } = publish("oidc-ok");
      expect(code).toBe(0);
      expect(calls).toEqual(["publish parser", "publish cli"]);
      expect(outputs).toBe("stage=");
    }, SLOW_MS);

    it("packs both packages after the login 404 and does not publish cli ahead of parser", () => {
      const { code, calls, outputs } = publish("oidc-fails");
      expect(code).toBe(0);
      expect(calls).toEqual(["publish parser", "pack parser", "pack cli"]);
      expect(outputs).toBe("stage=parser cli");
    }, SLOW_MS);

    it("skips a version that npm already has", () => {
      const { code, calls, outputs } = publish("published");
      expect(code).toBe(0);
      expect(calls).toEqual([]);
      expect(outputs).toBe("stage=");
    }, SLOW_MS);

    function pack(...names: string[]): void {
      for (const name of names) writeFileSync(join(dir, "staged", `tasks-md-${name}-1.2.3.tgz`), "");
    }

    it("stages the packed files, parser first, and says to approve parser first", () => {
      pack("cli", "parser");
      const { code, output, calls } = runStep("stage", STAGE_STEP, "oidc-fails");
      expect(code).toBe(0);
      expect(calls).toEqual([
        "stage-publish tasks-md-parser-1.2.3.tgz stage-secret",
        "stage-publish tasks-md-cli-1.2.3.tgz stage-secret",
      ]);
      const summary = readFileSync(join(dir, "summary.md"), "utf-8");
      for (const text of [output, summary]) {
        const approveParser = text.indexOf("approve @tasks-md/parser first");
        const view = text.indexOf("npm view @tasks-md/parser@1.2.3 version");
        const approveCli = text.indexOf("then approve @tasks-md/cli");
        expect(approveParser).toBeGreaterThan(-1);
        expect(view).toBeGreaterThan(approveParser);
        expect(approveCli).toBeGreaterThan(view);
      }
      expect(output).toContain("::warning::");
    }, SLOW_MS);

    it("fails and names the missing secret", () => {
      pack("parser");
      const { code, output, calls } = runStep("stage", STAGE_STEP, "oidc-fails", "");
      expect(code).toBe(1);
      expect(calls).toEqual([]);
      expect(output).toContain("::error::");
      expect(output).toContain("NPM_TOKEN");
    }, SLOW_MS);

    it("fails when the staged publish fails", () => {
      pack("parser");
      expect(runStep("stage", STAGE_STEP, "stage-fails").code).not.toBe(0);
    }, SLOW_MS);
  });

  describe("token isolation", () => {
    it("reads the secret only in a job of its own, behind the npm-stage environment", () => {
      expect(workflow.match(/secrets\.NPM_TOKEN/g)).toHaveLength(1);
      const stage = job(workflow, "stage");
      expect(stage).toContain("secrets.NPM_TOKEN");
      expect(stage).toContain("needs: publish");
      expect(stage).toContain("environment: npm-stage");
      // No repository code and no dependencies run next to the token.
      expect(stage).not.toMatch(/actions\/checkout|npm ci|npm run|npm test/);
      // The OIDC trust rule names no environment.
      expect(job(workflow, "publish")).not.toContain("environment:");
    });

    it("sets --ignore-scripts on every publish command", () => {
      const commands = workflow.split("\n").filter((line) => !line.trim().startsWith("#") && /npm (stage )?publish .*--access/.test(line));
      expect(commands).toHaveLength(2);
      for (const command of commands) expect(command).toContain("--ignore-scripts");
    });
  });
});
