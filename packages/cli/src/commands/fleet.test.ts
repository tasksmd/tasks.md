import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGitNativeBackend } from "../backend/git-native.js";
import { formatDoctorReport, runDoctor, runFleetInit, runFleetStats } from "./fleet.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasksmd-fleet-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runFleetInit", () => {
  it("writes config, lefthook, and the projection workflow on a fresh repo", () => {
    const result = runFleetInit(dir);
    expect(existsSync(join(dir, ".tasksmd.json"))).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, ".tasksmd.json"), "utf-8")).backend).toBe("git-native");
    expect(readFileSync(join(dir, "lefthook.yml"), "utf-8")).toContain("tasks-md lint {staged_files}");
    expect(existsSync(join(dir, ".github", "workflows", "tasks-snapshot.yml"))).toBe(true);
    expect(result.wrote.length).toBeGreaterThan(0);
    // Ruleset guidance is delegated to existing tools, not a bespoke manager.
    expect(result.lines.join("\n")).toMatch(/gh api|Terraform|Probot/);
  });

  it("prints the install command when the fleet hook cannot find tasks-md", () => {
    runFleetInit(dir);
    const yaml = readFileSync(join(dir, "lefthook.yml"), "utf8");
    const command = yaml.match(/run: (.*\{staged_files\}.*)/)![1];
    const result = spawnSync("/bin/sh", ["-c", command.replace("{staged_files}", "TASKS.md")], {
      cwd: dir, env: { PATH: dir }, encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("cargo install --locked --git https://github.com/tasksmd/tasks.md tasks-md");
  });

  it("is idempotent — a second run clobbers nothing", () => {
    runFleetInit(dir);
    const second = runFleetInit(dir);
    expect(second.wrote).toEqual([]);
    expect(second.skipped.length).toBeGreaterThan(0);
  });

  it("does not clobber an existing .tasksmd.json", () => {
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "tasks-md" }));
    runFleetInit(dir);
    expect(JSON.parse(readFileSync(join(dir, ".tasksmd.json"), "utf-8")).backend).toBe("tasks-md");
  });
});

describe("runDoctor", () => {
  it("reports ok after fleet init", async () => {
    runFleetInit(dir);
    const report = await runDoctor(dir);
    expect(report.ok).toBe(true);
    const names = report.checks.map((c) => c.name);
    expect(names).toContain("backend config");
    expect(names).toContain("lefthook");
    expect(names).toContain("projection workflow");
  });

  it("gives every warn and fail line a fix command", async () => {
    const reports = [await runDoctor(dir)];
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "git-native" }));
    reports.push(await runDoctor(dir));
    const problems = reports.flatMap((r) => r.checks).flatMap((c) => (c.level === "ok" ? [] : [c]));
    expect(problems.length).toBeGreaterThan(2);
    for (const check of problems) expect(check.fix, check.name).toMatch(/\S/);
  });

  it("prints the fix under each warn and fail line", async () => {
    const text = formatDoctorReport(await runDoctor(dir));
    expect(text).toMatch(/⚠ agent commands: .*\n {2}fix: tasks install/);
    expect(text).not.toMatch(/✓ backend config: .*\n {2}fix:/);
  });

  it("warns (not fails) on an uninitialized repo", async () => {
    const report = await runDoctor(dir);
    expect(report.ok).toBe(true); // warnings only, no hard failures
    expect(report.checks.some((c) => c.level === "warn")).toBe(true);
  });
});

describe("runFleetStats", () => {
  it("reports no contention when each task is claimed once", async () => {
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "git-native" }));
    const backend = createGitNativeBackend(dir);
    await backend.create({ title: "Task A", priority: "P1" });
    await backend.create({ title: "Task B", priority: "P1" });
    await backend.claim("task-a", { actorId: "@alice" });
    await backend.claim("task-b", { actorId: "@bob" });

    const report = runFleetStats(dir);
    expect(report.contentionRatio).toBe(0);
    expect(report.tripwireCrossed).toBe(false);
    expect(report.lines.join("\n")).toContain("0 open · 2 claimed");
  }, 30_000);

  it("counts a released-then-reclaimed task as contention", async () => {
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "git-native" }));
    const backend = createGitNativeBackend(dir);
    await backend.create({ title: "Hot task", priority: "P0" });
    await backend.claim("hot-task", { actorId: "@alice" });
    await backend.release("hot-task", { actorId: "@alice" });
    await backend.claim("hot-task", { actorId: "@bob" }); // 2nd claim → reclaim

    const report = runFleetStats(dir);
    expect(report.contentionRatio).toBe(1); // 1 reclaimed / 1 ever-claimed
    expect(report.tripwireCrossed).toBe(true);
    expect(report.lines.join("\n")).toMatch(/Phase 4 .* is now justified/);
  });

  it("requires the git-native backend", () => {
    const report = runFleetStats(dir); // no .tasksmd.json → file backend
    expect(report.lines.join("\n")).toMatch(/requires the git-native backend/);
  });
});

// The claim-check runs on `pull_request` (untrusted PR head), so it must run the
// TRUSTED published cli, never build the PR's own cli — a build-local claim-check
// lets a malicious PR rewrite check-push to always pass and bypass itself. This
// guard fails if anyone reintroduces build-local. See the threat model.
describe("claim-check never builds the untrusted PR's cli", () => {
  const assertTrustedCli = (yaml: string, label: string) => {
    // Never run the LOCAL workspace build — on pull_request that is the PR's own
    // untrusted code. Must invoke the published @tasks-md/cli (npx for consumer
    // repos, or a temp-installed copy on the cli's own repo) + pin public npm.
    expect(yaml, `${label}: must NOT run the local workspace cli`).not.toContain(
      "packages/cli/dist/cli.js",
    );
    expect(yaml, `${label}: must invoke the published @tasks-md/cli`).toContain("@tasks-md/cli");
    expect(yaml, `${label}: must pin public npm`).toContain(
      "npm_config_registry: https://registry.npmjs.org",
    );
  };

  it("the generated template is trusted-cli + registry-pinned", () => {
    runFleetInit(dir);
    const generated = readFileSync(
      join(dir, ".github", "workflows", "tasks-claim-check.yml"),
      "utf-8",
    );
    assertTrustedCli(generated, "fleet-init template");
  });

  it("the live dogfood workflow is trusted-cli + registry-pinned", () => {
    const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
    const live = readFileSync(
      join(repoRoot, ".github", "workflows", "tasks-claim-check.yml"),
      "utf-8",
    );
    assertTrustedCli(live, "live workflow");
  });
});
