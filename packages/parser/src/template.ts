import { parseTasksContent, type Task } from "./index.js";

/**
 * The task template is the product: a title, a priority, and indented
 * `- **Field**: value` lines (ID, Details, Hypothesis, Measurement, Success,
 * Pivot, Anchor, …). A TASKS.md block, a GitHub issue, and a Jira ticket all
 * carry the same template; only the container differs.
 *
 * Mapping per backend:
 * - title    → TASKS.md checkbox line | issue title      | Jira summary
 * - priority → `## P0`..`## P3`       | `priority/P*` label | Jira priority
 * - fields   → indented field lines   | issue body       | Jira description
 */
export interface TaskTemplate {
  title: string;
  priority: string;
  /** Field lines and sub-items, dedented, one per line. */
  body: string;
}

function dedent(lines: string[]): string[] {
  const indents = lines
    .filter((l) => l.trim() !== "")
    .map((l) => /^(\s*)/.exec(l)![1].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(Math.min(cut, /^(\s*)/.exec(l)![1].length)));
}

/** Turn a parsed TASKS.md task into its backend-neutral template. */
export function toTaskTemplate(task: Task): TaskTemplate {
  const fieldLines = dedent(task.rawLines.slice(1));
  while (fieldLines.length && fieldLines[fieldLines.length - 1].trim() === "") fieldLines.pop();
  return {
    title: task.summary,
    priority: task.priority,
    body: fieldLines.join("\n"),
  };
}

/** Render a template as the body of an issue or ticket. */
export function renderTemplateBody(template: TaskTemplate): string {
  return template.body;
}

/**
 * Parse a template back into a Task (for a GitHub issue or Jira ticket body).
 * The inverse of `toTaskTemplate` for the fields the parser knows.
 */
export function parseTaskTemplate(template: TaskTemplate, source = "<template>"): Task | undefined {
  const indented = template.body
    .split("\n")
    .map((l) => (l.trim() === "" ? "" : `  ${l}`))
    .join("\n");
  const content = `# Tasks\n\n## ${template.priority}\n\n- [ ] ${template.title}\n${indented}\n`;
  return parseTasksContent(content, source)[0];
}
