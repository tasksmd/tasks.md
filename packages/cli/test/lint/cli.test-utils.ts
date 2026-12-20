import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect } from "vitest";

// Captured from the npm CLI at 9370d2e. Allow the new usage name and
// temporary directory only. Keep paths inside it and line numbers.
const reference = JSON.parse(readFileSync(join(import.meta.dirname, "npm-results.json"), "utf8"));

export function runLint(...args: string[]) {
  const path = args.find((arg) => !arg.startsWith("--"));
  const dir = path && statSync(path, { throwIfNoEntry: false })?.isFile() ? dirname(path) : path;
  const normalize = (s: string) => dir ? s.replaceAll(dir + "/", "<dir>/") : s;
  const result = spawnSync("tasks-md", ["lint", ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  const expected = reference[expect.getState().currentTestName!];
  expect({
    status: result.status,
    stdout: normalize(result.stdout),
    stderr: normalize(result.stderr),
    fixed: args.includes("--fix") ? readFileSync(path!, "utf8") : undefined,
  }).toEqual({
    ...expected,
    stdout: expected.stdout.replace(/^Usage: tasks-lint /, "Usage: tasks-md lint "),
  });
  return result;
}
