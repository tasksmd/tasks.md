import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveBackendConfig } from "./config.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasksmd-cfg-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeConfig(obj: unknown) {
  writeFileSync(join(dir, ".tasksmd.json"), JSON.stringify(obj));
}

describe("resolveBackendConfig", () => {
  it("defaults to tasks-md with label 'tasks.md' when no config exists", () => {
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "tasks-md", repo: undefined, label: "tasks.md", source: "default" });
  });

  it("reads github-issues + repo + label from .tasksmd.json", () => {
    writeConfig({ backend: "github-issues", repo: "o/r", label: "queue" });
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "github-issues", repo: "o/r", label: "queue", source: ".tasksmd.json" });
  });

  it("reads git-native backend config from .tasksmd.json", () => {
    writeConfig({ backend: "git-native" });
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "git-native", repo: undefined, label: "tasks.md" });
  });

  it("an explicit override beats the config file", () => {
    writeConfig({ backend: "github-issues" });
    expect(resolveBackendConfig(dir, "tasks-md").backend).toBe("tasks-md");
  });

  it("rejects an unknown backend value", () => {
    writeConfig({ backend: "jira-direct" });
    expect(() => resolveBackendConfig(dir)).toThrow(/Unknown task backend/);
  });

  it("rejects an unknown override value", () => {
    expect(() => resolveBackendConfig(dir, "nonsense")).toThrow(/Unknown task backend/);
  });

  it("throws on malformed JSON", () => {
    writeFileSync(join(dir, ".tasksmd.json"), "{ not json");
    expect(() => resolveBackendConfig(dir)).toThrow(/not valid JSON/);
  });

  it("defaults the label when config omits it", () => {
    writeConfig({ backend: "github-issues" });
    expect(resolveBackendConfig(dir).label).toBe("tasks.md");
  });

  it("reads task_backend from Agentfile.yaml", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "mcp:\n  - github\ntask_backend: github-issues\nrepo: o/r\n");
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "github-issues", repo: "o/r", source: "Agentfile.yaml" });
  });

  it("reads .agents/tasks.config.yaml", () => {
    mkdirSync(join(dir, ".agents"));
    writeFileSync(join(dir, ".agents", "tasks.config.yaml"), "task_backend: jira\njira_project: PROJ\n");
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "jira", jiraProject: "PROJ" });
  });

  it("throws when two declarations disagree", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "task_backend: github-issues\n");
    writeConfig({ backend: "git-native" });
    expect(() => resolveBackendConfig(dir)).toThrow(/Conflicting task backend declarations/);
  });

  it("accepts two declarations that agree", () => {
    writeFileSync(join(dir, "Agentfile.yaml"), "task_backend: github-issues\n");
    writeConfig({ backend: "github-issues", label: "queue" });
    expect(resolveBackendConfig(dir)).toMatchObject({ backend: "github-issues", label: "queue", source: "Agentfile.yaml" });
  });
});
