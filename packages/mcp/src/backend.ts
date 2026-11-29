import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveDeclaredBackend } from "@tasks-md/parser";
import { findGitRoot } from "./parser.js";

export type BackendKind = "tasks-md" | "github-issues" | "git-native" | "jira";

export interface BackendConfig {
  backend: BackendKind;
  /** owner/repo for github-issues; omit to use the current dir's repo. */
  repo?: string;
  /** Marker label for github-issues. Default "tasks.md". */
  label: string;
}

const DEFAULT_LABEL = "tasks.md";

/**
 * Resolve the task backend for `directory`: the repo's one declaration at the
 * git root (`Agentfile.yaml` `task_backend:`, `.agents/tasks.config.yaml`, or
 * `.tasksmd.json` `backend`), else `tasks-md`. Two declarations that disagree
 * throw — a repo has one source of tasks.
 */
export function resolveBackend(directory: string): BackendConfig {
  let root = directory;
  try {
    root = findGitRoot(directory);
  } catch {
    // not a git repo — fall back to the directory itself
  }
  const declared = resolveDeclaredBackend(root);
  return {
    backend: declared.backend,
    repo: declared.repo,
    label: declared.label ?? DEFAULT_LABEL,
  };
}

/**
 * Run the `tasks` CLI with the given arguments in the specified working directory.
 * Prefers a local `node_modules/.bin/tasks`, falls back to `npx -y @tasks-md/cli`.
 * Throws a clear error if execution fails.
 */
export function runTasksCli(args: string[], cwd: string): string {
  const localBinary = join(cwd, "node_modules", ".bin", "tasks");
  const useLocal = existsSync(localBinary);

  try {
    if (useLocal) {
      return execFileSync(localBinary, args, {
        cwd,
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
        timeout: 30_000,
      }).trim();
    } else {
      return execFileSync("npx", ["-y", "@tasks-md/cli", ...args], {
        cwd,
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
        timeout: 30_000,
      }).trim();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`tasks CLI failed: ${message}`);
  }
}

/**
 * Build the `tasks list` argv for the github-issues delegation. Emits only
 * flags the CLI's `list` command supports; the repo is resolved by the CLI
 * from `.tasksmd.json` at the same cwd, so no `--repo` is passed.
 */
export function buildListArgs(opts: {
  priority?: string;
  tag?: string;
  unclaimed_only?: boolean;
  unblocked_only?: boolean;
}): string[] {
  const args = ["list", "--json"];
  if (opts.priority) args.push("--priority", opts.priority);
  if (opts.tag) args.push("--tag", opts.tag);
  if (opts.unclaimed_only) args.push("--unclaimed");
  if (opts.unblocked_only) args.push("--unblocked");
  return args;
}

/** Build the `tasks pick` argv. `pick` supports only `--tags`/`--json`. */
export function buildPickArgs(opts: { tags?: string }): string[] {
  const args = ["pick", "--json"];
  if (opts.tags) args.push("--tags", opts.tags);
  return args;
}
