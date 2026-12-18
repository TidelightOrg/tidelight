import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { chmod, mkdtemp, readFile, realpath, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openSyntheticListingCanary } from "../scripts/lib/bitget-synthetic-listing-store.mjs";
import { syntheticInstrument } from "./fixtures/market-instrument-registry.mjs";

const start = Date.parse("2026-12-18T00:00:00.000Z");
const leaseMs = 500;
const at = value => new Date(value).toISOString();

function syntheticCatalog(tick, venueStatus) {
  const category = "SPOT", nativeInstrumentId = "SYNTHETICUSDT";
  return {
    integrity: { SPOT: "clear", "USDT-FUTURES": "clear" },
    sourceStatus: { spot: "available", usdtFutures: "unavailable", reality: "unavailable" },
    instruments: [{ instrument: syntheticInstrument({
      providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId, venueStatus,
      evidence: [{ kind: "catalog", publisher: "Bitget",
        sourceUrl: `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=${nativeInstrumentId}`,
        recordId: category + ":" + nativeInstrumentId, observedAt: at(tick), providerTimestamp: at(tick), effectiveAt: null }],
    }) }],
  };
}
const syntheticScan = (canary, tick, venueStatus) => canary.observe({ enabled: true, loadCatalog: () => syntheticCatalog(tick, venueStatus) });

function setup(t) {
  let tick = start;
  const path = `file:synthetic-listing-${randomUUID()}?mode=memory&cache=shared`;
  const open = () => {
    const handle = openSyntheticListingCanary(path, () => tick, leaseMs);
    t.after(() => handle.close());
    return handle;
  };
  return { open, path, advance: amount => (tick += amount), now: () => tick };
}

function pause() {
  let send;
  const wait = new Promise(resolve => { send = resolve; });
  return { wait, send };
}

test("default-off synthetic canary does not create a lease or load a catalog", async t => {
  const s = setup(t), canary = s.open(), raw = new DatabaseSync(s.path);
  t.after(() => raw.close());
  assert.deepEqual(await canary.observe({ loadCatalog: () => assert.fail("unexpected catalog") }), { status: "disabled" });
  assert.equal(canary.read(), null);
  assert.equal(raw.prepare("SELECT lease_epoch FROM listing_canary WHERE id=1").get().lease_epoch, 0);
  assert.equal((await syntheticScan(canary, s.now(), "online")).status, "committed");
});

test("one active lease across independent connections skips a duplicate scan before its catalog", { timeout: 5000 }, async t => {
  const s = setup(t), first = s.open(), second = s.open(), hold = pause(), entered = pause();
  const inFlight = first.observe({ enabled: true, loadCatalog: async () => {
    entered.send();
    await hold.wait;
    return syntheticCatalog(s.now(), "online");
  } });
  await entered.wait;
  assert.deepEqual(await second.observe({ enabled: true, loadCatalog: () => assert.fail("duplicate scan") }), { status: "leased" });
  hold.send();
  assert.equal((await inFlight).status, "committed");
  assert.equal(second.read().revision, "1");
});

test("expired writer cannot commit or clear its successor's lease", async t => {
  const s = setup(t), first = s.open(), second = s.open(), third = s.open(), old = pause(), current = pause();
  const oldEntered = pause(), currentEntered = pause();
  const oldRun = first.observe({ enabled: true, loadCatalog: async () => {
    oldEntered.send();
    await old.wait;
    return syntheticCatalog(s.now(), "offline");
  } });
  await oldEntered.wait;
  s.advance(leaseMs);
  const freshRun = second.observe({ enabled: true, loadCatalog: async () => {
    currentEntered.send();
    await current.wait;
    return syntheticCatalog(s.now(), "online");
  } });
  await currentEntered.wait;
  old.send();
  assert.equal((await oldRun).status, "not_committed");
  assert.deepEqual(await third.observe({ enabled: true, loadCatalog: () => assert.fail() }), { status: "leased" });
  current.send();
  const fresh = await freshRun;
  assert.equal(fresh.status, "committed");
  assert.equal(first.read().revision, "1");
  assert.equal(Object.values(first.read().value.observation.lastGoodEntries)[0].instrument.venueStatus, "online");
});

test("malformed storage never resets a baseline or fetches new evidence", async t => {
  const s = setup(t), canary = s.open(), raw = new DatabaseSync(s.path);
  t.after(() => raw.close());
  await syntheticScan(canary, s.now(), "online");
  raw.exec("UPDATE listing_canary SET body='not-json' WHERE id=1");
  let loadCount = 0;
  assert.equal((await canary.observe({ enabled: true, loadCatalog() { ++loadCount; } })).status, "unavailable");
  assert.equal(loadCount, 0);
  assert.equal(raw.prepare("SELECT body FROM listing_canary WHERE id=1").get().body, "not-json");
});

test("retention clears only the latest report, not accepted state, and cannot race an active writer", async t => {
  const s = setup(t), first = s.open(), second = s.open(), hold = pause();
  await syntheticScan(first, s.now(), "online");
  const baseline = first.read().value.observation;
  s.advance(10);
  assert.equal(second.retainReportsFrom(s.now() - 10), false);
  const inFlight = first.observe({ enabled: true, loadCatalog: async () => {
    await hold.wait;
    return syntheticCatalog(s.now(), "online");
  } });
  assert.equal(second.retainReportsFrom(s.now()), false);
  hold.send();
  assert.equal((await inFlight).status, "committed");
  s.advance(10);
  assert.equal(second.retainReportsFrom(s.now()), true);
  const retained = first.read();
  assert.equal(Object.hasOwn(retained.value, "report"), false);
  assert.deepEqual(retained.value.baselined, { SPOT: true });
  assert.deepEqual(Object.keys(retained.value.observation.lastGoodEntries), Object.keys(baseline.lastGoodEntries));
  const later = await syntheticScan(second, s.now(), "offline");
  assert.equal(later.status, "committed");
  assert.equal(later.report.changes[0].previousStatus, "online");
  assert.equal(later.report.changes[0].delistingStatus, "unverified");
  assert.equal(later.report.confirmedDelistings, 0);
});

test("filesystem-backed synthetic baseline survives closing all database connections", async t => {
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), "tidelight-listing-canary-"));
  } catch (error) {
    if (error?.code === "EROFS" && process.env.CI !== "true") return t.skip("read-only local filesystem");
    throw error;
  }
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "synthetic.sqlite");
  let tick = start;
  const first = openSyntheticListingCanary(path, () => tick, leaseMs);
  try {
    assert.equal((await syntheticScan(first, tick, "online")).status, "committed");
  } finally {
    first.close();
  }
  tick += 2;
  const second = openSyntheticListingCanary(path, () => tick, leaseMs);
  try {
    assert.equal(second.read().revision, "1");
    const next = await syntheticScan(second, tick, "offline");
    assert.equal(next.status, "committed");
    assert.equal(next.report.changes[0].previousStatus, "online");
  } finally {
    second.close();
  }
});

test("explicit offline CLI proves baseline, follow-up and replay across separate processes", async t => {
  let root;
  try {
    root = await mkdtemp(join(tmpdir(), "tidelight-listing-cli-"));
  } catch (error) {
    if (error?.code === "EROFS" && process.env.CI !== "true") return t.skip("read-only local filesystem");
    throw error;
  }
  t.after(() => rm(root, { recursive: true, force: true }));
  root = await realpath(root);
  const path = join(root, "demo");
  const script = fileURLToPath(new URL("../scripts/replay-synthetic-bitget-listing.mjs", import.meta.url));
  const atPath = (target, ...args) => spawnSync(process.execPath, [script, ...args, target], { encoding: "utf8", timeout: 5_000 });
  const run = (...args) => atPath(path, ...args);
  assert.equal(run("seed").status, 2);
  const first = run("--synthetic", "seed");
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout), {
    mode: "synthetic-only", action: "seed", status: "committed", revision: "1", baselined: ["SPOT"],
    changeCount: 0, statusChanges: [], confirmedDelistings: 0,
  });
  assert.equal(run("--synthetic", "seed").status, 1);
  const second = run("--synthetic", "observe");
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(JSON.parse(second.stdout), {
    mode: "synthetic-only", action: "observe", status: "committed", revision: "2", baselined: [],
    changeCount: 1, statusChanges: [["online", "offline_or_maintenance"]], confirmedDelistings: 0,
  });
  const third = run("--synthetic", "observe");
  assert.equal(third.status, 0, third.stderr);
  assert.equal(JSON.parse(third.stdout).status, "no_evidence");
  assert.equal(JSON.parse(third.stdout).revision, "2");

  const dbPath = join(path, "synthetic-listing.sqlite");
  const before = await readFile(dbPath);
  const linkedRoot = join(root, "linked-parent");
  await symlink(root, linkedRoot);
  assert.equal(atPath(join(linkedRoot, "demo"), "--synthetic", "observe").status, 1);
  for (const suffix of ["-journal", "-wal", "-shm"]) {
    await writeFile(dbPath + suffix, "synthetic marker", { mode: 0o600 });
    assert.equal(run("--synthetic", "observe").status, 1);
    assert.equal((await readFile(dbPath + suffix, "utf8")), "synthetic marker");
    await unlink(dbPath + suffix);
  }
  await chmod(dbPath, 0o644);
  assert.equal(run("--synthetic", "observe").status, 1);
  await chmod(dbPath, 0o600);
  assert.deepEqual(await readFile(dbPath), before);
  const fd = new DatabaseSync(dbPath);
  try { fd.exec("PRAGMA application_id=0"); }
  finally { fd.close(); }
  const foreign = await readFile(dbPath);
  assert.equal(run("--synthetic", "observe").status, 1);
  assert.deepEqual(await readFile(dbPath), foreign);
});
