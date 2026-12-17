import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { compareBitgetLocalState } from "../scripts/lib/bitget-listing-local-state.mjs";

const version = "tidelight.bitget-listing-observation/v1";
const clock = minute => ({ observedAt: `2026-12-17T00:0${minute}:00.000Z`, providerTimestamp: `2026-12-17T00:0${minute}:05.000Z` });
const state = minute => ({ schemaVersion: version, clocks: { SPOT: clock(minute) }, lastGoodEntries: {} });
const event = Object.freeze({ category: "SPOT", nativeSymbol: "NEWUSDT", delistingStatus: "unverified", kind: "first_seen" });
function output(rev, events, sources = { SPOT: "available", "USDT-FUTURES": "unavailable" }) {
  return { state: state(rev), events, sources };
}
async function statePath(t) {
  const dir = await mkdtemp(join(tmpdir(), "tidelight-local-state-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "local.tidelight-observations.json");
}

test("an initial scope captures state without claiming every known listing is new; a later observation yields only eligible changes", async t => {
  const path = await statePath(t);
  const first = await compareBitgetLocalState(path, prior => {
    assert.equal(prior, null);
    return output(1, [event]);
  });
  assert.deepEqual(first.baselineScopes, ["SPOT"]);
  assert.deepEqual(first.changes, []);
  assert.equal(first.saved, true);
  const second = await compareBitgetLocalState(path, prior => {
    assert.deepEqual(prior, state(1));
    return output(2, [event]);
  });
  assert.deepEqual(second.baselineScopes, []);
  assert.deepEqual(second.changes, [event]);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")), state(2));
});

test("outage, callback failure and repeated clocks never overwrite the local state", async t => {
  const path = await statePath(t);
  await compareBitgetLocalState(path, () => output(2, []));
  const original = await readFile(path, "utf8");
  for (const candidate of [output(3, [event], { SPOT: "rate_limited" }), output(2, [event]), output(1, [event])]) {
    const status = await compareBitgetLocalState(path, () => candidate);
    assert.equal(status.saved, false);
    assert.equal(status.changes.length, 0);
    assert.equal(await readFile(path, "utf8"), original);
  }
  await assert.rejects(compareBitgetLocalState(path, () => { throw new Error("provider error"); }), /provider error/);
  assert.equal(await readFile(path, "utf8"), original);
});

test("refuses unrelated JSON, symlinks and malformed state without a provider call or replacing any file", async t => {
  const p = await statePath(t);
  let calls = 0;
  const observe = () => { calls++; return output(2, []); };
  const notState = '{"project":"wrong file"}';
  await writeFile(p, notState);
  await assert.rejects(compareBitgetLocalState(p, observe), /state|schema/i);
  assert.equal(await readFile(p, "utf8"), notState);
  const link = p.replace("local.", "link.");
  await symlink(p, link);
  await assert.rejects(compareBitgetLocalState(link, observe), /ELOOP|symbolic|file/i);
  assert.equal(calls, 0);
});

test("a concurrent read refuses the same named state rather than erasing the other observer", async t => {
  const p = await statePath(t);
  let start, finish;
  const entered = new Promise(resolve => { start = resolve; });
  const release = new Promise(resolve => { finish = resolve; });
  const pending = compareBitgetLocalState(p, async () => { start(); await release; return output(1, []); });
  await entered;
  try {
    await assert.rejects(compareBitgetLocalState(p, () => output(2, [])), /already running/i);
  } finally {
    finish();
    await pending;
  }
  assert.deepEqual(JSON.parse(await readFile(p, "utf8")), state(1));
});

test("does not replace a file created or edited by a noncooperating process during observation", async t => {
  const p = await statePath(t);
  await assert.rejects(compareBitgetLocalState(p, async () => {
    await writeFile(p, "foreign initial content");
    return output(1, []);
  }), /file changed/i);
  assert.equal(await readFile(p, "utf8"), "foreign initial content");

  await writeFile(p, JSON.stringify(state(2)));
  await assert.rejects(compareBitgetLocalState(p, async () => {
    await writeFile(p, "foreign update");
    return output(3, []);
  }), /file changed/i);
  assert.equal(await readFile(p, "utf8"), "foreign update");
});
