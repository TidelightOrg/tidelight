import test from "node:test";
import assert from "node:assert/strict";
import { getBitgetCatalogObservation, resetBitgetInstrumentCatalogCache } from "../lib/bitget-instrument-catalog.ts";
import { bitgetTokenIssuerEvidence, readResearchThreadScope, resolveResearchThread, restoreResearchThreadScope, scopeResearchMarket } from "../lib/research-market-scope.ts";
import { researchOutlookParity, tokenGuidanceParity } from "./fixtures/research-answer-parity.mjs";

const scope = (patch = {}) => scopeResearchMarket({
  question: researchOutlookParity.followUp, tickers: ["NVDA"], contracts: ["NVDAUSDT", "AMDUSDT", "RDDTUSDT"],
  previousQuestion: tokenGuidanceParity.priorQuestion, issuerOutlook: true, ...patch,
});

test("token context promotes company guidance only across a single specific matching token", () => {
  for (const previousQuestion of ["rNVDA outlook", "rNVDAUSDT outlook", "What is r-nvda on Bitget?", "What is r NVDA?", "What is the outlook for rNVDA on Bitget.", "On Bitget, how did rNVDA trade today?", "Tell me about Bitget’s rNVDA", "rNVDA (Bitget)"]) {
    assert.deepEqual(scope({ previousQuestion }), { kind: "token_issuer_outlook", ticker: "NVDA" }, previousQuestion);
  }
  for (const previousQuestion of ["rAMD outlook", "rNVDA and rAMD", "rUNKNOWN outlook", "rNVDA and rUNKNOWN",
    "rNVDA on OKX", "rNVDA via KuCoin", "rNVDA on another venue", "Tokenized shares", "rNVDA and AMD", "rNVDA token on Kraken",
    "What about Kraken’s rNVDA?", "On Binance, what happened to rNVDA?", "rNVDA (OKX)", "rNVDA on Bitget and rNVDA on Bybit"]) {
    assert.deepEqual(scope({ previousQuestion }), { kind: "token_issuer_outlook", ticker: null }, previousQuestion);
  }
  for (const tickers of [["AMD"], ["NVDA", "AMD"], []]) assert.equal(scope({ tickers }).ticker, null);
  assert.deepEqual(scope({ previousQuestion: "RDDTUSDT outlook" }), { kind: "unresolved_context" });
  assert.deepEqual(scope({ previousQuestion: "RDDTUSDT outlook", tickers: ["RDDT"] }), { kind: "issuer" });
  assert.deepEqual(scope({ previousQuestion: "NVDA earnings outlook" }), { kind: "issuer" });
});

test("plain market follow-ups stay about the token and fresh named issuer questions do not borrow its scope", () => {
  for (const question of ["How did it trade?", "What was rNVDA's outlook?", "What happened on the tokenized market?", "How did rUNKNOWN trade?"]) {
    assert.deepEqual(scope({ question, issuerOutlook: false }), { kind: "tokenized" }, question);
  }
  assert.deepEqual(scope({ question: "What changed for NVDA's ordinary shares?" }), { kind: "issuer" });
  assert.deepEqual(scope({ question: "What changed for AMD's ordinary shares?", tickers: ["AMD"] }), { kind: "issuer" });
  assert.deepEqual(scope({ question: "What about the common stock?", issuerOutlook: false }), { kind: "issuer" });
  assert.deepEqual(scope({ previousQuestion: "What is rUNKNOWN?", question: "What about the common stock?", issuerOutlook: false }), { kind: "tokenized" });
});

test("the bridge accepts only the exact Bitget spot listing and stock reference, with bounded clocks", () => {
  const now = Date.parse(researchOutlookParity.asOf);
  const verify = (modify, ticker = "NVDA") => {
    const entry = structuredClone(tokenGuidanceParity.catalog);
    modify?.(entry, entry.instruments[0].instrument, entry.instruments[0].sourceRecord);
    return bitgetTokenIssuerEvidence(entry, ticker, now);
  };
  const proof = verify();
  assert.equal(proof.url, tokenGuidanceParity.tokenSource);
  assert.equal(proof.publishedAt, null);
  assert.match(proof.snippet, /21:24:58.000Z/);
  assert.equal(verify(null, "AMD"), null);
  assert.ok(verify((_cat, leg, raw) => { leg.baseUnit = raw.baseCoin = "RNVDA"; }));
  for (const alter of [
    cat => { cat.integrity.SPOT = "identity_conflict"; },
    cat => { cat.sourceStatus.reality = "stale"; },
    cat => { cat.sourceStatus.spot = "rate_limited"; },
    cat => { cat.instruments.push(cat.instruments[0]); },
    (_cat, leg) => { leg.venueProductId = "USDT-FUTURES"; },
    (_cat, leg) => { leg.instrumentType = "stock_token"; },
    (_cat, leg) => { leg.underlying.symbol = "AMD"; },
    (_cat, leg) => { leg.underlying.assetClass = "etf"; },
    (_cat, leg) => { leg.riskFlags.push("underlying_unverified"); },
    (_cat, leg) => { leg.baseUnit = "RNVDA "; },
    (_cat, _leg, raw) => { raw.underlyingCode = "AMD"; },
    (_cat, _leg, raw) => { raw.baseCoin = "RNVDA"; },
    (_cat, _leg, raw) => { raw.isin = "US00662G1040"; },
    (_cat, _leg, raw) => { raw.isReality = "no"; },
    (_cat, leg) => { leg.evidence[0].effectiveAt = "2026-11-17T21:25:01.000Z"; },
    (_cat, leg) => { leg.evidence[0].observedAt = "2026-11-17T21:25:01.000Z"; },
    (_cat, leg) => { leg.evidence[1].providerTimestamp = "2026-11-17T21:25:01.000Z"; },
    (_cat, leg) => { leg.evidence[1].providerTimestamp = "2026-11-17T15:24:58.000Z"; },
    (_cat, leg) => { leg.evidence[1].providerTimestamp = null; },
    (_cat, leg) => { leg.evidence[1].providerTimestamp = "2026-11-17T21:24:58.000000001Z"; },
    (_cat, leg) => { leg.evidence[1].sourceUrl = leg.evidence[1].sourceUrl.replace("RNVDAUSDT", "RAMDUSDT"); },
    (_cat, leg) => { leg.evidence[1].recordId = "reality-stock-info:RAMDUSDT"; },
    (_cat, leg) => { leg.evidence[1].sourceUrl += "&hidden=1"; },
  ]) assert.equal(verify(alter), null, alter.toString());
});

test("real catalog normalization feeds the bridge, including provider-case base units and conflicting metadata", async () => {
  const now = Date.parse(researchOutlookParity.asOf);
  const spot = { category: "SPOT", symbol: "RNVDAUSDT", baseCoin: "rNVDA", quoteCoin: "USDT", instrumentType: "stock",
    symbolType: "stock", marketRegion: "US", isin: "US67066G1040", isReality: "yes", status: "online" };
  const fetcher = ({ conflict = false, missingClock = false } = {}) => async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, "api.bitget.com");
    if (parsed.pathname.endsWith("/stock-info")) return Response.json({ code: "00000", requestTime: missingClock ? undefined : now - 1,
      data: [{ symbol: "RNVDAUSDT", code: "NVDA" }, ...(conflict ? [{ symbol: "RNVDAUSDT", code: "AMD" }] : [])] });
    assert.ok(parsed.pathname.endsWith("/instruments"));
    return Response.json({ code: "00000", requestTime: now - 1, data: parsed.searchParams.get("category") === "SPOT" ? [spot] : [] });
  };
  for (const settings of [{}, { conflict: true }, { missingClock: true }]) {
    resetBitgetInstrumentCatalogCache();
    const observation = await getBitgetCatalogObservation({ fetcher: fetcher(settings), now: () => now, forceRefresh: true });
    const proof = bitgetTokenIssuerEvidence(observation, "NVDA", now);
    if (settings.conflict || settings.missingClock) assert.equal(proof, null);
    else assert.equal(proof?.url, tokenGuidanceParity.tokenSource);
  }
  resetBitgetInstrumentCatalogCache();
});

test("stored thread records are bounded and never reconstruct unstated identity from generated prose", () => {
  const contracts = ["NVDAUSDT", "AMDUSDT"];
  const status = restoreResearchThreadScope({ answer: { text: "Bitget verified rNVDA" } }, "What was management’s outlook?", ["NVDA"], contracts);
  assert.equal(status.kind, "unresolved");
  const issuer = restoreResearchThreadScope(null, "What changed for NVDA as of November 5?", ["NVDA"], contracts);
  const alt = resolveResearchThread({ question: researchOutlookParity.followUp, tickers: ["NVDA"], contracts, prior: issuer, issuerOutlook: true });
  assert.equal(alt.datedOutlook, true, "do not answer a historical contextual question with today's guidance");
  const fresh = resolveResearchThread({ question: "What was AMD’s outlook for next quarter?", tickers: ["AMD"], contracts, prior: issuer, issuerOutlook: true });
  assert.deepEqual(fresh.thread, { version: 1, kind: "issuer", tickers: ["AMD"], tokenTicker: null, dated: false });
  const prototype = { version: 1, kind: "token", tickers: ["NVDA"], tokenTicker: "NVDA", dated: false };
  assert.deepEqual(readResearchThreadScope(prototype, contracts), prototype);
  for (const record of [
    { ...prototype, version: 2 }, { ...prototype, kind: "public" }, { ...prototype, tickers: ["NVDA", "NVDA"] },
    { ...prototype, tickers: ["AMD"] }, { ...prototype, kind: "issuer" }, { ...prototype, notes: "the answer guessed rNVDA" },
  ]) assert.equal(restoreResearchThreadScope({ researchThreadScope: record }, "What happened to NVDA?", ["NVDA"], contracts).kind, "unresolved");
});

test("an unnamed market follow-up keeps an established token but cannot invent one after issuer research", () => {
  const contracts = ["NVDAUSDT", "AMDUSDT"];
  const tokenThread = restoreResearchThreadScope(null, tokenGuidanceParity.priorQuestion, ["NVDA"], contracts);
  const issuerThread = restoreResearchThreadScope(null, "What happened to NVDA?", ["NVDA"], contracts);
  const shift = (prior, question, issuerOutlook = false) => resolveResearchThread({ question, tickers: ["NVDA"], contracts, prior, issuerOutlook });
  const market = shift(tokenThread, "What’s the rToken liquidity?");
  assert.equal(market.market.kind, "tokenized");
  assert.equal(market.fresh, false);
  assert.deepEqual(shift(market.thread, researchOutlookParity.followUp, true).market, { kind: "token_issuer_outlook", ticker: "NVDA" });
  assert.equal(shift(issuerThread, "What’s the rToken liquidity?").market.kind, "unresolved_context");
  assert.equal(shift(tokenThread, "What was the NVDA token price?").market.kind, "tokenized");
});

test("valid-shaped saved scope cannot contradict the prior request’s explicit subject, venue, or date", () => {
  const contracts = ["NVDAUSDT", "AMDUSDT"];
  const token = { version: 1, kind: "token", tickers: ["NVDA"], tokenTicker: "NVDA", dated: false };
  const issuer = { ...token, kind: "issuer", tokenTicker: null };
  const restore = (stored, question) => restoreResearchThreadScope({ researchThreadScope: stored }, question, ["NVDA"], contracts);
  assert.equal(restore(token, "What is rNVDA on OKX?").tokenTicker, null);
  assert.equal(restore(token, "How did it trade?").tokenTicker, "NVDA");
  assert.equal(restore(token, "How liquid is the rToken?").tokenTicker, "NVDA");
  assert.equal(restore(issuer, "What is rNVDA on OKX?").kind, "unresolved");
  assert.equal(restore(issuer, "What about AMD?").kind, "unresolved");
  assert.equal(restore(issuer, "What was NVDA’s outlook in Q2 2024?").dated, true);
  assert.deepEqual(restore(issuer, "What happened after earnings?"), issuer);
});

test("ordinary words do not change issuer context and month or ordinal quarter stays historical", () => {
  const contracts = ["NVDAUSDT", "ARMUSDT", "APPUSDT", "HOODUSDT", "MAUSDT", "PEPUSDT"];
  const tickers = ["NVDA"];
  const issuer = restoreResearchThreadScope(null, "What did NVDA report?", tickers, contracts);
  const next = (question, prior = issuer) => resolveResearchThread({ question, tickers, contracts, prior, issuerOutlook: question === researchOutlookParity.followUp });
  for (const question of ["Does its app drive demand?", "What impact could its automotive arm have?", "Any reason to look under the hood?", "How does its app compare to the rest?"]) {
    const result = next(question);
    assert.equal(result.market.kind, "issuer", question);
    assert.equal(result.fresh, false, question);
  }
  for (const question of ["Does ARM compete?", "Does $arm compete?", "What did ticker: arm report?", "What changed with APPUSDT?"]) {
    assert.equal(next(question).market.kind, "unresolved_context", question);
  }
  for (const question of ["What did NVDA say in May about revenue?", "Summarize NVDA's first fiscal quarter earnings", "What changed in NVDA's second-quarter earnings?", "NVDA outlook before early May?", "NVDA guidance from its third quarter?"]) {
    const history = restoreResearchThreadScope(null, question, tickers, contracts);
    assert.equal(history.dated, true, question);
    assert.equal(next(researchOutlookParity.followUp, history).datedOutlook, true, question);
  }
  assert.equal(restoreResearchThreadScope(null, "May NVDA revise its forecast?", tickers, contracts).dated, false);
});
