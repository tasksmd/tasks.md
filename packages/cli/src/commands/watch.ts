import { watch, readdirSync, statSync } from "node:fs";
import { join, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { recordEvent } from "../events.js";

export interface LintResult {
  success: boolean;
  errors: number;
  fixed: number;
}

export interface WatchOptions {
  fix?: boolean;
}

export function discoverWatchFiles(directory: string): string[] {
  const results: string[] = [];

  function walk(dir: string): void {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry === "node_modules" || entry === ".git" || entry === "dist") continue;
      const fullPath = join(dir, entry);
      try {
        const stat = statSync(fullPath);
        if (stat.isDirectory()) {
          walk(fullPath);
        } else if (entry === "TASKS.md") {
          results.push(fullPath);
        }
      } catch {
        // Skip inaccessible entries
      }
    }
  }

  walk(directory);
  return results;
}

export function lintTaskFile(filePath: string, fix = false): LintResult {
  const args = fix ? ["lint", "--fix", filePath] : ["lint", filePath];
  const result = spawnSync("tasks-md", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (result.error) {
    throw new Error(`Cannot run tasks-md lint. Install tasks-md on PATH. ${result.error.message}`);
  }
  // Forward fix notices. Watch prints its own summary and records the error count.
  const lines = result.stdout.trimEnd().split("\n");
  const summary = lines.pop() ?? "";
  const counts = /^Checked \d+ file\(s\), (?:fixed (\d+) issue\(s\), |found )(\d+) (?:remaining )?error\(s\)$/.exec(summary);
  // A failed write emits a diagnostic on stderr and exits before the summary.
  // Discard tentative fix notices and keep watching for the next save.
  if (!counts && result.status !== 0) return { success: false, errors: 1, fixed: 0 };
  if (!counts) throw new Error("No lint summary. Check the installed tasks-md version and file path.");
  if (lines.length) console.log(lines.join("\n").trimEnd());
  return { success: result.status === 0, errors: Number(counts[2]), fixed: Number(counts[1] ?? 0) };
}

export function startWatching(directory: string, options: WatchOptions = {}): void {
  const fix = Boolean(options.fix);
  const files = discoverWatchFiles(directory);

  if (files.length === 0) {
    console.error(`No TASKS.md files found in ${directory}`);
    process.exit(1);
  }

  const modeLabel = fix ? " (auto-fix on save)" : "";
  console.log(`\x1b[32mWatching ${files.length} file(s) for changes${modeLabel}:\x1b[0m`);
  for (const file of files) {
    console.log(`  \x1b[2m${file}\x1b[0m`);
  }
  console.log("");
  console.log("\x1b[2mPress Ctrl+C to stop.\x1b[0m");

  for (const file of files) {
    runLint(file, fix);
  }

  const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  for (const file of files) {
    watch(file, () => {
      const existing = debounceTimers.get(file);
      if (existing) clearTimeout(existing);
      debounceTimers.set(
        file,
        setTimeout(() => {
          debounceTimers.delete(file);
          runLint(file, fix);
        }, 500),
      );
    });
  }

  process.on("SIGINT", () => {
    console.log("");
    console.log("\x1b[2mStopped watching.\x1b[0m");
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("");
    console.log("\x1b[2mStopped watching.\x1b[0m");
    process.exit(0);
  });
}

function runLint(file: string, fix: boolean): void {
  const timestamp = new Date().toLocaleTimeString("en-US", { hour12: false });
  console.log("");
  console.log(`\x1b[2m[${timestamp}] Change detected: ${basename(file)}\x1b[0m`);
  const started = performance.now();
  const result = lintTaskFile(file, fix);
  recordEvent({
    component: "watch",
    event: "lint",
    ok: result.success,
    count: result.errors,
    ms: performance.now() - started,
    story: "US01",
  });
  if (fix && result.fixed > 0) {
    if (result.success) {
      console.log(`\x1b[32m✓ Fixed ${result.fixed} issue(s)\x1b[0m`);
    } else {
      console.log(`\x1b[33m✓ Fixed ${result.fixed} issue(s), ${result.errors} remaining error(s)\x1b[0m`);
    }
  } else if (result.success) {
    console.log("\x1b[32m✓ No issues\x1b[0m");
  } else {
    console.log("\x1b[31m✗ Lint errors found\x1b[0m");
  }
}
