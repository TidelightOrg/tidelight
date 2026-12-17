import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, rename, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { isMarketInstrumentDescriptorV1 } from "../../lib/market-instrument-schema.ts";

const categories = ["SPOT", "USDT-FUTURES"];
const version = "tidelight.bitget-listing-observation/v1";
const byteBudget = 16 * 1024 * 1024;

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
function isClock(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

function newerClock(incoming, previous) {
  return incoming && (!previous || (incoming.observedAt > previous.observedAt && incoming.providerTimestamp > previous.providerTimestamp));
}

function validState(value) {
  if (!object(value) || value.schemaVersion !== version || !object(value.clocks) || !object(value.lastGoodEntries)) return false;
  if (Object.keys(value.clocks).some(key => !categories.includes(key))) return false;
  for (const clock of Object.values(value.clocks)) {
    if (!object(clock) || !isClock(clock.observedAt) || !isClock(clock.providerTimestamp)) return false;
  }
  const entries = Object.entries(value.lastGoodEntries);
  if (entries.length > 16_000) return false;
  return entries.every(([id, entry]) => {
    if (!object(entry) || !isMarketInstrumentDescriptorV1(entry.instrument) || entry.instrument.id !== id) return false;
    const category = entry.instrument.venueProductId;
    if (!categories.includes(category) || entry.instrument.providerId !== "bitget" || entry.instrument.venueId !== "bitget"
        || entry.sourceId !== "bitget-catalog:" + category) return false;
    const scope = value.clocks[category];
    return Boolean(scope) && isClock(entry.observedAt) && isClock(entry.providerTimestamp)
      && entry.observedAt <= scope.observedAt && entry.providerTimestamp <= scope.providerTimestamp;
  });
}

async function fileStat(path) {
  return lstat(path).catch(error => { if (error.code === "ENOENT") return null; throw error; });
}

function sameFile(before, after) {
  return Boolean(after?.isFile()) && before.dev === after.dev && before.ino === after.ino && before.size === after.size
    && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs;
}

async function readState(path) {
  const pre = await fileStat(path);
  if (!pre) return { state: null, stamp: null };
  if (!pre.isFile() || pre.isSymbolicLink()) throw new Error("The observation state must be a regular file, not a symbolic link.");
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat();
    if (!sameFile(pre, stat)) throw new Error("The observation state file changed before reading.");
    if (stat.size > byteBudget) throw new Error("The observation state file exceeds the local size limit.");
    const buffer = Buffer.allocUnsafe(stat.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== stat.size) throw new Error("The observation state file changed while being read.");
    let state;
    try { state = JSON.parse(buffer.subarray(0, length).toString("utf8")); }
    catch { throw new Error("The observation state file is not valid JSON."); }
    if (!validState(state)) throw new Error("The file is not a supported Bitget listing observation state.");
    return { state, stamp: stat };
  } finally {
    await file.close();
  }
}

async function atomicState(path, state, stamp) {
  const data = JSON.stringify(state) + "\n";
  if (Buffer.byteLength(data) > byteBudget) throw new Error("The observation state exceeds the local size limit.");
  const temp = path + "." + randomUUID() + ".tmp";
  const writer = await open(temp, "wx", 0o600);
  try {
    try {
      await writer.writeFile(data, "utf8");
      await writer.sync();
    } finally {
      await writer.close();
    }
    if (stamp) {
      if (!sameFile(stamp, await fileStat(path))) throw new Error("The observation state file changed during the scan.");
      await rename(temp, path);
    } else {
      await link(temp, path).catch(error => {
        if (error.code === "EEXIST") throw new Error("The observation state file changed during the scan.");
        throw error;
      });
      await unlink(temp);
    }
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

export async function compareBitgetLocalState(input, observe) {
  const path = resolve(input);
  const lockPath = path + ".lock";
  const lock = await open(lockPath, "wx", 0o600).catch(error => {
    if (error.code === "EEXIST") throw new Error("Another observation is already running for this state file.");
    throw error;
  });
  try {
    const { state: previous, stamp } = await readState(path);
    const result = await observe(previous);
    if (!object(result?.sources) || !Array.isArray(result.events) || !validState(result.state)) {
      throw new Error("The observation returned malformed state.");
    }
    const advanced = categories.filter(scope => result.sources[scope] === "available" && newerClock(result.state.clocks[scope], previous?.clocks[scope]));
    const baselineScopes = advanced.filter(scope => !previous?.clocks[scope]);
    const changes = result.events.filter(event => advanced.includes(event.category) && !baselineScopes.includes(event.category));
    if (advanced.length) {
      for (const scope of categories.filter(scope => !advanced.includes(scope))) {
        const old = previous?.clocks[scope], current = result.state.clocks[scope];
        if (old?.observedAt !== current?.observedAt || old?.providerTimestamp !== current?.providerTimestamp) {
          throw new Error("The observation tried to replace a scope without a new verified clock.");
        }
      }
      await atomicState(path, result.state, stamp);
    }
    return { result, changes, baselineScopes, saved: advanced.length > 0 };
  } finally {
    await lock.close();
    await unlink(lockPath).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
}
