import { describe, it, expect } from "vitest";
import { runLint } from "./cli.test-utils.js";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
function lintWithFlags(content: string, flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "tasks-lint-rule9-"));
  const file = join(dir, "TASKS.md");
  writeFileSync(file, content);
  try {
    const result = runLint(...flags, file);
    return {
      exitCode: result.status ?? 1,
      stdout: result.stdout,
      stderr: result.stderr,
      dir,
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function lintWithAllowlist(content: string, allowlistLines: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "tasks-lint-rule9-"));
  const file = join(dir, "TASKS.md");
  const allow = join(dir, ".prereg-allowlist");
  writeFileSync(file, content);
  writeFileSync(allow, allowlistLines.join("\n"));
  try {
    const result = runLint("--require-prereg", `--prereg-allowlist=${allow}`, file);
    return {
      exitCode: result.status ?? 1,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const COMPLETE_BLOCK = [
  "- [ ] Fix auth crash",
  "  - **ID**: auth-fix",
  "  - **Hypothesis**: JWT refresh leaks 12% of sessions; aligning clock skew window to ±60s fixes it",
  "  - **Success**: refresh leak rate < 1%",
  "  - **Pivot**: refresh leak rate > 5% after fix",
  "  - **Measurement**: `pnpm run metric:refresh-leak-rate`",
  "  - **Anchor**: vision.md § 9",
].join("\n");

const MISSING_PIVOT_BLOCK = [
  "- [ ] Add metrics endpoint",
  "  - **ID**: metrics-endpoint",
  "  - **Hypothesis**: surfacing /metrics raises dashboard hit rate by 20%",
  "  - **Success**: dashboard hit rate > 50%",
  "  - **Measurement**: `curl /metrics | wc -l`",
  "  - **Anchor**: vision.md § 9",
].join("\n");

const ACCEPTANCE_BLOCK = [
  "- [ ] Refactor legacy module",
  "  - **ID**: refactor-legacy",
  "  - **Hypothesis**: extracting auth client reduces cyclomatic complexity",
  "  - **Acceptance**: All existing tests pass; complexity score drops",
  "  - **Pivot**: complexity drops by less than 5 points",
  "  - **Measurement**: `pnpm run check:complexity`",
  "  - **Anchor**: rule #12",
].join("\n");

function withWrapper(...blocks: string[]): string {
  return ["# Tasks", "", "## P0", "", ...blocks.map((b) => b + "\n"), ""].join("\n");
}

describe("rule 9 file fixtures", () => {
  it("returns empty when file has no task IDs", () => {
    expect(lintWithFlags(withWrapper("- [ ] No ID task"), ["--require-prereg"]).stdout).toContain("scanned 0");
  });

  it("identifies missing fields by name", () => {
    const mixed = withWrapper(COMPLETE_BLOCK, MISSING_PIVOT_BLOCK);
    const result = lintWithFlags(mixed, ["--require-prereg"]);
    expect(result.stderr).toContain("task 'metrics-endpoint' missing Pivot");
    expect(result.stdout).toContain("clean=1, grandfathered=0, blocking=1");
  });

  it("treats **Acceptance** as equivalent to **Success**", () => {
    expect(lintWithFlags(withWrapper(ACCEPTANCE_BLOCK), ["--require-prereg"]).exitCode).toBe(0);
  });

  it("parses one ID per line and ignores blanks and comments", () => {
    const result = lintWithAllowlist(withWrapper(MISSING_PIVOT_BLOCK), [
      "# grandfathered tasks", "auth-fix", "", "metrics-endpoint  # legacy", "  # comment only",
    ]);
    expect(result.stdout).toContain("grandfathered=1, blocking=0");
  });
});

describe("CLI integration", () => {
  it("reports all three quality warnings without blocking", () => {
    const block = COMPLETE_BLOCK.replace(/`[^`]+`/, "run tests").replace("> 5% after fix", "< 1%");
    const result = lintWithFlags(withWrapper(block), ["--require-prereg"]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/WARN: .*Measurement has no .*Pivot repeats .*Anchor names no/);
  });
  it("does NOT enforce rule-#9 fields by default", () => {
    const result = lintWithFlags(withWrapper(MISSING_PIVOT_BLOCK), []);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toMatch(/rule-#9/);
  });

  it("blocks when --require-prereg is set and a field is missing", () => {
    const result = lintWithFlags(withWrapper(MISSING_PIVOT_BLOCK), ["--require-prereg"]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(/rule-#9 task 'metrics-endpoint' missing Pivot/);
    expect(result.stdout).toMatch(/blocking=1/);
  });

  it("passes when --require-prereg is set and all blocks are complete", () => {
    const result = lintWithFlags(withWrapper(COMPLETE_BLOCK), ["--require-prereg"]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/clean=1/);
    expect(result.stdout).toMatch(/blocking=0/);
  });

  it("grandfathers an ID via --prereg-allowlist", () => {
    const result = lintWithAllowlist(withWrapper(MISSING_PIVOT_BLOCK), [
      "metrics-endpoint",
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/grandfathered=1/);
    expect(result.stdout).toMatch(/blocking=0/);
  });

  it("reports remaining backfill debt in the summary line", () => {
    const result = lintWithAllowlist(
      withWrapper(COMPLETE_BLOCK, MISSING_PIVOT_BLOCK),
      ["metrics-endpoint"],
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/scanned 2 block\(s\)/);
    expect(result.stdout).toMatch(/clean=1/);
    expect(result.stdout).toMatch(/grandfathered=1/);
  });

  it("lists each missing field by name in the error message", () => {
    const sparse = [
      "- [ ] Sparse task",
      "  - **ID**: sparse-task",
    ].join("\n");
    const result = lintWithFlags(withWrapper(sparse), ["--require-prereg"]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /sparse-task' missing Hypothesis, Success\/Acceptance, Pivot, Measurement, Anchor/,
    );
  });
});

describe("quality warnings", () => {
  const good = COMPLETE_BLOCK.replace("vision.md § 9", "Luo et al. 2014");
  it.each(["Luo et al. 2014", "https://example.com/paper", "doi 10.1145/2635868"])(
    "accepts a primary source %s",
    (source) => {
      const block = good.replace("Luo et al. 2014", source);
      expect(lintWithFlags(withWrapper(block), ["--require-prereg"]).stderr).toBe("");
    },
  );
});
