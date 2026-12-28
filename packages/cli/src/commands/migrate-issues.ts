import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  findGitRoot,
  parseTasksContent,
  resolveDeclaredBackend,
  toTaskTemplate,
} from "@tasks-md/parser";
import { renderGitNativeSnapshot } from "../backend/git-native.js";

/** Runs `gh` with args; returns stdout. Injected in tests. */
export type GhRunner = (args: string[]) => string;

export interface MigrateIssuesOptions {
  /** Create the issues. Default is a dry-run plan. */
  apply?: boolean;
  /** owner/repo; default is the current repo. */
  repo?: string;
  /** Marker label. Default "tasks.md". */
  label?: string;
  /**
   * Shell command run before each create with the issue title and body on
   * stdin. A non-zero exit skips that issue (for example a leak check).
   */
  guard?: string;
  gh?: GhRunner;
}

export interface PlannedIssue {
  id?: string;
  title: string;
  priority: string;
  labels: string[];
  body: string;
  /** "create", "duplicate" (open issue with the same title), or "blocked" (guard failed). */
  action: "create" | "duplicate" | "blocked";
  duplicateOf?: number;
  url?: string;
}

export interface MigrateIssuesResult {
  applied: boolean;
  found: number;
  created: number;
  duplicates: number;
  blocked: number;
  issues: PlannedIssue[];
  lines: string[];
}

const PRIORITY_COLORS: Record<string, string> = {
  P0: "b60205",
  P1: "d93f0b",
  P2: "fbca04",
  P3: "c5def5",
};

function defaultGh(args: string[]): string {
  return execFileSync("gh", args, {
    encoding: "utf-8",
    stdio: ["pipe", "pipe", "pipe"],
    timeout: 60_000,
  }).trim();
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, " ").trim();
}

/** The current queue as TASKS.md text: the file, or the git-native snapshot. */
async function readQueue(root: string): Promise<string> {
  const { backend } = resolveDeclaredBackend(root);
  if (backend === "git-native") return renderGitNativeSnapshot(root);
  const file = join(root, "TASKS.md");
  return existsSync(file) ? readFileSync(file, "utf-8") : "# Tasks\n";
}

/**
 * Move every open task to GitHub issues, one issue per task. The issue title
 * is the task title, the body is the task template, and the labels are the
 * marker label plus `priority/P*`. Tasks whose title matches an open issue
 * are skipped. Dry-run by default.
 */
export async function runMigrateToIssues(
  directory: string,
  options: MigrateIssuesOptions = {},
): Promise<MigrateIssuesResult> {
  const gh = options.gh ?? defaultGh;
  const root = findGitRoot(directory);
  const label = options.label ?? "tasks.md";
  const repoArgs = options.repo ? ["--repo", options.repo] : [];

  const tasks = parseTasksContent(await readQueue(root), "TASKS.md");
  const open = JSON.parse(
    gh(["issue", "list", ...repoArgs, "--state", "open", "--limit", "1000", "--json", "number,title"]) || "[]",
  ) as { number: number; title: string }[];
  const byTitle = new Map(open.map((i) => [normalizeTitle(i.title), i.number]));

  const issues: PlannedIssue[] = tasks.map((task) => {
    const template = toTaskTemplate(task);
    const duplicateOf = byTitle.get(normalizeTitle(template.title));
    return {
      id: task.metadata.id,
      title: template.title,
      priority: template.priority,
      labels: [label, `priority/${template.priority}`],
      body: template.body,
      action: duplicateOf === undefined ? "create" : "duplicate",
      duplicateOf,
    };
  });

  if (options.guard) {
    for (const issue of issues) {
      if (issue.action !== "create") continue;
      const run = spawnSync("sh", ["-c", options.guard], {
        input: `${issue.title}\n\n${issue.body}\n`,
        encoding: "utf-8",
      });
      if (run.status !== 0) issue.action = "blocked";
    }
  }

  if (options.apply) {
    const needed = new Set(issues.filter((i) => i.action === "create").flatMap((i) => i.labels));
    for (const name of needed) {
      const color = PRIORITY_COLORS[name.replace("priority/", "")] ?? "0e8a16";
      gh(["label", "create", name, ...repoArgs, "--color", color, "--force"]);
    }
    for (const issue of issues) {
      if (issue.action !== "create") continue;
      const args = ["issue", "create", ...repoArgs, "--title", issue.title, "--body", issue.body];
      for (const name of issue.labels) args.push("--label", name);
      issue.url = gh(args).split("\n").pop()?.trim();
    }
  }

  const count = (action: PlannedIssue["action"]) => issues.filter((i) => i.action === action).length;
  const created = options.apply ? count("create") : 0;
  const lines = [
    options.apply ? "Migrated TASKS.md tasks to GitHub issues." : "DRY RUN — no issues created. Re-run with --apply.",
    `Found ${issues.length} task(s): ${count("create")} to create, ${count("duplicate")} already open, ${count("blocked")} blocked by the guard.`,
  ];
  for (const issue of issues) {
    const note =
      issue.action === "duplicate"
        ? ` (open as #${issue.duplicateOf})`
        : issue.action === "blocked"
          ? " (BLOCKED by guard — reword it)"
          : issue.url
            ? ` → ${issue.url}`
            : "";
    lines.push(`  [${issue.priority}] ${issue.title}${note}`);
  }
  lines.push(
    "Next: add `task_backend: github-issues` to Agentfile.yaml, remove the migrated tasks, run `tasks-md lint TASKS.md`, then delete the empty file.",
  );
  return {
    applied: Boolean(options.apply),
    found: issues.length,
    created,
    duplicates: count("duplicate"),
    blocked: count("blocked"),
    issues,
    lines,
  };
}
