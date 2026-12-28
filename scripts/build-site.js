#!/usr/bin/env node

// Generates docs/index.html from docs/template.html + spec.md + the skills/ list.
// Run: node scripts/build-site.js

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_PATH = join(ROOT, "spec.md");
const TEMPLATE_PATH = join(ROOT, "docs", "template.html");
const OUTPUT_PATH = join(ROOT, "docs", "index.html");

const spec = readFileSync(SPEC_PATH, "utf-8");
const template = readFileSync(TEMPLATE_PATH, "utf-8");

// ── Extract quick start example from spec ──

function extractQuickStart() {
  // Grab the first fenced code block inside the "## Format" section
  const formatSection = spec.slice(spec.indexOf("## Format"));
  const match = formatSection.match(/```markdown\n([\s\S]*?)```/);
  if (!match) throw new Error("Could not find format example in spec.md");

  // HTML-escape the content for safe embedding inside <code>
  return match[1].trimEnd().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ── Extract metadata fields table from spec ──

function extractFormatTable() {
  // The spec has a table: | Field | Purpose |
  // Find the metadata table (starts with | Field | Purpose |)
  const tableStart = spec.indexOf("| Field | Purpose |");
  if (tableStart < 0) throw new Error("Could not find metadata table in spec.md");

  const tableEnd = spec.indexOf("\n\n", tableStart);
  const tableText = spec.slice(tableStart, tableEnd);

  const rows = tableText
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.includes("---") && !line.includes("Field"))
    .map((line) => {
      const cells = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length < 2) return null;

      // Field name has **bold** markers in spec
      const field = cells[0].replace(/\*\*/g, "");
      const purpose = cells[1]
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        // Page typography: no dashes or straight quotes in rendered copy; `code` spans stay as typed
        .split(/(`[^`]*`)/)
        .map((part, i) =>
          i % 2
            ? part
            : part
                .replace(/ — /g, ", ")
                .replace(/(\w)'(\w)/g, "$1’$2")
                .replace(/"([^"]*)"/g, "“$1”"),
        )
        .join("");

      const examples = {
        ID: "**ID**: auth-fix",
        Tags: "**Tags**: backend, auth",
        Details: "**Details**: JWT returns 500",
        Files: "**Files**: `src/auth.ts`",
        Acceptance: "**Acceptance**: Tests pass",
        "Blocked by": "**Blocked by**: auth-fix",
      };

      const example = examples[field] ?? "";
      return `          <tr>\n            <td>${field}</td>\n            <td>${purpose}</td>\n            <td><code>${example}</code></td>\n          </tr>`;
    })
    .filter(Boolean);

  return rows.join("\n");
}

// ── Generate install table: every agent copies the same skill folders ──

const AGENT_CONFIG = [
  { name: "Claude Code", install: "cp -r skills/* .claude/skills/" },
  { name: "Codex", install: "cp -r skills/* .agents/skills/" },
  { name: "Cursor", install: "cp -r skills/* .cursor/skills/" },
  { name: "Gemini CLI", install: "cp -r skills/* .gemini/skills/" },
];

function generateInstallTable() {
  return AGENT_CONFIG
    .map((config) => `          <tr>\n            <td>${config.name}</td>\n            <td><code>${config.install}</code></td>\n          </tr>`)
    .join("\n");
}

// ── Build ──

let output = template;
output = output.replace("{{QUICK_START}}", extractQuickStart());
output = output.replace("{{FORMAT_TABLE}}", extractFormatTable());
output = output.replace("{{INSTALL_TABLE}}", generateInstallTable());

// Add generated notice
output = output.replace(
  "<!DOCTYPE html>",
  "<!-- AUTO-GENERATED from docs/template.html + spec.md — do not edit directly.\n     Run: node scripts/build-site.js -->\n<!DOCTYPE html>"
);

writeFileSync(OUTPUT_PATH, output, "utf-8");

const placeholdersRemaining = output.match(/\{\{[A-Z_]+\}\}/g);
if (placeholdersRemaining) {
  console.error(`WARNING: Unfilled placeholders: ${placeholdersRemaining.join(", ")}`);
  process.exit(1);
}

console.log(`Built docs/index.html from template + spec.md`);
