import { findGitRoot, resolveDeclaredBackend } from "@tasks-md/parser";

export type BackendKind = "tasks-md" | "github-issues" | "git-native" | "jira";

export interface BackendConfig {
  backend: BackendKind;
  /** owner/repo for github-issues; omit to use the current dir's repo. */
  repo?: string;
  /** Marker label for github-issues. Default "tasks.md". */
  label: string;
  /** Jira project key for jira. */
  jiraProject?: string;
  /** File that declared the backend, "--backend", or "default". */
  source?: string;
}

const DEFAULT_LABEL = "tasks.md";
const KINDS: readonly BackendKind[] = ["tasks-md", "github-issues", "git-native", "jira"];

function isBackendKind(value: string): value is BackendKind {
  return (KINDS as readonly string[]).includes(value);
}

/**
 * Resolve the task backend for `directory`. Precedence (highest wins):
 *   1. `override` (e.g. a `--backend` CLI flag)
 *   2. the repo's one declaration, read at the git root from
 *      `Agentfile.yaml` (`task_backend:`), `.agents/tasks.config.yaml`, or
 *      `.tasksmd.json` (`backend`). Two declarations that disagree throw.
 *   3. default: `tasks-md`
 *
 * `tasks-md` is the canonical default so existing repos are unaffected
 * (VISION.md G5 — file-first).
 */
export function resolveBackendConfig(
  directory: string,
  override?: string,
): BackendConfig {
  let root = directory;
  try {
    root = findGitRoot(directory);
  } catch {
    // not a git repo — fall back to the directory itself
  }

  const declared = resolveDeclaredBackend(root);
  const chosen = override ?? declared.backend;
  if (!isBackendKind(chosen)) {
    throw new Error(
      `Unknown task backend "${chosen}". Use ${KINDS.map((k) => `"${k}"`).join(", ")}.`,
    );
  }

  return {
    backend: chosen,
    repo: declared.repo,
    label: declared.label ?? DEFAULT_LABEL,
    jiraProject: declared.jiraProject,
    source: override ? "--backend" : declared.source,
  };
}
