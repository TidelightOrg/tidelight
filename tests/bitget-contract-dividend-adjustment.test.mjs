import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BITGET_META_DIVIDEND_NOTICE,
  BITGET_META_DIVIDEND_NOTICE_RETRIEVED_AT,
  BITGET_META_DIVIDEND_SOURCE_URL,
  evaluateContractDividendAdjustmentNotices,
  getContractDividendAdjustmentCardViewModel,
  META_ISSUER_DIVIDEND_TERMS,
} from "../lib/bitget-contract-dividend-adjustment.ts";

const notice = () => structuredClone(BITGET_META_DIVIDEND_NOTICE);
const startMs = Date.parse("2026-12-12T01:00:00.000Z");

test("Bitget and SEC identity evidence is explicit and kept separate from the venue contract", () => {
  const current = notice();
  assert.equal(current.contract.symbol, "METAUSDT");
  assert.equal(current.contract.underlyingAssetId, "us-equity:cik-0001326801");
  assert.deepEqual(current.contract.identityEvidence.map(({ source }) => [source.organization, source.recordId]), [
    ["Bitget", "METAUSDT"],
    ["U.S. Securities and Exchange Commission", "CIK0001326801"],
  ]);
  assert.ok(current.contract.identityEvidence[0].matchedClaims.includes("baseCoin=META"));
  assert.ok(current.contract.identityEvidence[1].matchedClaims.includes("ticker=META"));
  assert.equal(current.contract.identityEvidence[0].source.requestTimeMs, 1797023839656);
  assert.equal(current.contract.identityEvidence[0].source.digestRepresentation, "not_captured");
  assert.equal(current.contract.identityEvidence[1].source.retrievedAt, null);
  assert.equal(current.contract.identityEvidence[1].source.contentSha256, null);
  assert.notEqual(current.contract.symbol, current.contract.underlyingAssetId);

  const mismatchedIssuer = notice();
  mismatchedIssuer.contract.identityEvidence[1].matchedClaims = ["CIK=0000000000", "issuer=Wrong issuer", "ticker=META", "exchange=Nasdaq"];
  assert.equal(evaluateContractDividendAdjustmentNotices([mismatchedIssuer], startMs - 1).status, "invalid_notice");
});

test("notice preserves provisional terms, separate date-only ex-date, and UTC+8 processing schedule", () => {
  const current = notice();
  assert.equal(current.underlyingDividend.amountPerShare, "0.52");
  assert.equal(current.underlyingDividend.termsStatus, "provisional");
  assert.equal(current.underlyingDividend.finalTermsEvidence, null);
  assert.equal(current.underlyingDividend.exDate, "2026-12-14");
  assert.equal(current.underlyingDividend.exDatePrecision, "date_only");
  assert.equal(current.underlyingDividend.exDateTimeZoneLabel, "ET");
  assert.equal(current.venueAdjustment.scheduledAtMs, startMs);
  assert.equal(new Date(current.venueAdjustment.scheduledAtMs).toISOString(), "2026-12-12T01:00:00.000Z");
  assert.equal(current.observation, null);
  assert.equal(getContractDividendAdjustmentCardViewModel([current], startMs - 1).visibleIssuerTerms.amountPerShare, "0.525");
  assert.equal(META_ISSUER_DIVIDEND_TERMS.amountPerShare, "0.525");
  assert.equal(META_ISSUER_DIVIDEND_TERMS.recordDate, "2026-12-14");
  assert.equal(META_ISSUER_DIVIDEND_TERMS.recordDateTiming, "close of business");
  assert.equal(META_ISSUER_DIVIDEND_TERMS.payableDate, "2026-12-22");
  assert.equal(META_ISSUER_DIVIDEND_TERMS.source.contentSha256, null);
  assert.ok(META_ISSUER_DIVIDEND_TERMS.matchedClaims.includes("release date=2026-12-03"));
  assert.equal(evaluateContractDividendAdjustmentNotices([current], startMs - 1).status, "scheduled");
  assert.equal(evaluateContractDividendAdjustmentNotices([current], startMs).status, "not_observed");

  const unsupportedFinalStatus = notice();
  unsupportedFinalStatus.underlyingDividend.termsStatus = "final";
  assert.equal(evaluateContractDividendAdjustmentNotices([unsupportedFinalStatus], startMs - 1).status, "invalid_notice");
});

test("Bitget notice provenance discloses the extracted Markdown digest representation", () => {
  const source = BITGET_META_DIVIDEND_NOTICE.source;
  assert.equal(source.url, BITGET_META_DIVIDEND_SOURCE_URL);
  assert.equal(source.recordId, "12560603902650");
  assert.equal(source.retrievedAt, BITGET_META_DIVIDEND_NOTICE_RETRIEVED_AT);
  assert.equal(source.publishedAt, null);
  assert.match(source.contentSha256, /^[a-f0-9]{64}$/);
});

test("Bitget instrument requestTime is preserved; uncaptured SEC and issuer digests stay null", () => {
  const [bitgetIdentity, secIdentity] = BITGET_META_DIVIDEND_NOTICE.contract.identityEvidence;
  assert.equal(bitgetIdentity.source.providerTimestamp, "2026-12-11T21:17:19.656Z");
  assert.equal(bitgetIdentity.source.retrievedAt, "2026-12-11T21:17:19.656Z");
  assert.equal(bitgetIdentity.source.contentSha256, null);
  assert.equal(secIdentity.source.retrievedAt, null);
  assert.equal(secIdentity.source.providerTimestamp, null);
  assert.equal(META_ISSUER_DIVIDEND_TERMS.source.retrievedAt, null);
  assert.equal(META_ISSUER_DIVIDEND_TERMS.source.contentSha256, null);
});

test("user-facing card labels the separate schedules, provisional terms, issuer row, and no-settlement boundary", async () => {
  const component = await readFile(new URL("../app/ui/bitget-dividend-adjustment-card.tsx", import.meta.url), "utf8");
  const station = await readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
  const sourceModel = await readFile(new URL("../lib/bitget-contract-dividend-adjustment.ts", import.meta.url), "utf8");
  assert.doesNotMatch(sourceModel, /node:crypto/);
  assert.match(component, /Bitget processing start/);
  assert.match(component, /Underlying ex-date stated by Bitget/);
  assert.match(component, /Announced amount · provisional/);
  assert.match(component, /Record date is not the ex-date/);
  assert.match(component, /do not determine Bitget settlement/);
  assert.match(component, /funding-fee entry/);
  assert.match(component, /separate from recurring periodic funding/);
  assert.match(component, /does not establish share ownership or shareholder rights/);
  assert.match(component, /not an account-specific settlement confirmation/);
  assert.match(component, /no observation recorded/);
  assert.match(component, /detailsAvailable && notice/);
  assert.match(component, /symbol !== "METAUSDT"/);
  assert.match(station, /<DiscoveredPerpetualContext key=\{symbol\} symbol=\{symbol\} \/>\s*<BitgetDividendAdjustmentCard symbol=\{symbol\} \/>/);
  assert.doesNotMatch(component, /settlement complete|settled successfully/i);
  assert.doesNotMatch(component, /fetch\(/);
  const docs = await readFile(new URL("../docs/corporate-actions-readiness.md", import.meta.url), "utf8");
  assert.match(docs, /extracted Markdown UTF-8 body, not Bitget's raw HTTP response bytes/);
});

test("missing, stale, conflicting, and malformed notices fail closed", () => {
  assert.equal(evaluateContractDividendAdjustmentNotices([], startMs).status, "no_notice");
  const missingView = getContractDividendAdjustmentCardViewModel([], startMs);
  assert.equal(missingView.showDetails, false);
  assert.equal(missingView.visibleNotice, null);
  assert.equal(missingView.visibleIssuerTerms, null);

  const stale = notice();
  stale.source.retrievedAt = "2026-12-10T00:00:00.000Z";
  assert.equal(evaluateContractDividendAdjustmentNotices([stale], startMs).status, "stale_notice");
  const staleView = getContractDividendAdjustmentCardViewModel([stale], startMs);
  assert.equal(staleView.showDetails, false);
  assert.equal(staleView.visibleNotice, null);
  assert.equal(staleView.visibleIssuerTerms, null);

  const firstObservation = notice();
  firstObservation.observation = { noticeId: firstObservation.noticeId, kind: "processing_started", sourceClaim: "processing_started", observedAt: "2026-12-12T01:03:00Z" };
  const secondObservation = notice();
  secondObservation.observation = { ...firstObservation.observation, kind: "adjustment_recorded", sourceClaim: "adjustment_recorded" };
  assert.equal(evaluateContractDividendAdjustmentNotices([firstObservation, secondObservation], startMs + 60_000).status, "conflicting_notices");

  const revised = notice();
  revised.underlyingDividend.amountPerShare = "0.51";
  revised.source.contentSha256 = "9".repeat(64);
  assert.equal(evaluateContractDividendAdjustmentNotices([notice(), revised], startMs - 1).status, "conflicting_notices");
  const conflictingView = getContractDividendAdjustmentCardViewModel([notice(), revised], startMs - 1);
  assert.equal(conflictingView.showDetails, false);
  assert.equal(conflictingView.visibleNotice, null);
  assert.equal(conflictingView.visibleIssuerTerms, null);

  const wrongContract = notice();
  wrongContract.contract.symbol = "NVDUSDT";
  assert.equal(evaluateContractDividendAdjustmentNotices([wrongContract], startMs - 1).status, "invalid_notice");

  const invalidAmount = notice();
  invalidAmount.underlyingDividend.amountPerShare = "0.52 USD";
  assert.equal(evaluateContractDividendAdjustmentNotices([invalidAmount], startMs - 1).status, "invalid_notice");
});

test("an elapsed announced start without a source observation remains not observed", () => {
  const state = evaluateContractDividendAdjustmentNotices([notice()], startMs + 60 * 60 * 1000);
  assert.equal(state.status, "not_observed");
  assert.equal(state.notice.observation, null);
  assert.ok(!["settled", "complete", "completed"].includes(state.status));
});

test("a distinct source claim is required for an observation and processing is never completion", () => {
  const observed = notice();
  observed.observation = {
    noticeId: observed.noticeId,
    kind: "processing_started",
    sourceClaim: "processing_started",
    observedAt: "2026-12-12T01:03:00.000Z",
    source: {
      organization: "Bitget",
      url: "https://www.bitget.com/support/articles/synthetic-processing-observation-fixture",
      recordId: "synthetic-processing-observation-fixture",
      publishedAt: null,
      retrievedAt: "2026-12-12T01:05:00.000Z",
      contentSha256: "b".repeat(64),
    },
  };
  const state = evaluateContractDividendAdjustmentNotices([observed], Date.parse("2026-12-12T01:05:00.000Z"));
  assert.equal(state.status, "observed");
  assert.equal(state.observation.kind, "processing_started");
  assert.equal(state.observation.observedAt, "2026-12-12T01:03:00.000Z");
  assert.notEqual(state.status, "settled");
  assert.notEqual(state.status, "completed");
  assert.equal(getContractDividendAdjustmentCardViewModel([observed], Date.parse("2026-12-12T01:05:00.000Z")).evaluation.status, "observed");

  const wrongContractObservation = notice();
  wrongContractObservation.observation = { ...observed.observation, noticeId: "bitget-other-contract" };
  const unverified = evaluateContractDividendAdjustmentNotices([wrongContractObservation], Date.parse("2026-12-12T01:05:00.000Z"));
  assert.equal(unverified.status, "observation_unverified");

  const wrongSource = notice();
  wrongSource.observation = {
    ...observed.observation,
    source: { ...observed.observation.source, url: BITGET_META_DIVIDEND_SOURCE_URL, recordId: "12560603902650" },
  };
  assert.equal(evaluateContractDividendAdjustmentNotices([wrongSource], Date.parse("2026-12-12T01:05:00.000Z")).status, "observation_unverified");

  const retrievedInFuture = notice();
  retrievedInFuture.observation = {
    ...observed.observation,
    source: { ...observed.observation.source, retrievedAt: "2026-12-12T01:06:00.000Z" },
  };
  assert.equal(evaluateContractDividendAdjustmentNotices([retrievedInFuture], Date.parse("2026-12-12T01:05:00.000Z")).status, "observation_unverified");

  const retrievedTooEarly = notice();
  retrievedTooEarly.observation = {
    ...observed.observation,
    observedAt: "2026-12-12T01:06:00.000Z",
    source: { ...observed.observation.source, retrievedAt: "2026-12-12T01:05:00.000Z" },
  };
  assert.equal(evaluateContractDividendAdjustmentNotices([retrievedTooEarly], Date.parse("2026-12-12T01:07:00.000Z")).status, "observation_unverified");
});

test("Bitget observation and unknown-identity provenance URLs reject array coercion", () => {
  const observed = notice();
  observed.observation = {
    noticeId: observed.noticeId,
    kind: "processing_started",
    sourceClaim: "processing_started",
    observedAt: "2026-12-12T01:03:00.000Z",
    source: {
      organization: "Bitget",
      url: ["https://www.bitget.com/support/articles/synthetic-processing-observation-fixture"],
      recordId: "synthetic-processing-observation-fixture",
      publishedAt: null,
      retrievedAt: "2026-12-12T01:05:00.000Z",
      contentSha256: "b".repeat(64),
    },
  };
  assert.equal(evaluateContractDividendAdjustmentNotices([observed], Date.parse("2026-12-12T01:05:00.000Z")).status, "observation_unverified");

  const unknownIdentity = notice();
  unknownIdentity.contract.underlyingAssetId = null;
  unknownIdentity.contract.identityEvidence = [{
    source: {
      organization: "Synthetic identity fixture",
      url: ["https://example.test/issuer/identity"],
      recordId: "synthetic-identity-record",
      publishedAt: null,
      retrievedAt: null,
      providerTimestamp: null,
      requestTimeMs: null,
      contentSha256: null,
      digestRepresentation: "not_captured",
    },
    matchedClaims: ["ticker=unresolved"],
  }];
  assert.equal(evaluateContractDividendAdjustmentNotices([unknownIdentity], startMs - 1).status, "invalid_notice");
});

test("unresolved underlying identity withholds issuer terms and keeps evidence labels source-specific", async () => {
  const unresolved = notice();
  unresolved.contract.underlyingAssetId = null;
  unresolved.contract.identityEvidence = [{
    source: {
      organization: "Synthetic identity catalog",
      url: "https://example.test/synthetic/identity",
      recordId: "synthetic-identity-record",
      publishedAt: null,
      retrievedAt: null,
      providerTimestamp: null,
      requestTimeMs: null,
      contentSha256: null,
      digestRepresentation: "not_captured",
    },
    matchedClaims: ["ticker=META"],
  }];

  const view = getContractDividendAdjustmentCardViewModel([unresolved], startMs - 1);
  assert.equal(view.evaluation.status, "scheduled");
  assert.equal(view.showDetails, true);
  assert.equal(view.visibleNotice?.contract.underlyingAssetId, null);
  assert.equal(view.visibleIssuerTerms, null);

  const component = await readFile(new URL("../app/ui/bitget-dividend-adjustment-card.tsx", import.meta.url), "utf8");
  assert.ok(component.includes("notice.contract.underlyingAssetId === null"));
  assert.ok(component.includes("issuerTerms && <a href={META_ISSUER_DIVIDEND_TERMS.source.url}"));
  assert.ok(component.includes('item.source.organization === "U.S. Securities and Exchange Commission"'));
  assert.ok(component.includes('text("Identity evidence · ", "身份来源证据 · ")'));
  assert.ok(component.includes("+ item.source.organization"));
});
