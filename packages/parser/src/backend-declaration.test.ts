import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readBackendDeclarations, resolveDeclaredBackend } from "./backend-declaration.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasksmd-decl-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("backend declarations", () => {
  it("defaults to the tasks-md file", () => {
    expect(resolveDeclaredBackend(dir)).toMatchObject({ backend: "tasks-md", source: "default" });
  });

  it("reads Agentfile.yaml first, ignoring nested keys and comments", () => {
    writeFileSync(
      join(dir, "Agentfile.yaml"),
      "mcp:\n  - github\n  task_backend: nested-ignored\ntask_backend: github-issues # one source\nrepo: \"o/r\"\n",
    );
    expect(resolveDeclaredBackend(dir)).toMatchObject({ backend: "github-issues", repo: "o/r", source: "Agentfile.yaml" });
  });

  it("lists every declaration in precedence order", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "task_backend: jira\n");
    mkdirSync(join(dir, ".agents"));
    writeFileSync(join(dir, ".agents", "tasks.config.yaml"), "task_backend: jira\njira_project: PROJ\n");
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "jira" }));
    expect(readBackendDeclarations(dir).map((d) => d.source)).toEqual([
      "Agentfile.yaml",
      join(".agents", "tasks.config.yaml"),
      ".tasksmd.json",
    ]);
    expect(resolveDeclaredBackend(dir).jiraProject).toBe("PROJ");
  });

  it("rejects declarations that disagree", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "task_backend: github-issues\n");
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "tasks-md" }));
    expect(() => resolveDeclaredBackend(dir)).toThrow(/Conflicting task backend declarations/);
  });

  it("rejects an unknown backend", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "task_backend: trello\n");
    expect(() => resolveDeclaredBackend(dir)).toThrow(/Unknown task backend "trello" in Agentfile.yaml/);
  });

  it("ignores an Agentfile with no task_backend", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "mcp:\n  - github\n");
    writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify({ backend: "git-native" }));
    expect(resolveDeclaredBackend(dir)).toMatchObject({ backend: "git-native", source: ".tasksmd.json" });
  });
});
