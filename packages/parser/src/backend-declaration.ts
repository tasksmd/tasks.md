import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Where a repo keeps its tasks. The task template is the same in every
 * backend; only the storage differs.
 */
export type DeclaredBackend = "tasks-md" | "git-native" | "github-issues" | "jira";

export const DECLARED_BACKENDS: readonly DeclaredBackend[] = [
  "tasks-md",
  "git-native",
  "github-issues",
  "jira",
];

/** Backends that keep tasks outside any TASKS.md file. */
export const EXTERNAL_BACKENDS: readonly DeclaredBackend[] = ["github-issues", "jira"];

/** One place in the repo that names a backend. */
export interface BackendDeclaration {
  /** Repo-relative file that holds the declaration. */
  source: string;
  backend: string;
  /** owner/repo for github-issues. */
  repo?: string;
  /** Marker label for github-issues. */
  label?: string;
  /** Jira project key for jira. */
  jiraProject?: string;
}

export interface ResolvedBackend {
  backend: DeclaredBackend;
  /** File that declared it, or "default" when nothing did. */
  source: string;
  repo?: string;
  label?: string;
  jiraProject?: string;
  /** Every declaration found, in precedence order. */
  declarations: BackendDeclaration[];
}

const AGENTFILE_NAMES = ["Agentfile.yaml", "Agentfile.yml", "Agentfile"];
const TASKS_CONFIG = join(".agents", "tasks.config.yaml");
const JSON_CONFIG = ".tasksmd.json";

/**
 * Read top-level `key: scalar` pairs from a YAML file. Agentfile backend keys
 * are flat scalars, so a full YAML parser is not needed (and the parser
 * package stays dependency-free).
 */
function readTopLevelScalars(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, "utf-8").split("\n")) {
    const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].replace(/\s+#.*$/, "").trim();
    if (value === "" || value === "|" || value === ">") continue;
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    out[match[1]] = value;
  }
  return out;
}

function fromYaml(root: string, rel: string): BackendDeclaration | undefined {
  const path = join(root, rel);
  if (!existsSync(path)) return undefined;
  const raw = readTopLevelScalars(path);
  if (raw.task_backend === undefined) return undefined;
  return {
    source: rel,
    backend: raw.task_backend,
    repo: raw.repo,
    label: raw.label,
    jiraProject: raw.jira_project,
  };
}

function fromJson(root: string): BackendDeclaration | undefined {
  const path = join(root, JSON_CONFIG);
  if (!existsSync(path)) return undefined;
  let raw: { backend?: unknown; repo?: unknown; label?: unknown; jiraProject?: unknown };
  try {
    raw = JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    throw new Error(`${JSON_CONFIG} is not valid JSON (at ${path})`);
  }
  if (typeof raw.backend !== "string") return undefined;
  return {
    source: JSON_CONFIG,
    backend: raw.backend,
    repo: typeof raw.repo === "string" ? raw.repo : undefined,
    label: typeof raw.label === "string" ? raw.label : undefined,
    jiraProject: typeof raw.jiraProject === "string" ? raw.jiraProject : undefined,
  };
}

/**
 * List every backend declaration under `root`, in precedence order:
 * `Agentfile.yaml` (`task_backend:`), then `.agents/tasks.config.yaml`, then
 * `.tasksmd.json` (`backend`).
 */
export function readBackendDeclarations(root: string): BackendDeclaration[] {
  const found: BackendDeclaration[] = [];
  for (const name of AGENTFILE_NAMES) {
    if (!existsSync(join(root, name))) continue;
    const decl = fromYaml(root, name);
    if (decl) found.push(decl);
    break;
  }
  const tasksConfig = fromYaml(root, TASKS_CONFIG);
  if (tasksConfig) found.push(tasksConfig);
  const json = fromJson(root);
  if (json) found.push(json);
  return found;
}

/**
 * Resolve the one backend a repo declares. Throws when a value is unknown or
 * when two declarations name different backends: each repo has exactly one
 * source of tasks. No declaration means the `tasks-md` file default.
 */
export function resolveDeclaredBackend(root: string): ResolvedBackend {
  const declarations = readBackendDeclarations(root);
  for (const decl of declarations) {
    if (!DECLARED_BACKENDS.includes(decl.backend as DeclaredBackend)) {
      throw new Error(
        `Unknown task backend "${decl.backend}" in ${decl.source}. Use ${DECLARED_BACKENDS.map((b) => `"${b}"`).join(", ")}.`,
      );
    }
  }
  const distinct = [...new Set(declarations.map((d) => d.backend))];
  if (distinct.length > 1) {
    const list = declarations.map((d) => `${d.source} says "${d.backend}"`).join(", ");
    throw new Error(
      `Conflicting task backend declarations: ${list}. A repo must declare one source of tasks; make them agree or remove all but one.`,
    );
  }
  if (declarations.length === 0) {
    return { backend: "tasks-md", source: "default", declarations };
  }
  const pick = <K extends keyof BackendDeclaration>(key: K) =>
    declarations.map((d) => d[key]).find((v) => v !== undefined);
  return {
    backend: declarations[0].backend as DeclaredBackend,
    source: declarations[0].source,
    repo: pick("repo"),
    label: pick("label"),
    jiraProject: pick("jiraProject"),
    declarations,
  };
}
