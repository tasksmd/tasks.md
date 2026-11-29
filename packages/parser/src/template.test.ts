import { describe, expect, it } from "vitest";
import { parseTasksContent } from "./index.js";
import { parseTaskTemplate, renderTemplateBody, toTaskTemplate } from "./template.js";

const QUEUE = `# Tasks

## P1

- [ ] Add a login page
  - **ID**: add-login-page
  - **Tags**: auth, ui
  - **Details**: Email and password form.
  - **Hypothesis**: sign-ups rise from 10 to 15 a week.
  - **Measurement**: \`npm run metrics signups\`
  - **Success**: 15 or more a week.
  - **Pivot**: under 11 a week after 30 days.
  - **Anchor**: Kohavi et al. 2020.
  - [ ] Draw the form
`;

describe("task template", () => {
  const task = parseTasksContent(QUEUE, "TASKS.md")[0];

  it("keeps the title, priority, and every field line", () => {
    const template = toTaskTemplate(task);
    expect(template.title).toBe("Add a login page");
    expect(template.priority).toBe("P1");
    expect(template.body.split("\n")[0]).toBe("- **ID**: add-login-page");
    expect(template.body).toContain("- **Anchor**: Kohavi et al. 2020.");
    expect(template.body).toContain("- [ ] Draw the form");
  });

  it("renders a body with no TASKS.md indentation", () => {
    const body = renderTemplateBody(toTaskTemplate(task));
    expect(body.split("\n").every((l) => !l.startsWith("  - **"))).toBe(true);
  });

  it("round-trips through an issue body", () => {
    const back = parseTaskTemplate(toTaskTemplate(task));
    expect(back?.summary).toBe(task.summary);
    expect(back?.priority).toBe("P1");
    expect(back?.metadata).toEqual(task.metadata);
    expect(back?.subtasks).toEqual(task.subtasks);
  });
});
