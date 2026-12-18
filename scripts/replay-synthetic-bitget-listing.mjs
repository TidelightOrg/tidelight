import { DatabaseSync } from "node:sqlite";
import { chmod, lstat, mkdir, open } from "node:fs/promises";
import { resolve, join } from "node:path";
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

async function assertDemoFile(directory, path) {
  const dir = await lstat(directory);
  const file = await lstat(path);
  if (!dir.isDirectory() || !file.isFile() || file.nlink !== 1 || (dir.mode & 0o077) !== 0 || (file.mode & 0o077) !== 0) {
    throw new Error("Expected a private synthetic directory and a regular private database");
  }
  const probe = new DatabaseSync(path, { readOnly: true });
  try {
    if (probe.prepare("PRAGMA application_id").get().application_id !== applicationId) {
      throw new Error("Refusing to modify a database not created by this synthetic replay");
    }
  } finally {
    probe.close();
  }
}

const [mode, action, target, ...extra] = process.argv.slice(2);
if (mode !== "--synthetic" || !["seed", "observe"].includes(action) || !target || extra.length) {
  console.error("Usage: node scripts/replay-synthetic-bitget-listing.mjs --synthetic seed|observe NEW_PRIVATE_DIRECTORY");
  process.exitCode = 2;
} else {
  const directory = resolve(target), path = join(directory, stateName);
  const clock = demoTime + (action === "seed" ? 0 : 60_000);
  let store;
  try {
    if (action === "seed") {
      await mkdir(directory, { mode: 0o700 });
      const handle = await open(path, "wx", 0o600);
      await handle.close();
      await chmod(path, 0o600);
      const db = new DatabaseSync(path);
      try {
        db.exec("PRAGMA application_id = " + applicationId);
      } finally {
        db.close();
      }
    }
    await assertDemoFile(directory, path);
    store = openSyntheticListingCanary(path, Date.now, 10_000, () => clock);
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
  }
}
