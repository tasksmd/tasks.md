import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  mkdtempSync, mkdirSync, rmSync, existsSync,
  readFileSync, writeFileSync, realpathSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execSync } from "node:child_process";
import { installCommands, installPreCommitHook } from "./install.js";

let tempDir: string;
let commandsDir: string;

function setupCommandSources(dir: string): void {
  const skills = join(dir, "skills");
  mkdirSync(join(skills, "next-task", "references"), { recursive: true });
  writeFileSync(join(skills, "next-task", "SKILL.md"), "# Next task skill\n");
  writeFileSync(join(skills, "next-task", "references", "empty-queue.md"), "# Empty queue\n");
  mkdirSync(join(skills, "task-ops"), { recursive: true });
  writeFileSync(join(skills, "task-ops", "SKILL.md"), "# Task ops skill\n");
  // Not skills: a loose file and a folder without SKILL.md.
  writeFileSync(join(skills, "README.md"), "# Skills\n");
  mkdirSync(join(skills, "notes"), { recursive: true });
}

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "tasks-install-test-"));
  commandsDir = join(tempDir, "source");
  mkdirSync(commandsDir);
  setupCommandSources(commandsDir);
});

afterEach(() => {
  rmSync(tempDir, { recursive: true });
});

describe("installCommands", () => {
  it("installs to detected agent directories", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(join(targetDir, ".claude"), { recursive: true });
    mkdirSync(join(targetDir, ".cursor"), { recursive: true });

    const result = installCommands(targetDir, commandsDir, { all: false });
    expect(result.installed).toContain("claude");
    expect(result.installed).toContain("cursor");
    expect(result.installed).not.toContain("codex");

    expect(existsSync(join(targetDir, ".claude", "skills", "next-task", "SKILL.md"))).toBe(true);
    expect(existsSync(join(targetDir, ".cursor", "skills", "next-task", "SKILL.md"))).toBe(true);
  });

  it("installs all agents with --all flag", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(targetDir);

    const result = installCommands(targetDir, commandsDir, { all: true });
    expect(result.installed).toHaveLength(4);
    expect(result.installed).toContain("claude");
    expect(result.installed).toContain("codex");
    expect(result.installed).toContain("cursor");
    expect(result.installed).toContain("gemini");
  });

  // The destination paths in this test are documented in
  // docs/user-stories/03-agents-work-through-queue.md ("Auto-detect algorithm"
  // table). If you change a destination path in install.ts, update both the
  // test below and the story table — they are the user-facing contract.
  it("pins the AGENT_MAPPINGS install paths for all 4 agents", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(targetDir);

    installCommands(targetDir, commandsDir, { all: true });

    for (const dir of [".claude", ".agents", ".cursor", ".gemini"]) {
      expect(existsSync(join(targetDir, dir, "skills", "next-task", "SKILL.md"))).toBe(true);
      expect(existsSync(join(targetDir, dir, "skills", "task-ops", "SKILL.md"))).toBe(true);
    }
  });

  it("filters to a specific agent", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(join(targetDir, ".claude"), { recursive: true });
    mkdirSync(join(targetDir, ".cursor"), { recursive: true });

    const result = installCommands(targetDir, commandsDir, { agent: "cursor" });
    expect(result.installed).toEqual(["cursor"]);
  });

  it("force-installs a named agent when its dir does not exist", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(targetDir);

    const result = installCommands(targetDir, commandsDir, { agent: "codex" });
    expect(result.installed).toEqual(["codex"]);
    expect(existsSync(join(targetDir, ".agents", "skills", "next-task", "SKILL.md"))).toBe(true);
  });

  it("returns empty when no agents detected and not --all", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(targetDir);

    const result = installCommands(targetDir, commandsDir, { all: false });
    expect(result.installed).toHaveLength(0);
  });

  it("copies whole skill folders, references included, and skips non-skills", () => {
    const targetDir = join(tempDir, "project");
    mkdirSync(targetDir);

    installCommands(targetDir, commandsDir, { all: true });
    const content = readFileSync(
      join(targetDir, ".claude", "skills", "next-task", "SKILL.md"),
      "utf-8"
    );
    expect(content).toBe("# Next task skill\n");
    expect(existsSync(join(targetDir, ".claude", "skills", "next-task", "references", "empty-queue.md"))).toBe(true);
    expect(existsSync(join(targetDir, ".claude", "skills", "README.md"))).toBe(false);
    expect(existsSync(join(targetDir, ".claude", "skills", "notes"))).toBe(false);
  });
});

describe("installPreCommitHook", () => {
  it("creates a new pre-commit hook", () => {
    const targetDir = realpathSync(mkdtempSync(join(tmpdir(), "hook-test-")));
    execSync("git init", { cwd: targetDir, stdio: "pipe" });

    const result = installPreCommitHook(targetDir);
    expect(result.installed).toBe(true);

    const hookPath = join(targetDir, ".git", "hooks", "pre-commit");
    expect(existsSync(hookPath)).toBe(true);
    const content = readFileSync(hookPath, "utf-8");
    expect(content).toContain("tasks-md lint");
    expect(content).toContain("# tasks-lint pre-commit hook");

    rmSync(targetDir, { recursive: true });
  });

  it("prints an install command only when a queue needs linting and tasks-md is missing", () => {
    const options = { cwd: tempDir, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } };
    execSync("git init -q", options);
    installPreCommitHook(tempDir);
    const run = () => execSync(".git/hooks/pre-commit", {
      ...options, env: { ...options.env, PATH: "/usr/bin:/bin" }, stdio: "pipe",
    });
    run();
    writeFileSync(join(tempDir, "TASKS.md"), "# Tasks\n");
    execSync("git add TASKS.md", options);
    expect(run).toThrow(/cargo install .*tasks-md/);
  });

  it("lints staged queues together and preserves spaces in paths", () => {
    const options = { cwd: tempDir, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } };
    execSync("git init -q", options);
    installPreCommitHook(tempDir);
    mkdirSync(join(tempDir, "other team"));
    const queue = "# Tasks\n## P1\n- [ ] Test\n  - **ID**: shared\n";
    writeFileSync(join(tempDir, "TASKS.md"), queue);
    writeFileSync(join(tempDir, "other team", "TASKS.md"), queue);
    execSync("git add TASKS.md 'other team/TASKS.md'", options);
    expect(() => execSync(".git/hooks/pre-commit", { ...options, stdio: "pipe" })).toThrow(/duplicate ID 'shared'/);
    writeFileSync(join(tempDir, "other team", "TASKS.md"), queue.replace("**ID**", "**Blocked by**"));
    execSync("git add 'other team/TASKS.md' && .git/hooks/pre-commit", options);
  });

  it("skips when hook already has tasks-lint marker", () => {
    const targetDir = realpathSync(mkdtempSync(join(tmpdir(), "hook-test-")));
    execSync("git init", { cwd: targetDir, stdio: "pipe" });

    const hookPath = join(targetDir, ".git", "hooks", "pre-commit");
    writeFileSync(hookPath, "#!/bin/bash\n# tasks-lint pre-commit hook\necho existing\n");

    const result = installPreCommitHook(targetDir);
    expect(result.installed).toBe(false);
    expect(result.message).toContain("already");

    rmSync(targetDir, { recursive: true });
  });

  it("appends to existing hook without marker", () => {
    const targetDir = realpathSync(mkdtempSync(join(tmpdir(), "hook-test-")));
    execSync("git init", { cwd: targetDir, stdio: "pipe" });

    const hookPath = join(targetDir, ".git", "hooks", "pre-commit");
    writeFileSync(hookPath, "#!/bin/bash\necho other-hook\n");

    const result = installPreCommitHook(targetDir);
    expect(result.installed).toBe(true);

    const content = readFileSync(hookPath, "utf-8");
    expect(content).toContain("echo other-hook");
    expect(content).toContain("tasks-md lint");

    rmSync(targetDir, { recursive: true });
  });

  it("returns error when not a git repo", () => {
    const targetDir = mkdtempSync(join(tmpdir(), "no-git-"));

    const result = installPreCommitHook(targetDir);
    expect(result.installed).toBe(false);
    expect(result.message).toContain("Not a git");

    rmSync(targetDir, { recursive: true });
  });
});
