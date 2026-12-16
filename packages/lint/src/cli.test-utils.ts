import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";

// CI runs both CLIs against the same paths, including the single-file fix fixtures.
export function runLint(...args: string[]) {
  const bin = process.env.TASKS_MD_BIN;
  const file = bin && args.includes("--fix") ? args.at(-1) : undefined;
  const before = file && readFileSync(file);
  const cli = join(import.meta.dirname, "..", "dist", "cli.js");
  const expected = spawnSync("node", [cli, ...args], { encoding: "utf8" });
  if (bin) {
    const after = file && readFileSync(file);
    if (file && before) writeFileSync(file, before);
    const { status, stdout, stderr } = spawnSync(bin, ["lint", ...args], { encoding: "utf8" });
    expect({ status, stdout, stderr }).toEqual({
      status: expected.status, stdout: expected.stdout, stderr: expected.stderr,
    });
    if (file) expect(readFileSync(file)).toEqual(after);
  }
  return expected;
}
