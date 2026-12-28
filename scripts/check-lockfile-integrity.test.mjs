import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./check-lockfile-integrity.mjs", import.meta.url));
const name = "node_modules/@example/widget";
const original = { version: "1.0.0", integrity: "sha512-first" };
const changed = { ...original, integrity: "sha512-second" };

function check(cwd) {
  return spawnSync(process.execPath, [script, "--base", "HEAD"], { cwd, encoding: "utf8" });
}

function fixture(t, candidate) {
  const cwd = mkdtempSync(join(tmpdir(), "lockfile-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd });
  const write = (packages) => writeFileSync(join(cwd, "package-lock.json"),
    typeof packages === "string" ? packages :
      JSON.stringify({ lockfileVersion: 3, packages: { "": {}, ...packages } }));
  git("init", "-q");
  write({ [name]: original });
  git("add", "package-lock.json");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.com", "commit", "-qm", "fixture");
  write(candidate);
  return check(cwd);
}

test("a changed hash at the same version names the package", (t) => {
  const result = fixture(t, { [name]: changed });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /@example\/widget@1\.0\.0/);
});

test("a version bump can change the hash", (t) => {
  const result = fixture(t, { [name]: { ...changed, version: "2.0.0" } });
  assert.equal(result.status, 0, result.stderr);
});

test("the current tree matches HEAD", () => {
  const result = check(process.cwd());
  assert.equal(result.status, 0, result.stderr);
});

test("a new package passes", (t) => {
  const result = fixture(t, { [name]: original, "node_modules/new": changed });
  assert.equal(result.status, 0, result.stderr);
});

test("a removed package passes", (t) => {
  const result = fixture(t, {});
  assert.equal(result.status, 0, result.stderr);
});

test("invalid JSON names the lockfile and the error", (t) => {
  const result = fixture(t, "not JSON");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /package-lock\.json.*invalid JSON/i);
});
