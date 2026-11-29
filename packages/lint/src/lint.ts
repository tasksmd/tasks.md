import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  EXTERNAL_BACKENDS,
  findGitRoot,
  parseTasksContent,
  resolveDeclaredBackend,
  type Task,
} from "@tasks-md/parser";

export {
  parseRule9Blocks,
  classifyRule9Blocks,
  parseAllowlistFile,
  lintRule9Content,
} from "./rule9.js";
export type {
  Rule9TaskBlock,
  Rule9Classification,
  Rule9LintReport,
} from "./rule9.js";

interface IdLocation {
  file: string;
  line: number;
}

interface BlockerRef {
  id: string;
  file: string;
  line: number;
}

export interface LintResult {
  errors: number;
  fixed: number;
  filesChecked: number;
}

function findMetadataLine(task: Task, pattern: RegExp): number {
  const offset = task.rawLines.findIndex((line) => pattern.test(line));
  return offset >= 0 ? task.startLine + offset : task.startLine;
}

/**
 * One source of tasks per repo. Checks the repo-root `TASKS.md` against the
 * repo's backend declarations (Agentfile.yaml `task_backend:`,
 * `.agents/tasks.config.yaml`, `.tasksmd.json`). Returns error messages:
 * declarations that disagree, or a `github-issues`/`jira` repo whose
 * `TASKS.md` still holds tasks. Nested files (examples, fixtures) are skipped.
 */
export function checkTaskSource(filePath: string, content: string): string[] {
  if (basename(filePath) !== "TASKS.md") return [];
  const dir = realpathSync(dirname(resolve(filePath)));
  const root = realpathSync(findGitRoot(dir));
  if (root !== dir) return [];
  let backend: string;
  let source: string;
  try {
    ({ backend, source } = resolveDeclaredBackend(root));
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
  if (!(EXTERNAL_BACKENDS as readonly string[]).includes(backend)) return [];
  const count = parseTasksContent(content, filePath).length;
  if (count === 0) return [];
  return [
    `${source} declares task_backend: ${backend}, but TASKS.md still holds ${count} task(s). ` +
      `A repo has one source of tasks: move them to ${backend} (tasks migrate --to ${backend}) and delete TASKS.md, or change the declaration.`,
  ];
}

export function lintFiles(filePaths: string[], fixMode: boolean): LintResult {
  let errors = 0;
  let fixed = 0;
  let filesChecked = 0;
  const allIds = new Map<string, IdLocation>();
  const allBlockedBy: BlockerRef[] = [];

  function reportError(file: string, line: number, message: string): void {
    console.error(`ERROR: ${file}:${line}: ${message}`);
    errors++;
  }

  for (const filePath of filePaths) {
    let content: string;
    try {
      content = readFileSync(filePath, "utf-8");
    } catch {
      console.error(`Cannot read: ${filePath}`);
      errors++;
      continue;
    }

    filesChecked++;
    for (const message of checkTaskSource(filePath, content)) {
      reportError(filePath, 1, message);
    }
    const lines = content.split("\n");
    const linesToRemove = new Set<number>();
    let semanticContent = content;
    let lastPriority = -1;
    let inTask = false;
    let rewritten = false;
    // Field label → first line number, for the current task only.
    let taskFields = new Map<string, number>();

    // Line 1: must be "# Tasks"
    if (lines.length < 1 || lines[0] !== "# Tasks") {
      reportError(filePath, 1, `first line must be '# Tasks', got '${lines[0] ?? ""}'`);
    }

    let inComment = false;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;

      if (fixMode && linesToRemove.has(i)) {
        continue;
      }

      // Track HTML comments for policy validation
      if (line.includes("<!--")) {
        inComment = true;
      }
      if (line.includes("-->")) {
        inComment = false;
      }

      // Policy outside HTML comment — likely a mistake
      if (!inComment && !line.includes("<!--") && /policy\s*:/i.test(line)) {
        // Skip if inside a task metadata block (e.g., "**Details**: ... policy: ...")
        if (!/^\s+-\s+\*\*/.test(line) && !/^\s{4,}/.test(line) && !/^-\s+\[.\]/.test(line)) {
          reportError(filePath, lineNum, "policy directive found outside HTML comment; wrap it in <!-- policy: ... -->");
        }
      }

      // Empty policy text inside HTML comment
      if (/<!--\s*policy\s*:\s*-->/i.test(line)) {
        reportError(filePath, lineNum, "policy directive has empty text; add a directive after 'policy:'");
      }

      // Empty **Blocked** reason — the parser won't record a value for
      // "**Blocked**:" with nothing after the colon, so we scan the raw line
      // directly. This keeps the field's "non-empty reason" contract visible
      // even when the user forgot to fill it in.
      if (/^\s+-\s+\*\*Blocked\*\*:\s*$/.test(line)) {
        reportError(
          filePath,
          lineNum,
          "**Blocked** must have a non-empty reason (e.g. 'needs-user-approval — ...'); remove the field if the task is no longer blocked"
        );
      }

      // A **Blocked** reason that says DELIVERED is a stale block: the work
      // shipped, so the task should be completed and removed instead.
      if (/^\s+-\s+\*\*Blocked\*\*:.*DELIVERED/.test(line)) {
        reportError(
          filePath,
          lineNum,
          "**Blocked** reason says DELIVERED; the work shipped, so complete and remove the task instead of keeping a stale block"
        );
      }

      // Empty **Research** — same treatment as **Blocked**. An agent that
      // enriches a task should always leave a non-empty note; an empty
      // Research line is almost certainly a mistake.
      if (/^\s+-\s+\*\*Research\*\*:\s*$/.test(line)) {
        reportError(
          filePath,
          lineNum,
          "**Research** must have a non-empty value (research notes or a dated subheading); remove the field if there are no notes yet"
        );
      }

      // **Last-enriched** must be an ISO date (YYYY-MM-DD). This keeps the
      // cooldown logic in /next-task honest and makes it easy to sort tasks
      // by staleness.
      const lastEnrichedMatch = line.match(/^\s+-\s+\*\*Last-enriched\*\*:\s*(.*)$/);
      if (lastEnrichedMatch) {
        const value = lastEnrichedMatch[1].trim();
        if (value === "") {
          reportError(
            filePath,
            lineNum,
            "**Last-enriched** must be an ISO date (YYYY-MM-DD); remove the field if the task hasn't been enriched"
          );
        } else if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          reportError(
            filePath,
            lineNum,
            `**Last-enriched** must be an ISO date (YYYY-MM-DD), got '${value}'`
          );
        }
      }

      // Priority heading
      const priorityMatch = line.match(/^##\s+P([0-3])$/);
      if (priorityMatch) {
        const priority = parseInt(priorityMatch[1], 10);
        if (priority <= lastPriority) {
          reportError(filePath, lineNum, `priority heading P${priority} out of order (after P${lastPriority}); reorder so P0 < P1 < P2 < P3`);
        }
        lastPriority = priority;
        inTask = false;
        taskFields = new Map();
        continue;
      }

      // Invalid priority headings
      if (/^##\s+P[4-9]/.test(line) || /^##\s+P\d{2,}/.test(line)) {
        reportError(filePath, lineNum, `invalid priority heading '${line}' (must be P0-P3)`);
        continue;
      }

      // Completed task (should be removed)
      if (/^-\s+\[x\]\s/.test(line)) {
        if (fixMode) {
          linesToRemove.add(i);
          for (let j = i + 1; j < lines.length; j++) {
            if (/^\s{2,}/.test(lines[j]) || lines[j].trim() === "") {
              linesToRemove.add(j);
              if (lines[j].trim() === "") break;
            } else break;
          }
          fixed++;
          console.log(`FIX: ${filePath}:${lineNum}: removed completed task`);
        } else {
          reportError(filePath, lineNum, "completed task should be removed, not checked off");
        }
        continue;
      }

      // Top-level task (checkbox)
      if (line.match(/^-\s+\[\s?\]\s+(.+)$/)) {
        if (lastPriority < 0) {
          reportError(filePath, lineNum, "task found before any priority heading; add a '## P0'-'## P3' heading first");
        }
        inTask = true;
        taskFields = new Map();
        continue;
      }

      // Non-checkbox list item under a priority heading
      if (/^-\s+/.test(line) && !/^-\s+\[.\]\s/.test(line) && lastPriority >= 0) {
        reportError(filePath, lineNum, `task must use checkbox format '- [ ]', got '${line}'`);
        continue;
      }

      // Indented content (metadata or subtask)
      if (/^\s{2,}/.test(line)) {
        // Bare bold field without the list dash. The parser only reads
        // `- **Field**: value`, so these fields are invisible to every tool.
        const bare = line.match(/^(\s{2,})(\*\*[A-Z][A-Za-z0-9 -]*\*\*:\s.*)$/);
        if (bare && inTask) {
          if (fixMode) {
            lines[i] = `${bare[1]}- ${bare[2]}`;
            rewritten = true;
            fixed++;
            console.log(`FIX: ${filePath}:${lineNum}: added list dash to metadata field`);
          } else {
            reportError(filePath, lineNum, "metadata field must be a list item ('  - **Field**: value'); parsers ignore bare '**Field**:' lines");
          }
        }
        const normalized = bare ? `${bare[1]}- ${bare[2]}` : line;
        const field = normalized.match(/^\s+-\s+\*\*(.+?)\*\*:/);
        if (!inTask && field) {
          reportError(filePath, lineNum, "orphaned metadata (no parent task); nest under a '- [ ]' task line or remove the line");
        } else if (field && /^\s{2,3}-\s/.test(normalized)) {
          // Top-level task fields only; deeper bullets are free-form notes.
          const label = field[1];
          const first = taskFields.get(label);
          if (first !== undefined) {
            reportError(
              filePath,
              lineNum,
              `duplicate **${label}** field in one task (first at line ${first}); parsers keep one value — merge the two, or add the missing '- [ ]' line if a new task starts here`
            );
          } else {
            taskFields.set(label, lineNum);
          }
        }
        continue;
      }
    }

    // Check for unclosed HTML comments containing policy directives
    if (inComment) {
      reportError(filePath, lines.length, "unclosed HTML comment; close it with '-->' on the line that ends the comment block");
    }

    // Apply fixes if in fix mode
    if (fixMode && (linesToRemove.size > 0 || rewritten)) {
      const fixedLines = lines.filter((_, idx) => !linesToRemove.has(idx));
      const cleaned = fixedLines.filter((l, idx) => {
        if (idx === 0) return true;
        return !(l.trim() === "" && fixedLines[idx - 1]?.trim() === "");
      });
      semanticContent = cleaned.join("\n");
      writeFileSync(filePath, semanticContent, "utf-8");
    }

    // Semantic validation via shared parser — IDs and blockers
    const tasks = parseTasksContent(semanticContent, filePath);
    for (const task of tasks) {
      if (task.metadata.id) {
        const id = task.metadata.id;
        const idLine = findMetadataLine(task, /^\s+-\s+\*\*ID\*\*:/);

        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
          reportError(filePath, idLine, `ID '${id}' must be kebab-case (lowercase letters, numbers, hyphens)`);
        }

        if (allIds.has(id)) {
          const existing = allIds.get(id)!;
          if (existing.file === filePath) {
            reportError(filePath, idLine, `duplicate ID '${id}' (first defined at line ${existing.line}); rename one or merge the two task blocks`);
          } else {
            reportError(filePath, idLine, `duplicate ID '${id}' (also defined in ${existing.file}:${existing.line}); rename one or merge the two task blocks`);
          }
        } else {
          allIds.set(id, { file: filePath, line: idLine });
        }
      }

      if (task.metadata.blockedBy) {
        const blockerLine = findMetadataLine(task, /^\s+-\s+\*\*Blocked by\*\*:/);
        for (const ref of task.metadata.blockedBy) {
          allBlockedBy.push({ id: ref, file: filePath, line: blockerLine });
        }
      }
    }
  }

  // Second pass: validate blocker references. A reference scoped to another
  // repo (`<repo>#<id>`) or another workspace (`<workspace>::<repo>#<id>`) is an
  // external reference (spec.md § Workspaces) — it cannot resolve within a
  // single file, so the same-file unknown-ID check only applies to bare ids.
  for (const ref of allBlockedBy) {
    const isScopedRef = ref.id.includes("#") || ref.id.includes("::");
    if (!isScopedRef && !allIds.has(ref.id)) {
      reportError(ref.file, ref.line, `blocked-by references unknown ID '${ref.id}'; remove the **Blocked by** entry or add a task with that ID`);
    }
  }

  return { errors, fixed, filesChecked };
}

export function discoverFiles(target: string): string[] {
  const resolved = resolve(target);
  if (!existsSync(resolved)) {
    console.error(`Not found: ${resolved}`);
    process.exit(2);
  }

  const stat = statSync(resolved);
  if (stat.isFile()) return [resolved];

  if (stat.isDirectory()) {
    return discoverMarkdownFiles(resolved, resolved);
  }

  return [];
}

// Filenames that are obviously documentation, not task queues. Skip these
// during directory discovery so a `tasks-lint <dir>` invocation doesn't try
// to lint `README.md` / `LICENSE.md` / `CHANGELOG.md` / `CONTRIBUTING.md` as
// if they were TASKS.md files. Comparison is case-insensitive — GitHub
// auto-renders any of these regardless of casing, so the convention is
// well-known across ecosystems.
const NON_TASK_DOC_FILENAMES = new Set([
  "readme.md",
  "license.md",
  "changelog.md",
  "contributing.md",
]);

function discoverMarkdownFiles(directory: string, root: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const fullPath = join(directory, entry.name);
      if (entry.name === ".git" || entry.name === "node_modules") return [];
      if (entry.isDirectory()) return discoverMarkdownFiles(fullPath, root);
      if (!entry.isFile() || !entry.name.endsWith(".md")) return [];

      // Skip well-known documentation filenames at every level so a
      // `tasks-lint examples/` (with an `examples/README.md` index) doesn't
      // erroneously flag the index as a malformed task queue.
      if (NON_TASK_DOC_FILENAMES.has(entry.name.toLowerCase())) return [];

      // Preserve existing directory behavior for directly named examples while
      // still discovering standard nested queues in monorepos.
      if (directory === root || entry.name === "TASKS.md") return [fullPath];
      return [];
    });
}
