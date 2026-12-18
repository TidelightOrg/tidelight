import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  auditBitgetDistributedDividendTranscript, BITGET_DISTRIBUTED_DIVIDEND_CAPTURE_SCHEMA,
  BITGET_DISTRIBUTED_DIVIDEND_SOURCE, MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES,
} from "../lib/bitget-distributed-dividend-audit.ts";
import { getPublishedBitgetActionLedger } from "../lib/bitget-corporate-action-ledger.ts";

const review = "2026-12-17T08:20:00.000Z";
const cutoff = Date.parse(review);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const row = (patch = {}) => ({
  venue: "Bitget", category: "USDT-FUTURES", productType: "stock_perpetual", contractSymbol: "EWYUSDT",
  underlyingExDateET: "2026-12-15", status: "distributed", settlementAt: "2026-12-15T09:03:00+08:00",
  amountPerShare: "16.09", currency: "USDT", ...patch,
});
const capture = (rows = [row()], patch = {}) => ({
  schema: BITGET_DISTRIBUTED_DIVIDEND_CAPTURE_SCHEMA, sourceUrl: BITGET_DISTRIBUTED_DIVIDEND_SOURCE, view: "distributed",
  capturedAt: "2026-12-17T08:15:00Z", reviewedAt: "2026-12-17T08:20:00Z", rows, ...patch,
});
const encode = value => Buffer.from(JSON.stringify(value, null, 2));
const run = (value, options = {}) => {
  const transcript = value instanceof Uint8Array ? value : encode(value);
  return auditBitgetDistributedDividendTranscript({ transcript, expectedSha256: digest(transcript), contract: "EWYUSDT", asOfMs: cutoff, ...options });
};

test("a hash-bound reviewed public transcript joins exactly without changing the original notice", () => {
  const bytes = encode(capture([row({ underlyingExDateET: "2026-09-15", settlementAt: "2026-09-15T01:00:00Z" }), row()]));
  const report = run(bytes);
  assert.deepEqual(report, {
    status: "matched_reviewed_transcript", noticeId: "12560603903194", contractSymbol: "EWYUSDT", underlyingExDateET: "2026-12-15",
    announcement: { sourceUrl: "https://www.bitget.com/support/articles/12560603903194", scheduledAt: "2026-12-15T01:00:00.000Z", statedAmount: "16.08", statedCurrency: "USD" },
    transcriptResult: { settlementAt: "2026-12-15T01:03:00.000Z", reportedAmountPerShare: "16.09", reportedCurrency: "USDT" },
    amountComparison: "different_units",
    evidence: {
      basis: "operator_transcribed_bitget_distributed_view", sourceUrl: BITGET_DISTRIBUTED_DIVIDEND_SOURCE, captureSha256: digest(bytes),
      capturedAt: "2026-12-17T08:15:00.000Z", reviewedAt: review,
    },
  });
  const live = getPublishedBitgetActionLedger("EWYUSDT");
  assert.equal(live.notices[0].status, "settlement_unobserved");
  assert.equal(live.notices[0].notice.reconciliation, null);
  assert.doesNotMatch(JSON.stringify(report), /positionId|paymentReceived|account|withdraw|execute/);
});

test("amount comparison preserves exact decimals and does not convert a different currency", () => {
  for (const [amountPerShare, currency, expected] of [
    ["16.080000000000", "USD", "equal_stated_amount"],
    ["16.080000000001", "USD", "different_stated_amount"],
    ["16.08", "USDT", "different_units"],
  ]) {
    const result = run(capture([row({ amountPerShare, currency })]));
    assert.equal(result.amountComparison, expected);
    assert.equal(result.transcriptResult.reportedAmountPerShare, amountPerShare);
  }
  const meta = run(capture([row({ contractSymbol: "METAUSDT", underlyingExDateET: "2026-12-14", settlementAt: "2026-12-12T01:05:00Z", amountPerShare: "0.520" })]), { contract: "METAUSDT" });
  assert.equal(meta.noticeId, "12560603902650");
  assert.equal(meta.transcriptResult.reportedAmountPerShare, "0.520");
});

test("a post-notice distributed row must be available by the as-of instant", () => {
  assert.deepEqual(run(capture(), { asOfMs: cutoff - 1 }), { status: "not_matched", reason: "capture_not_yet_reviewed" });
  assert.equal(run(capture(), { asOfMs: cutoff }).status, "matched_reviewed_transcript");
  assert.equal(run(capture([row({ settlementAt: "2026-12-15T00:59:59.999Z" })])).reason, "settlement_before_notice_schedule");
  assert.equal(run(capture([row({ settlementAt: "2026-12-15T01:00:00.000Z" })])).status, "matched_reviewed_transcript");
  assert.equal(run(capture([row({ settlementAt: "2026-12-17T08:15:00.001Z" })])).reason, "invalid_transcript");
  assert.equal(run(capture([row({ settlementAt: "2026-12-17T08:15:00.000Z" })])).status, "matched_reviewed_transcript");
  const early = capture([row()], { capturedAt: "2026-12-15T08:15:00Z", reviewedAt: "2026-12-15T08:20:00Z" });
  assert.equal(run(early, { asOfMs: Date.parse("2026-12-15T08:20:00Z") }).reason, "notice_not_available");
});

test("missing or conflicting ex-date rows never become a settlement", () => {
  for (const rows of [[], [row({ underlyingExDateET: "2026-12-16" })]]) {
    assert.equal(run(capture(rows)).reason, "no_exact_event");
  }
  for (const rows of [[row(), row()], [row(), row({ amountPerShare: "19.01" })], [row({ settlementAt: "2026-12-15T01:19:00Z" }), row()]]) {
    assert.equal(run(capture(rows)).reason, "ambiguous_event");
    assert.equal(run(capture(rows.toReversed())).reason, "ambiguous_event");
  }
});

test("does not substitute another venue, category, account record, or status", () => {
  for (const bad of [
    { venue: "OKX" }, { category: "USDC-FUTURES" }, { productType: "spot" }, { contractSymbol: "METAUSDT" },
    { contractSymbol: "EWYUSDT " }, { status: "pending" }, { status: "paid" }, { accountId: "synthetic" },
    { currency: "EUR" }, { amountPerShare: "-16.09" }, { amountPerShare: "0.000" }, { amountPerShare: "016.09" },
    { amountPerShare: 16.09 }, { amountPerShare: "16.0900000000001" }, { underlyingExDateET: "2026-02-30" },
    { settlementAt: "2026-12-15T09:03:00" }, { settlementAt: "2026-12-15T09:03:00-05:00" },
  ]) assert.equal(run(capture([row(bad)])).reason, "invalid_transcript", JSON.stringify(bad));

  for (const bad of [
    { view: "pending" }, { capturedAt: "2026-12-17T08:21:00Z" }, { reviewedAt: "2026-02-30T08:20:00Z" },
    { sourceUrl: BITGET_DISTRIBUTED_DIVIDEND_SOURCE + "?token=synthetic" },
    { sourceUrl: "https://www.bitget.com/support/articles/12560603903194" }, { accessToken: "synthetic" },
  ]) assert.equal(run(capture(undefined, bad)).reason, "invalid_transcript");
  assert.equal(run(capture([row({ contractSymbol: "NEWUSDT" })]), { contract: "NEWUSDT" }).reason, "notice_not_available");
  assert.equal(run(capture(), { contract: " ewyusdt " }).reason, "invalid_request");
});

test("rejects altered, oversized, duplicate-key, or malformed transcript bytes", () => {
  assert.equal(run(capture(), { expectedSha256: "a".repeat(64) }).reason, "digest_mismatch");
  assert.equal(run(Buffer.alloc(MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES + 1)).reason, "invalid_transcript");
  assert.equal(run(Buffer.from([0xff])).reason, "invalid_transcript");
  assert.equal(run(Buffer.from('{"what":"no"}')).reason, "invalid_transcript");
  const altered = encode(capture()).toString().replace('"amountPerShare": "16.09"', '"amountPerShare": "16.08", "amountPerShare": "16.09"');
  assert.equal(run(Buffer.from(altered)).reason, "invalid_transcript");
  const observed = Date.parse("2026-12-17T08:15:00Z");
  assert.equal(run(capture(Array.from({ length: 101 }, () => row({ settlementAt: new Date(observed).toISOString() })))).reason, "invalid_transcript");
});

test("CLI only reads a bounded local regular file and returns predictable status and exit codes", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "bitget-dividend-audit-"));
  try {
    const path = join(scratch, "synthetic.json");
    const bytes = encode(capture());
    await writeFile(path, bytes);
    const execute = (capturedPath, hash = digest(bytes), asOf = review) => spawnSync(process.execPath, [
      "scripts/audit-bitget-distributed-dividend.mjs", "--contract", "EWYUSDT", "--capture", capturedPath, "--sha256", hash, "--as-of", asOf,
    ], { encoding: "utf8", timeout: 4_000 });
    const valid = execute(path);
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(JSON.parse(valid.stdout).status, "matched_reviewed_transcript");
    const changed = execute(path, "0".repeat(64));
    assert.equal(changed.status, 1);
    assert.equal(JSON.parse(changed.stdout).reason, "digest_mismatch");
    assert.equal(execute(path, digest(bytes), "2026-02-30T08:20:00.000Z").status, 2);
    assert.equal(execute(join(scratch, "missing.json")).status, 1);
    const large = join(scratch, "large.json");
    await writeFile(large, Buffer.alloc(MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES + 1));
    assert.equal(execute(large).status, 1);
    const alias = join(scratch, "alias.json");
    await symlink(path, alias);
    assert.equal(execute(alias).status, 1);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
