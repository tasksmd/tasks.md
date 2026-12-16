import {
  existsSync, mkdirSync, readFileSync, writeFileSync,
  cpSync, chmodSync, readdirSync,
} from "node:fs";
import { join } from "node:path";
import { execSync } from "node:child_process";

interface AgentMapping {
  name: string;
  detectDir: string;
  /** Where the agent loads skill folders from, relative to the repo root. */
  skillsDir: string;
}

// Every agent loads the same plain skill folders (skills/<name>/SKILL.md);
// only the directory differs.
const AGENT_MAPPINGS: AgentMapping[] = [
  { name: "claude", detectDir: ".claude", skillsDir: ".claude/skills" },
  { name: "codex", detectDir: ".agents", skillsDir: ".agents/skills" },
  { name: "cursor", detectDir: ".cursor", skillsDir: ".cursor/skills" },
  { name: "gemini", detectDir: ".gemini", skillsDir: ".gemini/skills" },
];

export interface InstallOptions {
  all?: boolean;
  agent?: string;
}

export interface InstallResult {
  installed: string[];
  messages: string[];
}

/** Agent names `--agent` accepts, from the one mapping registry. */
export function knownAgentNames(): string[] {
  return AGENT_MAPPINGS.map((mapping) => mapping.name);
}

/** Skill folder names under `<sourceDir>/skills` (each holds a SKILL.md). */
export function skillNames(sourceDir: string): string[] {
  const root = join(sourceDir, "skills");
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, "SKILL.md")))
    .map((entry) => entry.name)
    .sort();
}

/** Copy every skill folder into each selected agent's skills directory. */
export function installCommands(
  targetDir: string,
  sourceDir: string,
  options: InstallOptions = {},
): InstallResult {
  const installed: string[] = [];
  const messages: string[] = [];
  const skills = skillNames(sourceDir);

  for (const mapping of AGENT_MAPPINGS) {
    if (options.agent && options.agent !== mapping.name) continue;

    // `--agent <name>` force-installs that agent even when its dir does not
    // exist yet: a bootstrapping agent knows its own identity and must be able
    // to install its own skills on first run. Detection only gates the
    // no-flag "install for whatever is already here" path.
    const detectPath = join(targetDir, mapping.detectDir);
    if (!options.all && !options.agent && !existsSync(detectPath)) continue;

    const dst = join(targetDir, mapping.skillsDir);
    mkdirSync(dst, { recursive: true });
    for (const skill of skills) {
      cpSync(join(sourceDir, "skills", skill), join(dst, skill), { recursive: true });
    }

    installed.push(mapping.name);
    messages.push(`  ✓ ${mapping.name} → ${dst} (${skills.join(", ")})`);
  }

  return { installed, messages };
}

const HOOK_MARKER = "# tasks-lint pre-commit hook";

const HOOK_BODY = `#!/bin/bash
${HOOK_MARKER}
# Validates staged TASKS.md files before commit.
# Skip with: git commit --no-verify

staged_tasks=$(git diff --cached --name-only --diff-filter=ACM | grep -E "(^|/)TASKS\\.md$" || true)

if [ -n "$staged_tasks" ]; then
  # Try npx tasks-lint first, fall back to local install
  if command -v tasks-lint >/dev/null 2>&1; then
    lint_cmd="tasks-lint"
  else
    lint_cmd="npx --yes @tasks-md/lint@latest"
  fi

  errors=0
  for f in $staged_tasks; do
    if ! $lint_cmd "$f" 2>/dev/null; then
      errors=$((errors + 1))
    fi
  done

  if [ "$errors" -gt 0 ]; then
    echo ""
    echo "Fix TASKS.md issues or skip with: git commit --no-verify"
    exit 1
  fi
fi`;

export interface HookResult {
  installed: boolean;
  message: string;
}

export function installPreCommitHook(targetDir: string): HookResult {
  let gitDir: string;
  try {
    gitDir = execSync("git rev-parse --git-dir", {
      cwd: targetDir,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  } catch {
    return { installed: false, message: "⚠ Not a git repository — skipping hook install" };
  }

  const hooksDir = join(targetDir, gitDir, "hooks");
  const hookFile = join(hooksDir, "pre-commit");
  mkdirSync(hooksDir, { recursive: true });

  if (existsSync(hookFile)) {
    const existing = readFileSync(hookFile, "utf-8");
    if (existing.includes(HOOK_MARKER)) {
      return { installed: false, message: "⊘ Pre-commit hook already has tasks-lint — skipping" };
    }
    const appendBody = HOOK_BODY.split("\n").slice(1).join("\n");
    writeFileSync(hookFile, existing + "\n" + appendBody);
    return { installed: true, message: "✓ Appended tasks-lint to existing pre-commit hook" };
  }

  writeFileSync(hookFile, HOOK_BODY);
  chmodSync(hookFile, 0o755);
  return { installed: true, message: `✓ Installed pre-commit hook: ${hookFile}` };
}
