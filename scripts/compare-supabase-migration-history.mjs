#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const VERSION_PATTERN = /^\d{14}$/;
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const CHECKSUM_PATTERN = /^[a-f0-9]{64}$/i;
const STATUS_ORDER = [
  "same_version_same_hash",
  "same_version_checksum_unavailable",
  "checksum_conflict",
  "name_only_candidate_not_equivalent",
  "remote_entry_without_local_file",
  "local_entry_not_in_inventory",
  "ambiguous_duplicate_version",
  "ambiguous_name_only_candidates",
  "invalid_local_filename",
];

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function groupBy(records, key) {
  const groups = new Map();
  for (const record of records) {
    const value = record[key];
    const group = groups.get(value) ?? [];
    group.push(record);
    groups.set(value, group);
  }
  return groups;
}

function sortRecords(records, key) {
  return [...records].sort((a, b) => compareText(a[key], b[key]));
}

export function parseInventory(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("Offline inventory must be a non-empty JSON array.");
  }

  return records.map((record, index) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new Error(`Inventory record ${index + 1} must be an object.`);
    }
    if (Object.keys(record).some((key) => !["version", "name", "checksum"].includes(key))) {
      throw new Error(`Inventory record ${index + 1} has unsupported fields; only version, name, and optional checksum are allowed.`);
    }
    if (typeof record.version !== "string" || !VERSION_PATTERN.test(record.version)) {
      throw new Error(`Inventory record ${index + 1} has an invalid version; expected 14 digits.`);
    }
    if (typeof record.name !== "string" || !NAME_PATTERN.test(record.name)) {
      throw new Error(`Inventory record ${index + 1} has an invalid migration name.`);
    }
    let checksum;
    if (record.checksum !== undefined) {
      if (typeof record.checksum !== "string" || !CHECKSUM_PATTERN.test(record.checksum)) {
        throw new Error(`Inventory record ${index + 1} has an invalid checksum; expected 64 hexadecimal SHA-256 characters.`);
      }
      checksum = record.checksum.toLowerCase();
    }
    return { version: record.version, name: record.name, ...(checksum ? { checksum } : {}) };
  });
}

export async function readLocalMigrationFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const local = [];
  const invalidFiles = [];

  for (const entry of entries.filter((item) => item.name.endsWith(".sql")).sort((a, b) => compareText(a.name, b.name))) {
    const match = /^(\d{14})_([A-Za-z0-9][A-Za-z0-9_-]*)\.sql$/.exec(entry.name);
    if (!entry.isFile() || !match) {
      invalidFiles.push({ filename: entry.name, reason: entry.isFile() ? "filename does not match <14-digit-version>_<name>.sql" : "SQL entry is not a regular file" });
      continue;
    }
    const bytes = await readFile(join(directory, entry.name));
    local.push({
      version: match[1],
      name: match[2],
      filename: entry.name,
      checksum: createHash("sha256").update(bytes).digest("hex"),
    });
  }

  return { local, invalidFiles };
}

function result(status, version, remoteEntries = [], localFiles = [], extra = {}) {
  return {
    version,
    status,
    inventory_entries: [...remoteEntries]
      .sort((a, b) => compareText(a.version, b.version) || compareText(a.name, b.name) || compareText(a.checksum ?? "", b.checksum ?? ""))
      .map(({ version: entryVersion, name, checksum }) => ({ version: entryVersion, name, checksum: checksum ?? null })),
    local_files: sortRecords(localFiles, "filename").map(({ version: fileVersion, name, filename, checksum }) => ({ version: fileVersion, name, filename, checksum })),
    ...extra,
  };
}

export function compareMigrationHistory({ local, invalidFiles = [], inventory }) {
  const remote = parseInventory(inventory);
  const localByVersion = groupBy(local, "version");
  const remoteByVersion = groupBy(remote, "version");
  const localByName = groupBy(local, "name");
  const remoteByName = groupBy(remote, "name");
  const results = [];

  for (const version of [...remoteByVersion.keys()].sort(compareText)) {
    const remoteEntries = remoteByVersion.get(version);
    const localFiles = localByVersion.get(version) ?? [];
    if (remoteEntries.length > 1 || localFiles.length > 1) {
      results.push(result("ambiguous_duplicate_version", version, remoteEntries, localFiles));
      continue;
    }

    const remoteEntry = remoteEntries[0];
    if (localFiles.length === 1) {
      const localFile = localFiles[0];
      const nameMatches = remoteEntry.name === localFile.name;
      const status = !remoteEntry.checksum
        ? "same_version_checksum_unavailable"
        : remoteEntry.checksum === localFile.checksum
          ? "same_version_same_hash"
          : "checksum_conflict";
      results.push(result(status, version, remoteEntries, localFiles, { name_matches: nameMatches }));
      continue;
    }

    const nameCandidates = localByName.get(remoteEntry.name) ?? [];
    if (nameCandidates.length > 0) {
      const repeatedRemoteName = (remoteByName.get(remoteEntry.name) ?? []).length > 1;
      const status = nameCandidates.length > 1 || repeatedRemoteName
        ? "ambiguous_name_only_candidates"
        : "name_only_candidate_not_equivalent";
      results.push(result(status, version, remoteEntries, nameCandidates));
    } else {
      results.push(result("remote_entry_without_local_file", version, remoteEntries));
    }
  }

  for (const version of [...localByVersion.keys()].sort(compareText)) {
    if (remoteByVersion.has(version)) continue;
    const localFiles = localByVersion.get(version);
    results.push(result(localFiles.length > 1 ? "ambiguous_duplicate_version" : "local_entry_not_in_inventory", version, [], localFiles));
  }

  for (const invalid of invalidFiles) {
    results.push({ version: null, status: "invalid_local_filename", filename: invalid.filename, reason: invalid.reason });
  }

  results.sort((a, b) => compareText(a.version ?? "", b.version ?? "") || compareText(a.status, b.status) || compareText(a.filename ?? "", b.filename ?? ""));
  const counts = Object.fromEntries(STATUS_ORDER.map((status) => [status, results.filter((item) => item.status === status).length]));
  const needsReview = results.some((item) => item.status !== "same_version_same_hash" || item.name_matches === false);
  const exactMatches = results.filter((item) => item.status === "same_version_same_hash" && item.name_matches === true).length;
  const message = needsReview
    ? `Comparison complete: ${results.length - exactMatches} record(s) need review. No migrations were applied.`
    : `All ${exactMatches} inventory record(s) have exact version and SHA-256 matches. No migrations were applied.`;

  return {
    local_file_count: local.length + invalidFiles.length,
    inventory_entry_count: remote.length,
    counts,
    results,
    needs_review: needsReview,
    message,
    exit_code: needsReview ? 1 : 0,
  };
}

function parseArguments(args) {
  const options = { inventoryPath: null, migrationsDirectory: resolve("supabase/migrations"), json: false, help: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--inventory" || arg === "--migrations-dir") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${arg}.`);
      if (arg === "--inventory") options.inventoryPath = resolve(value);
      else options.migrationsDirectory = resolve(value);
      index += 1;
    } else throw new Error(`Unknown option: ${arg}.`);
  }
  if (!options.help && !options.inventoryPath) throw new Error("An explicit offline inventory is required with --inventory.");
  return options;
}

function usage() {
  return [
    "Usage: node scripts/compare-supabase-migration-history.mjs --inventory <offline.json> [--migrations-dir <directory>] [--json]",
    "Reads local migration filenames/bytes and a JSON array of version/name/optional checksum records. It never connects to Supabase or applies migrations.",
  ].join("\n");
}

export function formatReport(report, json = false) {
  if (json) return JSON.stringify(report, null, 2);
  const lines = [
    "Offline Supabase migration history comparison",
    `Local SQL files: ${report.local_file_count}`,
    `Offline inventory records: ${report.inventory_entry_count}`,
  ];
  for (const status of STATUS_ORDER) {
    if (report.counts[status]) lines.push(`${status}: ${report.counts[status]}`);
  }
  for (const item of report.results) {
    const inventoryNames = item.inventory_entries?.map((entry) => entry.name).join(",") || "—";
    const localNames = item.local_files?.map((file) => `${file.version}_${file.name}`).join(",") || "—";
    const nameNote = item.name_matches === false ? " (names differ)" : "";
    lines.push(`${item.status} ${item.version ?? item.filename}: inventory=${inventoryNames} local=${localNames}${nameNote}`);
  }
  lines.push(report.message);
  return lines.join("\n");
}

export async function runCli(args = process.argv.slice(2), io = process) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    io.stderr.write(`${error.message}\n${usage()}\n`);
    return 2;
  }
  if (options.help) {
    io.stdout.write(`${usage()}\n`);
    return 0;
  }

  try {
    const inventoryText = await readFile(options.inventoryPath, "utf8");
    let inventory;
    try { inventory = JSON.parse(inventoryText); }
    catch { throw new Error("Offline inventory is not valid JSON."); }
    const { local, invalidFiles } = await readLocalMigrationFiles(options.migrationsDirectory);
    const report = compareMigrationHistory({ local, invalidFiles, inventory });
    io.stdout.write(`${formatReport(report, options.json)}\n`);
    return report.exit_code;
  } catch (error) {
    io.stderr.write(`${error.message}\n`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli().then((code) => { process.exitCode = code; });
}
