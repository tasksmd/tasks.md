import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const CLI = join(import.meta.dirname, "..", "dist", "cli.js");

function lint(content: string, filename = "TASKS.md") {
  const dir = mkdtempSync(join(tmpdir(), "tasks-lint-test-"));
  const file = join(dir, filename);
  writeFileSync(file, content);
  try {
    const result = spawnSync("node", [CLI, file], { encoding: "utf-8" });
    return {
      exitCode: result.status ?? 1,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function lintMultiple(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "tasks-lint-test-"));
  const paths: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    const file = join(dir, name);
    writeFileSync(file, content);
    paths.push(file);
  }
  try {
    const result = spawnSync("node", [CLI, ...paths], { encoding: "utf-8" });
    return {
      exitCode: result.status ?? 1,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

describe("tasks-lint", () => {
  describe("valid files", () => {
    it("passes a minimal valid file", () => {
      const result = lint("# Tasks\n\n## P1\n\n- [ ] Do something\n");
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toMatch(/0 error/);
    });

    it("passes a file with all priority levels", () => {
      const result = lint(
        "# Tasks\n\n## P0\n\n- [ ] Critical\n\n## P1\n\n- [ ] High\n\n## P2\n\n- [ ] Medium\n\n## P3\n\n- [ ] Low\n"
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with metadata", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P0",
          "",
          "- [ ] Fix auth crash",
          "  - **ID**: auth-fix",
          "  - **Tags**: backend, auth",
          "  - **Details**: JWT refresh returns 500",
          "  - **Files**: `src/auth.ts`, `src/middleware.ts`",
          "  - **Acceptance**: Tests pass",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with subtasks", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Refactor module",
          "  - **ID**: refactor",
          "  - [ ] Extract logic",
          "  - [ ] Add tests",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with valid blocker references", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P0",
          "",
          "- [ ] Set up DB",
          "  - **ID**: setup-db",
          "",
          "## P1",
          "",
          "- [ ] Build API",
          "  - **Blocked by**: setup-db",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes an empty task queue", () => {
      const result = lint("# Tasks\n\n## P1\n");
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with claimed tasks", () => {
      const result = lint(
        "# Tasks\n\n## P1\n\n- [ ] Do work (@cascade)\n"
      );
      expect(result.exitCode).toBe(0);
    });
  });

  describe("structural errors", () => {
    it("fails when first line is not # Tasks", () => {
      const result = lint("# TODO\n\n## P1\n\n- [ ] Something\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/first line must be '# Tasks'/);
    });

    it("fails on empty file", () => {
      const result = lint("");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/first line must be '# Tasks'/);
    });

    it("fails on task before any priority heading", () => {
      const result = lint("# Tasks\n\n- [ ] Orphan task\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/task found before any priority heading/);
    });

    it("fails on non-checkbox list item under priority", () => {
      const result = lint("# Tasks\n\n## P1\n\n- Something without checkbox\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/must use checkbox format/);
    });

    it("fails on completed (checked) tasks", () => {
      const result = lint("# Tasks\n\n## P1\n\n- [x] Done task\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/completed task should be removed/);
    });

    it("fails on a bare metadata field without the list dash", () => {
      const result = lint("# Tasks\n\n## P1\n\n- [ ] Task\n  **ID**: task-a\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/TASKS.md:6: metadata field must be a list item/);
    });

    it("adds the list dash to bare metadata fields in fix mode", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-test-"));
      const file = join(dir, "TASKS.md");
      writeFileSync(file, "# Tasks\n\n## P1\n\n- [ ] Task\n  **ID**: task-a\n  **Details**: more\n");
      try {
        const result = spawnSync("node", [CLI, "--fix", file], { encoding: "utf-8" });
        expect(result.status).toBe(0);
        expect(readFileSync(file, "utf-8")).toBe("# Tasks\n\n## P1\n\n- [ ] Task\n  - **ID**: task-a\n  - **Details**: more\n");
      } finally {
        rmSync(dir, { recursive: true });
      }
    });

    it("fails when one task repeats a field (a lost task line)", () => {
      const result = lint(
        "# Tasks\n\n## P1\n\n- [ ] First\n  - **ID**: first\n\n  - **ID**: second\n  - **Tags**: x\n"
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/TASKS.md:8: duplicate \*\*ID\*\* field in one task \(first at line 6\)/);
    });

    it("does not count nested bullets as repeated task fields", () => {
      const result = lint(
        "# Tasks\n\n## P1\n\n- [ ] First\n  - **Details**: a\n    - **Note**: one\n    - **Note**: two\n"
      );
      expect(result.exitCode).toBe(0);
    });
  });

  describe("priority errors", () => {
    it("fails on out-of-order priorities", () => {
      const result = lint(
        "# Tasks\n\n## P2\n\n- [ ] Medium\n\n## P1\n\n- [ ] High\n"
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/out of order/);
    });

    it("fails on invalid priority P4+", () => {
      const result = lint("# Tasks\n\n## P5\n\n- [ ] Something\n");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/invalid priority heading/);
    });
  });

  describe("ID validation", () => {
    it("fails on non-kebab-case ID", () => {
      const result = lint(
        "# Tasks\n\n## P1\n\n- [ ] Fix bug\n  - **ID**: Fix_Bug\n"
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/must be kebab-case/);
    });

    it("fails on duplicate IDs within a file", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] First",
          "  - **ID**: my-task",
          "",
          "- [ ] Second",
          "  - **ID**: my-task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/duplicate ID/);
    });
  });

  describe("blocker validation", () => {
    it("fails on unknown blocker reference", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Build thing",
          "  - **Blocked by**: nonexistent-task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/unknown ID 'nonexistent-task'/);
    });
  });

  describe("**Blocked** reason validation", () => {
    it("passes a task blocked with a real reason", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Post release notes in Slack",
          "  - **ID**: slack-release",
          "  - **Blocked**: needs-user-approval — posting publicly as the user requires explicit approval",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("fails on an empty **Blocked** line", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Blocked**:",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Blocked\*\* must have a non-empty reason/);
    });

    it("fails on a whitespace-only **Blocked** line", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Blocked**:    ",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Blocked\*\* must have a non-empty reason/);
    });

    it("fails on a **Blocked** reason that says DELIVERED", () => {
      const result = lint(
        ["# Tasks", "", "## P1", "", "- [ ] Ship release", "  - **Blocked**: DELIVERED in PR 12, awaiting cleanup", ""].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/reason says DELIVERED/);
    });

    it("allows **Blocked** and **Blocked by** on the same task", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P0",
          "",
          "- [ ] Prepare release",
          "  - **ID**: prepare-release",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Blocked by**: prepare-release",
          "  - **Blocked**: needs-credentials — prod deploy token not yet provisioned",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });
  });

  describe("**Research** and **Last-enriched** validation", () => {
    it("passes a task with research notes and a valid ISO date", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Post release in Slack",
          "  - **ID**: slack-release",
          "  - **Blocked**: needs-user-approval — posting publicly as the user",
          "  - **Research**: Drafted announcement text; recipients = #eng-announcements.",
          "  - **Last-enriched**: 2026-04-20",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("supports multiline **Research** values", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Post release in Slack",
          "  - **Research**: 2026-04-20 — draft",
          "    First line of the draft.",
          "    Second line with context from git log.",
          "  - **Last-enriched**: 2026-04-20",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("fails on an empty **Research** line", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Research**:",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Research\*\* must have a non-empty value/);
    });

    it("fails on a whitespace-only **Research** line", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Research**:    ",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Research\*\* must have a non-empty value/);
    });

    it("fails on an empty **Last-enriched** line", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Last-enriched**:",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Last-enriched\*\* must be an ISO date/);
    });

    it("fails when **Last-enriched** is not an ISO date", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Ship release",
          "  - **Last-enriched**: yesterday",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/\*\*Last-enriched\*\* must be an ISO date \(YYYY-MM-DD\), got 'yesterday'/);
    });

    it("accepts an enriched, blocked task that keeps the block intact", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P0",
          "",
          "- [ ] Prepare release",
          "  - **ID**: prepare-release",
          "",
          "## P1",
          "",
          "- [ ] Ship release to production",
          "  - **ID**: ship-prod",
          "  - **Blocked by**: prepare-release",
          "  - **Blocked**: needs-credentials — prod deploy token not yet provisioned",
          "  - **Research**: 2026-04-20 — consumer sketch and rollout steps drafted.",
          "  - **Last-enriched**: 2026-04-20",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });
  });

  describe("cross-file validation", () => {
    it("detects duplicate IDs across files", () => {
      const result = lintMultiple({
        "a.md": "# Tasks\n\n## P1\n\n- [ ] Task A\n  - **ID**: shared-id\n",
        "b.md": "# Tasks\n\n## P1\n\n- [ ] Task B\n  - **ID**: shared-id\n",
      });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/duplicate ID/);
    });

    it("resolves blockers across files", () => {
      const result = lintMultiple({
        "a.md": "# Tasks\n\n## P0\n\n- [ ] Setup\n  - **ID**: setup\n",
        "b.md":
          "# Tasks\n\n## P1\n\n- [ ] Build\n  - **Blocked by**: setup\n",
      });
      expect(result.exitCode).toBe(0);
    });
  });

  describe("policy validation", () => {
    it("passes a file with valid file-level policy", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "<!-- policy: Always run tests. -->",
          "",
          "## P1",
          "",
          "- [ ] Do something",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with valid section-level policy", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "<!-- policy: P1 tasks need a ticket. -->",
          "",
          "- [ ] Add feature",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("passes a file with multiple policies in one comment", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "<!-- policy: Rule one.",
          "     policy: Rule two. -->",
          "",
          "## P1",
          "",
          "- [ ] Task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });

    it("fails on policy directive outside HTML comment", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "policy: This is not in a comment.",
          "",
          "## P1",
          "",
          "- [ ] Task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/policy directive found outside HTML comment/);
    });

    it("fails on empty policy directive", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "<!-- policy: -->",
          "",
          "## P1",
          "",
          "- [ ] Task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/empty text/);
    });

    it("fails on unclosed HTML comment", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "<!-- policy: This comment never closes",
          "",
          "## P1",
          "",
          "- [ ] Task",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toMatch(/unclosed HTML comment/);
    });

    it("does not flag policy text in task metadata", () => {
      const result = lint(
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [ ] Update policy: documentation",
          "  - **Details**: The policy: prefix in metadata is fine.",
          "",
        ].join("\n")
      );
      expect(result.exitCode).toBe(0);
    });
  });

  describe("CLI behavior", () => {
    it("exits 2 with no arguments", () => {
      const result = spawnSync("node", [CLI], { encoding: "utf-8" });
      expect(result.status).toBe(2);
    });

    it("exits 2 for nonexistent file", () => {
      const result = spawnSync("node", [CLI, "/tmp/nonexistent-tasks-file.md"], {
        encoding: "utf-8",
      });
      expect(result.status).toBe(2);
    });

    it("can lint a directory of files", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-dir-"));
      writeFileSync(
        join(dir, "a.md"),
        "# Tasks\n\n## P1\n\n- [ ] Task A\n"
      );
      writeFileSync(
        join(dir, "b.md"),
        "# Tasks\n\n## P1\n\n- [ ] Task B\n"
      );
      try {
        const result = spawnSync("node", [CLI, dir], { encoding: "utf-8" });
        expect(result.stdout).toMatch(/2 file/);
      } finally {
        rmSync(dir, { recursive: true });
      }
    });

    it("recursively lints nested TASKS.md files in directory targets", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-dir-"));
      const nested = join(dir, "packages", "app");
      mkdirSync(nested, { recursive: true });
      writeFileSync(
        join(nested, "TASKS.md"),
        "# Tasks\n\n## P1\n\n- [ ] Nested task\n"
      );
      writeFileSync(
        join(nested, "README.md"),
        "This nested package README is not a task queue.\n"
      );
      try {
        const result = spawnSync("node", [CLI, dir], { encoding: "utf-8" });
        expect(result.status).toBe(0);
        expect(result.stdout).toMatch(/1 file/);
      } finally {
        rmSync(dir, { recursive: true });
      }
    });

    // Mirror of the `examples/` directory layout: a top-level `README.md`
    // index next to a fleet of valid `TASKS.md`-shaped fixtures. Without
    // the README skip, `tasks-lint examples/` would discover and try to
    // validate the README as a task queue and fail on the missing
    // `# Tasks` header. This test pins that contract — `README.md`,
    // `LICENSE.md`, `CHANGELOG.md`, and `CONTRIBUTING.md` are all
    // recognized documentation filenames that the linter must skip.
    it("skips README.md and other doc filenames at the top level of a directory target", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-doc-skip-"));
      writeFileSync(
        join(dir, "README.md"),
        "# Examples\n\nThis index is not a task queue.\n"
      );
      writeFileSync(
        join(dir, "LICENSE.md"),
        "MIT License\n\nCopyright (c) 2026...\n"
      );
      writeFileSync(
        join(dir, "CHANGELOG.md"),
        "# Changelog\n\n## v0.1\n\n- initial release\n"
      );
      writeFileSync(
        join(dir, "CONTRIBUTING.md"),
        "# Contributing\n\nSee the README first.\n"
      );
      writeFileSync(
        join(dir, "valid-fixture.md"),
        "# Tasks\n\n## P1\n\n- [ ] Valid task\n"
      );
      try {
        const result = spawnSync("node", [CLI, dir], { encoding: "utf-8" });
        expect(result.status, result.stderr).toBe(0);
        // Only `valid-fixture.md` should be linted — the four doc files
        // are skipped by name.
        expect(result.stdout).toMatch(/1 file/);
        expect(result.stderr).not.toMatch(/README\.md/);
        expect(result.stderr).not.toMatch(/LICENSE\.md/);
        expect(result.stderr).not.toMatch(/CHANGELOG\.md/);
        expect(result.stderr).not.toMatch(/CONTRIBUTING\.md/);
      } finally {
        rmSync(dir, { recursive: true });
      }
    });

    it("fix removes completed tasks with metadata without reporting orphaned metadata", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-fix-"));
      const file = join(dir, "TASKS.md");
      writeFileSync(
        file,
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [x] Done",
          "  - **ID**: done",
          "  - **Details**: old context",
          "",
          "- [ ] Next",
          "",
        ].join("\n")
      );
      try {
        const result = spawnSync("node", [CLI, "--fix", file], { encoding: "utf-8" });
        expect(result.status).toBe(0);
        expect(result.stderr).not.toMatch(/orphaned metadata/);
        expect(result.stdout).toMatch(/fixed 1 issue/);
        expect(readFileSync(file, "utf-8")).not.toContain("[x] Done");
      } finally {
        rmSync(dir, { recursive: true });
      }
    });

    it("fix exits nonzero when validation errors remain after removals", () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-lint-fix-"));
      const file = join(dir, "TASKS.md");
      writeFileSync(
        file,
        [
          "# Tasks",
          "",
          "## P1",
          "",
          "- [x] Done",
          "  - **ID**: done",
          "",
          "- [ ] Still invalid",
          "  - **ID**: Not Kebab",
          "",
        ].join("\n")
      );
      try {
        const result = spawnSync("node", [CLI, "--fix", file], { encoding: "utf-8" });
        expect(result.status).toBe(1);
        expect(result.stderr).toMatch(/must be kebab-case/);
        expect(result.stderr).toMatch(/TASKS\.md:6: ID 'Not Kebab'/);
        expect(result.stderr).not.toMatch(/orphaned metadata/);
        expect(result.stdout).toMatch(/fixed 1 issue\(s\), 1 remaining error/);
      } finally {
        rmSync(dir, { recursive: true });
      }
    });
  });
});

// ── Lint-of-the-linter: every reportError message must name the fix ──
//
// The linter only earns its keep when an error message tells the reader what
// to do, not just what is wrong. This test enforces the rule by scanning the
// `lint.ts` source for every `reportError(...)` call, extracting the message
// argument, and asserting it contains at least one actionability marker:
//
//   ; <imperative>          — semicolon-separated continuation that names a fix
//   → <fix>                 — arrow continuation
//   one of `must` / `should` / `use` keywords (case-insensitive)
//
// New `reportError(...)` calls added in the future automatically inherit the
// rule — if the message doesn't name a fix, this test fails CI and forces the
// author to extend the message before merging.
describe("lint actionable error messages", () => {
  const sourcePath = join(import.meta.dirname, "lint.ts");
  const source = readFileSync(sourcePath, "utf-8");

  // Match every `reportError(<file>, <line>, <message>)` call. The first two
  // arguments are skipped non-greedily to keep the regex simple — they're
  // typically `filePath, lineNum` or `ref.file, ref.line`. The third argument
  // is the message; it can be a backtick template literal (with interpolation),
  // a double-quoted string, or a single-quoted string. We capture the literal
  // text between matching delimiters; interpolation expressions inside backticks
  // are captured verbatim, which is fine because we're checking that the static
  // portion contains the actionability keyword.
  const REPORT_ERROR_PATTERN =
    /reportError\s*\(\s*[^,]+,\s*[^,]+,\s*([`"'])([\s\S]*?)\1\s*\)/g;

  // Sanity check — if the regex stops matching, refactor the test before
  // weakening the contract elsewhere. The current source has 18 calls
  // (one definition + 17 usages); we expect at least 15 so a refactor that
  // drops a few calls still leaves enough coverage to catch drift.
  it("scans lint.ts for at least 15 reportError messages", () => {
    const matches = [...source.matchAll(REPORT_ERROR_PATTERN)];
    expect(matches.length).toBeGreaterThanOrEqual(15);
  });

  it("every reportError message names the fix", () => {
    const ACTIONABLE_PATTERN = /(;\s|→\s|\b(?:must|should|use)\b)/i;

    const failures: string[] = [];
    for (const match of source.matchAll(REPORT_ERROR_PATTERN)) {
      const message = match[2];
      if (!ACTIONABLE_PATTERN.test(message)) {
        failures.push(message);
      }
    }

    expect(
      failures,
      `${failures.length} reportError message(s) do not name the fix.\n` +
        `Each message must contain a '; <imperative>' continuation, '→ <fix>' continuation, ` +
        `or one of the keywords 'must', 'should', 'use'.\nFailing messages:\n` +
        failures.map((m) => `  - "${m}"`).join("\n")
    ).toEqual([]);
  });
});

describe("one task source per repo", () => {
  const TASKS = "# Tasks\n\n## P1\n\n- [ ] Do a thing\n  - **ID**: do-a-thing\n";

  function lintRepo(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), "tasks-lint-source-"));
    for (const [name, content] of Object.entries(files)) {
      const file = join(dir, name);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, content);
    }
    try {
      const result = spawnSync("node", [CLI, join(dir, "TASKS.md")], { encoding: "utf-8" });
      return { exitCode: result.status ?? 1, stderr: result.stderr };
    } finally {
      rmSync(dir, { recursive: true });
    }
  }

  it("passes a TASKS.md queue with no backend declaration", () => {
    expect(lintRepo({ "TASKS.md": TASKS }).exitCode).toBe(0);
  });

  it("fails when Agentfile.yaml declares github-issues and TASKS.md has tasks", () => {
    const r = lintRepo({ "TASKS.md": TASKS, "Agentfile.yaml": "task_backend: github-issues\n" });
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/declares task_backend: github-issues, but TASKS.md still holds 1 task/);
  });

  it("fails when .agents/tasks.config.yaml declares jira and TASKS.md has tasks", () => {
    const r = lintRepo({ "TASKS.md": TASKS, ".agents/tasks.config.yaml": "task_backend: jira\njira_project: PROJ\n" });
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/task_backend: jira/);
  });

  it("passes an empty TASKS.md in a github-issues repo", () => {
    const r = lintRepo({ "TASKS.md": "# Tasks\n", "Agentfile.yaml": "task_backend: github-issues\n" });
    expect(r.exitCode).toBe(0);
  });

  it("fails when two declarations disagree", () => {
    const r = lintRepo({
      "TASKS.md": "# Tasks\n",
      "Agentfile.yaml": "task_backend: github-issues\n",
      ".tasksmd.json": JSON.stringify({ backend: "git-native" }),
    });
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/Conflicting task backend declarations/);
  });

  it("passes a git-native repo whose TASKS.md is a generated snapshot", () => {
    const r = lintRepo({ "TASKS.md": TASKS, ".tasksmd.json": JSON.stringify({ backend: "git-native" }) });
    expect(r.exitCode).toBe(0);
  });
});
