import { DatabaseSync } from "node:sqlite";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import { openSyntheticListingCanary } from "./lib/bitget-synthetic-listing-store.mjs";

const demoTime = Date.parse("2026-12-18T00:00:00.000Z");
const applicationId = 0x544c5359;
const stateName = "synthetic-listing.sqlite";
const identity = { providerId: "bitget", venueId: "bitget", venueProductId: "SPOT", nativeInstrumentId: "SYNTHETICUSDT" };

function fixture(tick, venueStatus) {
  const at = new Date(tick).toISOString();
  return {
    integrity: { SPOT: "clear", "USDT-FUTURES": "clear" },
    sourceStatus: { spot: "available", usdtFutures: "unavailable", reality: "unavailable" },
    instruments: [{ instrument: {
      schemaVersion: "tidelight.market-instrument/v1", id: buildMarketInstrumentId(identity),
      instrumentType: "stock_token", ...identity,
      underlying: null, sector: null, baseUnit: null, priceUnit: null, quoteCurrency: "USD",
      settlementCurrency: null, venueStatus, contract: null,
      riskFlags: ["tokenized", "underlying_unverified", "eligibility_unverified"],
      evidence: [{ kind: "catalog", publisher: "Bitget", recordId: "SPOT:SYNTHETICUSDT",
        sourceUrl: "https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=SYNTHETICUSDT",
        observedAt: at, providerTimestamp: at, effectiveAt: null }],
    } }],
  };
}

async function trustedDirectory(directory) {
  const uid = process.getuid?.();
  if (!Number.isInteger(uid) || await realpath(directory) !== directory) {
    throw new Error("Use a canonical directory on a trusted POSIX filesystem");
  }
  for (let path = directory;; path = dirname(path)) {
    const info = await lstat(path);
    const stickyRoot = info.uid === 0 && (info.mode & 0o1000) !== 0;
    if (!info.isDirectory() || (info.uid !== 0 && info.uid !== uid) || ((info.mode & 0o022) !== 0 && !stickyRoot)) {
      throw new Error("Unsafe directory ancestry for the synthetic replay");
    }
    if (dirname(path) === path) return uid;
  }
}

async function checkedFile(directory, path, expected) {
  const uid = await trustedDirectory(directory);
  const dir = await lstat(directory);
  const file = await lstat(path);
  if (dir.uid !== uid || file.uid !== uid || !file.isFile() || file.nlink !== 1 ||
      (dir.mode & 0o077) !== 0 || (file.mode & 0o077) !== 0 ||
      (expected && (expected.dev !== file.dev || expected.ino !== file.ino ||
        expected.dirDev !== dir.dev || expected.dirIno !== dir.ino))) {
    throw new Error("Expected the same owner-only synthetic directory and database");
  }
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const sidecar = await lstat(path + suffix).catch(error => {
      if (error?.code === "ENOENT") return null;
      throw error;
    });
    if (sidecar) throw new Error("Unexpected SQLite sidecar; leave the demo database untouched");
  }
  return { dev: file.dev, ino: file.ino, dirDev: dir.dev, dirIno: dir.ino };
}

async function assertDemoFile(directory, path) {
  const fingerprint = await checkedFile(directory, path);
  const probe = new DatabaseSync(path, { readOnly: true });
  try {
    if (probe.prepare("PRAGMA application_id").get().application_id !== applicationId ||
        probe.prepare("PRAGMA journal_mode").get().journal_mode !== "delete") {
      throw new Error("Refusing a database that does not match the synthetic replay format");
    }
  } finally {
    probe.close();
  }
  return checkedFile(directory, path, fingerprint);
}

const [mode, action, target, ...extra] = process.argv.slice(2);
if (mode !== "--synthetic" || !["seed", "observe"].includes(action) || !target || extra.length) {
  console.error("Usage: node scripts/replay-synthetic-bitget-listing.mjs --synthetic seed|observe NEW_PRIVATE_DIRECTORY");
  process.exitCode = 2;
} else {
  const directory = resolve(target), path = join(directory, stateName);
  const clock = demoTime + (action === "seed" ? 0 : 60_000);
  let store, pendingConnection;
  try {
    if (action === "seed") {
      await trustedDirectory(dirname(directory));
      await mkdir(directory, { mode: 0o700 });
      const handle = await open(path, "wx", 0o600);
      await handle.close();
      await checkedFile(directory, path);
      const db = new DatabaseSync(path);
      try {
        db.exec("PRAGMA application_id = " + applicationId);
      } finally {
        db.close();
      }
    }
    const fingerprint = await assertDemoFile(directory, path);
    pendingConnection = new DatabaseSync(path);
    await checkedFile(directory, path, fingerprint);
    store = openSyntheticListingCanary(path, Date.now, 10_000, () => clock, pendingConnection, action === "seed");
    pendingConnection = undefined;
    if (action === "observe" && store.read() === null) throw new Error("The synthetic baseline has not been seeded");
    const result = await store.observe({
      enabled: true, loadCatalog: () => fixture(clock, action === "seed" ? "online" : "offline"),
    });
    const report = result.report;
    console.log(JSON.stringify({
      mode: "synthetic-only", action, status: result.status, revision: store.read()?.revision ?? null,
      baselined: report?.baselinedNow ?? [], changeCount: report?.changeCount ?? 0,
      statusChanges: report?.changes.map(event => [event.previousStatus, event.status]) ?? [],
      confirmedDelistings: 0,
    }));
    if (!["committed", "no_evidence"].includes(result.status)) process.exitCode = 1;
  } catch (error) {
    console.error("Synthetic replay refused: " + (error instanceof Error ? error.message : "unavailable"));
    process.exitCode = 1;
  } finally {
    store?.close();
    pendingConnection?.close();
  }
}
