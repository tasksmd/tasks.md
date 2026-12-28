// Adapted from https://github.com/fyodoriv/agentbrew/blob/main/scripts/check-lockfile-integrity.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const file = "package-lock.json";

function git(...args) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function entries(bytes, source) {
  let lock;
  try {
    lock = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error(`${source} ${file}: invalid JSON`);
  }
  const packages = lock?.packages;
  if (![2, 3].includes(lock?.lockfileVersion) || !isRecord(packages) || !isRecord(packages[""])) {
    throw new Error(`${source} ${file}: expected an npm package map`);
  }

  const result = new Map();
  for (const [path, record] of Object.entries(packages)) {
    const installed = path.split(/(?:^|\/)node_modules\//).at(-1);
    if (installed === path) continue;
    const target = record?.link === true ? packages[record.resolved] : record;
    if (!isRecord(target)) throw new Error(`${source} ${file}: invalid package record`);
    const name = target.name ?? installed;
    const { version } = target;
    const { integrity } = record;
    if (record.link === true && version === undefined) continue;
    if (!name || typeof name !== "string" || !version || typeof version !== "string" ||
        (integrity !== undefined && (typeof integrity !== "string" || !integrity.trim()))) {
      throw new Error(`${source} ${file}: invalid package identity or integrity`);
    }
    result.set(path, { id: `${name}@${version}`, integrity });
  }
  return result;
}

function changes(before, after) {
  // Hoisting can move a package. Keep every known hash for each version.
  const known = new Map();
  for (const { id, integrity } of before.values()) {
    if (integrity === undefined) continue;
    if (!known.has(id)) known.set(id, new Set());
    known.get(id).add(integrity);
  }

  const changed = new Set();
  for (const [path, { id, integrity }] of after) {
    const prior = before.get(path);
    const hashes = known.get(id);
    if (hashes && integrity !== undefined && !hashes.has(integrity)) changed.add(id);
    // Also catch a removed hash or a swap between duplicate installations.
    if (prior?.id === id && prior.integrity !== undefined && prior.integrity !== integrity) {
      changed.add(id);
    }
  }
  return [...changed].sort();
}

function run(args) {
  if (args.length && (args.length !== 2 || args[0] !== "--base" || !args[1])) {
    console.error("Usage: node scripts/check-lockfile-integrity.mjs [--base COMMIT]");
    return 1;
  }
  let original;
  let candidate;
  try {
    const base = args[1] ?? "origin/main";
    const sha = git("rev-parse", "--verify", "--end-of-options", `${base}^{commit}`).toString().trim();
    original = git("show", `${sha}:${file}`);
    candidate = readFileSync(file);
  } catch {
    console.error(`Cannot read ${file} from the base commit or working tree.`);
    return 1;
  }

  const changed = changes(entries(original, "Base"), entries(candidate, "Current"));
  for (const id of changed) {
    console.error(`Lockfile integrity changed without a version change: ${JSON.stringify(id)}`);
  }
  if (changed.length) return 1;
  console.log("Lockfile integrity check passed.");
  return 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
