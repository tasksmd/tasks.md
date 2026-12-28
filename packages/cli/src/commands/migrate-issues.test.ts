import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runMigrateToIssues, type GhRunner } from "./migrate-issues.js";

const SAMPLE = `# Tasks

## P0

- [ ] Urgent fix
  - **ID**: urgent-fix
  - **Hypothesis**: crash rate drops from 3% to 0%.

## P2

- [ ] Already filed
  - **ID**: already-filed

- [ ] Mentions SecretCorp
  - **ID**: secret
`;

let dir: string;
let calls: string[][];

function fakeGh(open: { number: number; title: string }[]): GhRunner {
  let next = 100;
  return (args) => {
    calls.push(args);
    if (args[0] === "issue" && args[1] === "list") return JSON.stringify(open);
    if (args[0] === "issue" && args[1] === "create") return `https://github.com/o/r/issues/${next++}`;
    return "";
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasksmd-migrate-issues-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "TASKS.md"), SAMPLE);
  calls = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runMigrateToIssues", () => {
  it("dry-run plans one issue per task and creates nothing", async () => {
    const result = await runMigrateToIssues(dir, { gh: fakeGh([{ number: 7, title: "already  FILED" }]) });
    expect(result.applied).toBe(false);
    expect(result.found).toBe(3);
    expect(result.duplicates).toBe(1);
    expect(result.issues[0]).toMatchObject({
      title: "Urgent fix",
      labels: ["tasks.md", "priority/P0"],
      body: "- **ID**: urgent-fix\n- **Hypothesis**: crash rate drops from 3% to 0%.",
      action: "create",
    });
    expect(result.issues[1]).toMatchObject({ action: "duplicate", duplicateOf: 7 });
    expect(calls.some((c) => c[1] === "create")).toBe(false);
  });

  it("a failing guard blocks that issue", async () => {
    const result = await runMigrateToIssues(dir, { gh: fakeGh([]), guard: "! grep -qi secretcorp" });
    expect(result.blocked).toBe(1);
    expect(result.issues.find((i) => i.id === "secret")?.action).toBe("blocked");
  });

  it("a second stdin read misses a title after grep consumes the issue", async () => {
    const result = await runMigrateToIssues(dir, {
      gh: fakeGh([]),
      guard: '! grep -q "crash rate" && test "$(head -n 1)" != "Already filed"',
    });
    expect(result.issues.find((i) => i.id === "already-filed")?.action).toBe("create");
  });

  it("checks both body and title when the guard saves stdin once", async () => {
    const result = await runMigrateToIssues(dir, {
      gh: fakeGh([]),
      guard: `issue=$(cat) || exit 1
        ! printf "%s\\n" "$issue" | grep -q "crash rate" &&
        test "$(printf "%s\\n" "$issue" | head -n 1)" != "Already filed"`,
    });
    expect(result.issues.map(({ id, action }) => [id, action])).toEqual([
      ["urgent-fix", "blocked"],
      ["already-filed", "blocked"],
      ["secret", "create"],
    ]);
  });

  it("apply creates labels then issues, skipping duplicates and blocked ones", async () => {
    const result = await runMigrateToIssues(dir, {
      apply: true,
      repo: "o/r",
      gh: fakeGh([{ number: 7, title: "Already filed" }]),
      guard: "! grep -qi secretcorp",
    });
    expect(result.created).toBe(1);
    const creates = calls.filter((c) => c[0] === "issue" && c[1] === "create");
    expect(creates).toHaveLength(1);
    expect(creates[0]).toEqual(expect.arrayContaining(["--repo", "o/r", "--title", "Urgent fix", "--label", "priority/P0"]));
    expect(calls.filter((c) => c[0] === "label").map((c) => c[2]).sort()).toEqual(["priority/P0", "tasks.md"]);
    expect(result.issues[0].url).toBe("https://github.com/o/r/issues/100");
  });
});
