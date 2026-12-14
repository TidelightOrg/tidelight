import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { compareMigrationHistory, parseInventory, readLocalMigrationFiles } from "../scripts/compare-supabase-migration-history.mjs";

const fixtureUrl = new URL("./fixtures/supabase-migration-history/synthetic-inventory.json", import.meta.url);
const scriptPath = new URL("../scripts/compare-supabase-migration-history.mjs", import.meta.url);
const digest = value => createHash("sha256").update(value).digest("hex");

async function makeLocalFiles(t) {
  const directory = await mkdtemp(join(tmpdir(), "synthetic-migration-history-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const files = {
    "20400101000001_byte_identical.sql": "synthetic-identical",
    "20400101000002_trailing_lf.sql": "synthetic-trailing-lf",
    "20400101000005_checksum_unavailable.sql": "synthetic-no-checksum",
    "20400101000008_local_duplicate_a.sql": "synthetic-duplicate-a",
    "20400101000008_local_duplicate_b.sql": "synthetic-duplicate-b",
    "20400101000011_ambiguous_name.sql": "synthetic-name-candidate-a",
    "20400101000012_ambiguous_name.sql": "synthetic-name-candidate-b",
    "20400101000013_renamed_candidate.sql": "synthetic-renamed-candidate",
    "20400101000014_repeated_remote_name.sql": "synthetic-repeated-name-candidate",
    "20400101000015_local_only.sql": "synthetic-local-only",
    "20400101000016_local_name.sql": "synthetic-name-diff",
    "not-a-migration.sql": "synthetic-invalid-filename",
  };
  await Promise.all(Object.entries(files).map(([filename, bytes]) => writeFile(join(directory, filename), bytes)));
  return directory;
}

test("offline comparison distinguishes exact bytes, conflicts, name candidates, gaps, and ambiguity", async t => {
  const directory = await makeLocalFiles(t);
  const inventory = JSON.parse(await readFile(fixtureUrl, "utf8"));
  const { local, invalidFiles } = await readLocalMigrationFiles(directory);
  const report = compareMigrationHistory({ local, invalidFiles, inventory });
  const byVersion = new Map(report.results.filter(item => item.version).map(item => [item.version, item]));

  assert.equal(byVersion.get("20400101000001").status, "same_version_same_hash");
  assert.equal(byVersion.get("20400101000002").status, "checksum_conflict", "a trailing LF is part of the checksum");
  assert.equal(byVersion.get("20400101000003").status, "name_only_candidate_not_equivalent");
  assert.equal(byVersion.get("20400101000004").status, "remote_entry_without_local_file");
  assert.equal(byVersion.get("20400101000005").status, "same_version_checksum_unavailable");
  assert.equal(byVersion.get("20400101000006").status, "ambiguous_duplicate_version");
  assert.equal(byVersion.get("20400101000007").status, "ambiguous_name_only_candidates");
  assert.equal(byVersion.get("20400101000008").status, "ambiguous_duplicate_version");
  assert.equal(byVersion.get("20400101000009").status, "ambiguous_name_only_candidates");
  assert.equal(byVersion.get("20400101000010").status, "ambiguous_name_only_candidates");
  assert.equal(byVersion.get("20400101000015").status, "local_entry_not_in_inventory");
  assert.equal(byVersion.get("20400101000016").status, "same_version_same_hash");
  assert.equal(byVersion.get("20400101000016").name_matches, false);
  assert.ok(report.results.some(item => item.status === "invalid_local_filename"));
  assert.equal(report.needs_review, true);
  assert.equal(report.exit_code, 1);
  assert.match(report.message, /No migrations were applied\./);
  assert.equal(byVersion.get("20400101000001").local_files[0].checksum, digest("synthetic-identical"));
});

test("inventory accepts only version, name, and an optional SHA-256 checksum", () => {
  assert.deepEqual(parseInventory([{ version: "20400101000001", name: "synthetic", checksum: digest("bytes").toUpperCase() }]), [
    { version: "20400101000001", name: "synthetic", checksum: digest("bytes") },
  ]);
  assert.throws(() => parseInventory([{ version: "20400101000001", name: "synthetic", sql: "PRIVATE_SQL_SENTINEL" }]), error => {
    assert.doesNotMatch(error.message, /PRIVATE_SQL_SENTINEL/);
    return /unsupported fields/.test(error.message);
  });
  assert.throws(() => parseInventory([{ version: "20400101000001", name: "synthetic", checksum: "not-a-hash" }]), /invalid checksum/);
  assert.throws(() => parseInventory([{ version: 20400101000001, name: "synthetic" }]), /invalid version/);
});

test("comparison ordering and output are deterministic", async t => {
  const directory = await makeLocalFiles(t);
  const inventory = JSON.parse(await readFile(fixtureUrl, "utf8"));
  const { local, invalidFiles } = await readLocalMigrationFiles(directory);
  const first = compareMigrationHistory({ local, invalidFiles, inventory });
  const second = compareMigrationHistory({ local: [...local].reverse(), invalidFiles: [...invalidFiles].reverse(), inventory: [...inventory].reverse() });
  assert.deepEqual(first, second);
});

test("an exact version and byte checksum produces a clean read-only result", async t => {
  const directory = await mkdtemp(join(tmpdir(), "synthetic-migration-match-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bytes = "synthetic matching bytes";
  await writeFile(join(directory, "20400101000020_exact_match.sql"), bytes);
  const { local, invalidFiles } = await readLocalMigrationFiles(directory);
  const report = compareMigrationHistory({
    local,
    invalidFiles,
    inventory: [{ version: "20400101000020", name: "exact_match", checksum: digest(bytes) }],
  });
  assert.equal(report.needs_review, false);
  assert.equal(report.exit_code, 0);
  assert.equal(report.counts.same_version_same_hash, 1);
  assert.match(report.message, /All 1 inventory record\(s\) have exact version and SHA-256 matches/);
  assert.match(report.message, /No migrations were applied\./);
});

test("CLI requires an explicit inventory and reports without exposing local bytes", async t => {
  const noInventory = spawnSync(process.execPath, [scriptPath.pathname], { encoding: "utf8" });
  assert.equal(noInventory.status, 2);
  assert.match(noInventory.stderr, /explicit offline inventory is required/);

  const directory = await makeLocalFiles(t);
  const result = spawnSync(process.execPath, [scriptPath.pathname, "--inventory", fixtureUrl.pathname, "--migrations-dir", directory, "--json"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.match(report.message, /No migrations were applied\./);
  assert.doesNotMatch(result.stdout, /synthetic-identical|synthetic-trailing-lf|PRIVATE_SQL_SENTINEL/);
  assert.doesNotMatch(result.stderr, /PRIVATE_SQL_SENTINEL/);
});

test("comparison has no provider, credential, subprocess, or network path", async () => {
  const source = await readFile(scriptPath, "utf8");
  const imports = [...source.matchAll(/^import .* from ["']([^"']+)["'];?$/gm)].map(match => match[1]);
  assert.ok(imports.length > 0 && imports.every(item => item.startsWith("node:")));
  assert.doesNotMatch(source, /process\.env|fetch\s*\(|createClient\s*\(|child_process|supabase-js/i);
});
