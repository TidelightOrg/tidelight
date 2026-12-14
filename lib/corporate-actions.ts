import { createHash } from "node:crypto";
import type { MarketCandle } from "./bitget-market.ts";

export type CorporateActionKind = "split" | "reverse_split" | "cash_dividend";
export type CorporateActionEffectiveTimeBasis = "source_exact" | "venue_session_rule" | "date_only" | "unknown";

export type CorporateActionSource = {
  organization: string;
  url: string;
  recordId: string | null;
  publishedAt: string | null;
  retrievedAt: string;
  contentSha256: string;
};

type CorporateActionBase = {
  actionId: string;
  kind: CorporateActionKind;
  underlyingAssetId: string;
  underlyingTicker: string;
  venue: string;
  product: string | null;
  nativeInstrumentId: string | null;
  effectiveDate: string | null;
  effectiveAtMs: number | null;
  effectiveTimeZone: string | null;
  effectiveSession: "regular_open" | "intraday" | "close" | "unknown";
  effectiveTimeBasis: CorporateActionEffectiveTimeBasis;
  effectiveTimeEvidence: CorporateActionSource | null;
  source: CorporateActionSource;
};

export type StockSplitEvent = CorporateActionBase & {
  kind: "split";
  ratio: { newShares: number; oldShares: number };
};

export type ReverseSplitEvent = CorporateActionBase & {
  kind: "reverse_split";
  ratio: { newShares: number; oldShares: number };
};

export type CashDividendEvent = CorporateActionBase & {
  kind: "cash_dividend";
  dividend: { amountPerShare: string; currency: string; exDate: string };
};

export type CorporateActionEvent = StockSplitEvent | ReverseSplitEvent | CashDividendEvent;

export type HistoryAdjustmentContext = {
  underlyingAssetId: string;
  underlyingVenue: string;
  intervalMs: number;
  candlePriceBasis: "unadjusted" | "provider_adjusted" | "unknown";
  instrumentUnitBasis: "share_equivalent" | "derivative_reference" | "tokenized_product" | "unknown";
};

export type HistoryAdjustmentAudit = {
  actionId: string;
  sourceSha256: string;
  effectiveTimeSourceSha256: string | null;
  outcome: "applied" | "skipped";
  reason: string;
};

export type SplitAdjustedHistory = {
  status: "adjusted" | "partial" | "blocked" | "no_action" | "not_applicable";
  candles: MarketCandle[];
  audit: HistoryAdjustmentAudit[];
};

export type ProtectiveOrderSnapshot = {
  orderId: string;
  orderType: "stop_loss" | "take_profit" | "other";
  status: "open" | "pending" | "unknown";
  triggerPrice: number | null;
  quantity: number | null;
};

export type ProtectiveOrderReconciliationInput = {
  capturedAtMs: number;
  underlyingAssetId: string;
  underlyingVenue: string;
  position: { positionId: string; side: "long" | "short" | "unknown"; quantity: number | null };
  orderSnapshotBasis: "pre_action" | "post_action" | "unknown";
  venueAdjustmentPolicy: "auto_adjusted" | "not_auto_adjusted" | "unknown";
  orders: ProtectiveOrderSnapshot[];
};

export type ProtectiveOrderReconciliationPlan = {
  version: "corporate-action-protection-plan-v1";
  planId: string;
  capturedAtMs: number;
  readOnly: true;
  writesPerformed: 0;
  executableOperations: [];
  event: { actionId: string; kind: CorporateActionKind; effectiveAtMs: number | null; effectiveTimeBasis: CorporateActionEffectiveTimeBasis; actionSha256: string; sourceSha256: string; effectiveTimeSourceSha256: string | null };
  inputSha256: string;
  disposition: "manual_review_required" | "effective_time_unverified";
  rationale: string[];
  orders: Array<{
    orderId: string;
    orderType: ProtectiveOrderSnapshot["orderType"];
    currentTriggerPrice: number | null;
    currentQuantity: number | null;
    theoreticalSplitAdjustedTriggerPrice: number | null;
    theoreticalSplitAdjustedQuantity: number | null;
    note: string;
  }>;
};

const isNonEmptyString = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isSha256 = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};
const isIsoTimestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)) && value.includes("T");

function dateInTimeZone(timestampMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(timestampMs);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function validateSourceEvidence(value: unknown): CorporateActionSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Corporate action source provenance is required.");
  const source = value as Record<string, unknown>;
  if (!isNonEmptyString(source.url)) throw new Error("Corporate action source URL is invalid.");
  let sourceUrl: URL;
  try { sourceUrl = new URL(source.url); } catch { throw new Error("Corporate action source URL is invalid."); }
  if (sourceUrl.protocol !== "https:" || !isNonEmptyString(source.organization) || (source.recordId !== null && !isNonEmptyString(source.recordId)) || (source.publishedAt !== null && !isIsoTimestamp(source.publishedAt)) || !isIsoTimestamp(source.retrievedAt) || !isSha256(source.contentSha256)) throw new Error("Corporate action source provenance is incomplete or invalid.");
  return value as CorporateActionSource;
}

export function validateCorporateActionEvent(value: unknown): CorporateActionEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Corporate action must be an object.");
  const event = value as Record<string, unknown>;
  if (!isNonEmptyString(event.actionId) || !isNonEmptyString(event.underlyingAssetId) || !isNonEmptyString(event.underlyingTicker) || !isNonEmptyString(event.venue)) throw new Error("Corporate action identity is incomplete; provide an explicit underlying asset ID and venue.");
  if (event.product !== null && !isNonEmptyString(event.product)) throw new Error("Corporate action product must be a non-empty identifier or null.");
  if (event.nativeInstrumentId !== null && !isNonEmptyString(event.nativeInstrumentId)) throw new Error("Corporate action native instrument ID must be a non-empty identifier or null.");
  if (event.effectiveDate !== null && !isIsoDate(event.effectiveDate)) throw new Error("Corporate action effective date must be an ISO venue-local calendar date or null.");
  if (event.effectiveTimeZone !== null && !isNonEmptyString(event.effectiveTimeZone)) throw new Error("Corporate action time zone must be a named venue time zone or null.");
  if (typeof event.effectiveSession !== "string" || !["regular_open", "intraday", "close", "unknown"].includes(event.effectiveSession)) throw new Error("Corporate action effective session is invalid.");
  if (typeof event.effectiveTimeBasis !== "string" || !["source_exact", "venue_session_rule", "date_only", "unknown"].includes(event.effectiveTimeBasis)) throw new Error("Corporate action effective-time basis is invalid.");
  const timeIsExact = event.effectiveTimeBasis === "source_exact" || event.effectiveTimeBasis === "venue_session_rule";
  if (timeIsExact && (!Number.isSafeInteger(event.effectiveAtMs) || !isIsoDate(event.effectiveDate) || !isNonEmptyString(event.effectiveTimeZone) || event.effectiveSession === "unknown")) throw new Error("An exact venue-effective instant requires an epoch timestamp, venue-local date, time zone, and session.");
  if (!timeIsExact && event.effectiveAtMs !== null) throw new Error("Date-only or unknown corporate-action times cannot carry an effective instant.");
  if (event.effectiveDate === null && (event.effectiveAtMs !== null || event.effectiveTimeBasis !== "unknown")) throw new Error("An unknown effective date cannot carry a sourced or derived instant.");
  if (event.effectiveTimeBasis === "venue_session_rule") {
    if (event.effectiveTimeEvidence === null) throw new Error("A venue-session-derived instant requires separate session-rule evidence.");
    validateSourceEvidence(event.effectiveTimeEvidence);
  }
  else if (event.effectiveTimeEvidence !== null) throw new Error("Only a venue-session-derived instant may carry separate session-rule evidence.");
  if (isNonEmptyString(event.effectiveTimeZone)) {
    try { new Intl.DateTimeFormat("en-US", { timeZone: event.effectiveTimeZone }).format(0); }
    catch { throw new Error("Corporate action effective time zone is not an IANA time zone."); }
    if (timeIsExact && dateInTimeZone(Number(event.effectiveAtMs), String(event.effectiveTimeZone)) !== event.effectiveDate) throw new Error("Corporate action effective timestamp does not fall on its venue-local effective date.");
  }
  validateSourceEvidence(event.source);
  if (event.kind === "split" || event.kind === "reverse_split") {
    if (!event.ratio || typeof event.ratio !== "object" || Array.isArray(event.ratio)) throw new Error("Stock split ratio is required.");
    const ratio = event.ratio as Record<string, unknown>;
    if (!Number.isSafeInteger(ratio.newShares) || Number(ratio.newShares) <= 0 || !Number.isSafeInteger(ratio.oldShares) || Number(ratio.oldShares) <= 0) throw new Error("Stock split ratio must use positive whole share counts.");
    if (event.kind === "split" && Number(ratio.newShares) <= Number(ratio.oldShares)) throw new Error("A forward split must increase shares per old share.");
    if (event.kind === "reverse_split" && Number(ratio.newShares) >= Number(ratio.oldShares)) throw new Error("A reverse split must reduce shares per old share.");
    return value as CorporateActionEvent;
  }
  if (event.kind !== "cash_dividend") throw new Error("Corporate action kind must be split, reverse_split, or cash_dividend.");
  if (!event.dividend || typeof event.dividend !== "object" || Array.isArray(event.dividend)) throw new Error("Cash dividend details are required.");
  const dividend = event.dividend as Record<string, unknown>;
  if (typeof dividend.amountPerShare !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(dividend.amountPerShare) || Number(dividend.amountPerShare) < 0 || typeof dividend.currency !== "string" || !/^[A-Z]{3}$/.test(dividend.currency) || !isIsoDate(dividend.exDate)) throw new Error("Cash dividend amount, currency, or ex-date is invalid.");
  if (event.effectiveDate !== dividend.exDate) throw new Error("Cash dividend venue-effective date must match its sourced ex-date.");
  return value as CorporateActionEvent;
}

function effectiveTimeIsUsable(event: CorporateActionEvent): event is CorporateActionEvent & { effectiveAtMs: number } {
  return event.effectiveAtMs !== null && (event.effectiveTimeBasis === "source_exact" || event.effectiveTimeBasis === "venue_session_rule");
}

function splitEventsForHistory(events: CorporateActionEvent[], context: HistoryAdjustmentContext) {
  return events.filter(event => event.underlyingAssetId === context.underlyingAssetId && event.venue === context.underlyingVenue && event.kind !== "cash_dividend");
}

function validateCandleSeries(candles: MarketCandle[]) {
  if (!Array.isArray(candles)) throw new Error("Candle history must be an array.");
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    if (!Number.isSafeInteger(candle.timestamp) || ![candle.open, candle.high, candle.low, candle.close].every(value => Number.isFinite(value) && value > 0) || candle.high < Math.max(candle.open, candle.close) || candle.low > Math.min(candle.open, candle.close)) throw new Error("Candle history contains an invalid timestamp or OHLC value.");
    if (candle.volume !== null && (!Number.isFinite(candle.volume) || candle.volume < 0)) throw new Error("Candle volume must be a non-negative finite number or null.");
    if (candle.turnover !== null && (!Number.isFinite(candle.turnover) || candle.turnover < 0)) throw new Error("Candle turnover must be a non-negative finite number or null.");
    if (index > 0 && candles[index - 1].timestamp >= candle.timestamp) throw new Error("Candle timestamps must be unique and strictly increasing.");
  }
}

export function applySplitAdjustmentsToHistory(candles: MarketCandle[], rawEvents: unknown[], context: HistoryAdjustmentContext): SplitAdjustedHistory {
  if (!Number.isSafeInteger(context.intervalMs) || context.intervalMs <= 0) throw new Error("Candle interval must be a positive whole number of milliseconds.");
  if (!isNonEmptyString(context.underlyingAssetId) || !isNonEmptyString(context.underlyingVenue)) throw new Error("History adjustment requires an explicit underlying asset ID and venue.");
  validateCandleSeries(candles);
  const uniqueByActionId = new Map<string, CorporateActionEvent>();
  for (const rawEvent of rawEvents) {
    const event = validateCorporateActionEvent(rawEvent);
    const previous = uniqueByActionId.get(event.actionId);
    if (previous) {
      if (sha256Canonical(previous) !== sha256Canonical(event)) throw new Error(`Corporate action ID ${event.actionId} has conflicting records.`);
      continue;
    }
    uniqueByActionId.set(event.actionId, event);
  }
  const events = [...uniqueByActionId.values()].sort((left, right) => (left.effectiveAtMs ?? Number.MAX_SAFE_INTEGER) - (right.effectiveAtMs ?? Number.MAX_SAFE_INTEGER));
  const relevant = events.filter(event => event.underlyingAssetId === context.underlyingAssetId && event.venue === context.underlyingVenue);
  const splits = splitEventsForHistory(relevant, context);
  if (!relevant.length) return { status: "no_action", candles, audit: [] };
  if (!splits.length) return { status: "not_applicable", candles, audit: relevant.map(event => ({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped" as const, reason: "cash_dividend_is_not_a_split_adjustment_and_does_not_create_funding" })) };

  const audit: HistoryAdjustmentAudit[] = [];
  const applicable: Array<CorporateActionEvent & { kind: "split" | "reverse_split"; effectiveAtMs: number }> = [];
  for (const event of splits) {
    if (!effectiveTimeIsUsable(event)) {
      audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped", reason: "effective_instant_is_date_only_or_unknown" });
      continue;
    }
    if (context.candlePriceBasis !== "unadjusted") {
      audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped", reason: "candle_adjustment_basis_is_not_verified_unadjusted" });
      continue;
    }
    if (context.instrumentUnitBasis !== "share_equivalent") {
      audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped", reason: "instrument_unit_basis_is_not_verified_share_equivalent" });
      continue;
    }
    if (candles.some(candle => candle.timestamp < event.effectiveAtMs && candle.timestamp + context.intervalMs > event.effectiveAtMs)) {
      audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped", reason: "venue_effective_instant_falls_inside_a_candle_and_ohlc_cannot_be_safely_split" });
      continue;
    }
    if (!candles.some(candle => candle.timestamp + context.intervalMs <= event.effectiveAtMs)) {
      audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "skipped", reason: "no_pre_effective_candles_in_history" });
      continue;
    }
    applicable.push(event as CorporateActionEvent & { kind: "split" | "reverse_split"; effectiveAtMs: number });
    audit.push({ actionId: event.actionId, sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null, outcome: "applied", reason: "verified_unadjusted_share_equivalent_candles_before_the_venue_effective_instant_were_split_adjusted" });
  }
  if (!applicable.length) return { status: "blocked", candles, audit };

  const adjusted = candles.map(candle => {
    let priceFactor = 1;
    let volumeFactor = 1;
    for (const event of applicable) {
      if (candle.timestamp >= event.effectiveAtMs) continue;
      const ratio = event.ratio.newShares / event.ratio.oldShares;
      priceFactor /= ratio;
      volumeFactor *= ratio;
    }
    if (priceFactor === 1) return candle;
    return {
      ...candle,
      open: candle.open * priceFactor,
      high: candle.high * priceFactor,
      low: candle.low * priceFactor,
      close: candle.close * priceFactor,
      volume: candle.volume === null ? null : candle.volume * volumeFactor,
      turnover: candle.turnover,
    };
  });
  const skipped = audit.some(item => item.outcome === "skipped");
  return { status: skipped ? "partial" : "adjusted", candles: adjusted, audit };
}

export function createProtectiveOrderReconciliationPlan(eventInput: unknown, input: ProtectiveOrderReconciliationInput): ProtectiveOrderReconciliationPlan {
  const event = validateCorporateActionEvent(eventInput);
  if (!Number.isSafeInteger(input.capturedAtMs) || input.capturedAtMs < 0 || input.underlyingAssetId !== event.underlyingAssetId || input.underlyingVenue !== event.venue) throw new Error("Protective-order snapshot identity or capture time does not match the corporate action.");
  if (!isNonEmptyString(input.position.positionId) || !["long", "short", "unknown"].includes(input.position.side) || (input.position.quantity !== null && (!Number.isFinite(input.position.quantity) || input.position.quantity < 0))) throw new Error("Position snapshot is invalid.");
  const rationedSplit = event.kind !== "cash_dividend" && effectiveTimeIsUsable(event) && input.orderSnapshotBasis === "pre_action" && input.venueAdjustmentPolicy === "not_auto_adjusted";
  const rationale: string[] = ["Read-only analysis only: this plan cannot place, cancel, modify, or transmit orders."];
  if (!effectiveTimeIsUsable(event)) rationale.push("The venue-effective instant is date-only or unknown; calculations are disabled.");
  if (event.kind === "cash_dividend") rationale.push("Cash-dividend order treatment is venue- and broker-specific and is not treated as perpetual funding.");
  if (event.kind !== "cash_dividend" && input.orderSnapshotBasis !== "pre_action") rationale.push("The captured order snapshot is not verified as pre-action.");
  if (event.kind !== "cash_dividend" && input.venueAdjustmentPolicy !== "not_auto_adjusted") rationale.push("The venue's protective-order adjustment policy is not verified as unadjusted.");
  rationale.push("A human must compare exchange-confirmed position and open-order state, order ticks, quantity increments, and venue policy before taking any action.");
  const orders = input.orders.map(order => {
    if (!isNonEmptyString(order.orderId) || !["stop_loss", "take_profit", "other"].includes(order.orderType) || !["open", "pending", "unknown"].includes(order.status) || (order.triggerPrice !== null && (!Number.isFinite(order.triggerPrice) || order.triggerPrice <= 0)) || (order.quantity !== null && (!Number.isFinite(order.quantity) || order.quantity < 0))) throw new Error("Protective-order snapshot contains an invalid order.");
    if (!rationedSplit || order.triggerPrice === null || order.quantity === null || order.status === "unknown" || order.orderType === "other") return { orderId: order.orderId, orderType: order.orderType, currentTriggerPrice: order.triggerPrice, currentQuantity: order.quantity, theoreticalSplitAdjustedTriggerPrice: null, theoreticalSplitAdjustedQuantity: null, note: "Review against exchange-confirmed state; no order instruction is generated." };
    const ratio = (event as StockSplitEvent | ReverseSplitEvent).ratio;
    return {
      orderId: order.orderId,
      orderType: order.orderType,
      currentTriggerPrice: order.triggerPrice,
      currentQuantity: order.quantity,
      theoreticalSplitAdjustedTriggerPrice: order.triggerPrice * ratio.oldShares / ratio.newShares,
      theoreticalSplitAdjustedQuantity: order.quantity * ratio.newShares / ratio.oldShares,
      note: "Mathematical comparison only; not an exchange instruction or a recommendation to change the order.",
    };
  }).sort((left, right) => left.orderId.localeCompare(right.orderId));
  const actionSnapshot = { actionId: event.actionId, kind: event.kind, effectiveAtMs: event.effectiveAtMs, effectiveTimeBasis: event.effectiveTimeBasis, actionSha256: sha256Canonical(event), sourceSha256: event.source.contentSha256, effectiveTimeSourceSha256: event.effectiveTimeEvidence?.contentSha256 ?? null };
  const inputSnapshot = { ...input, orders: [...input.orders].sort((left, right) => left.orderId.localeCompare(right.orderId)) };
  const inputSha256 = sha256Canonical(inputSnapshot);
  const planContent = { version: "corporate-action-protection-plan-v1", capturedAtMs: input.capturedAtMs, actionSnapshot, inputSha256, disposition: effectiveTimeIsUsable(event) ? "manual_review_required" : "effective_time_unverified", rationale, orders };
  return {
    version: "corporate-action-protection-plan-v1",
    planId: sha256Canonical(planContent),
    capturedAtMs: input.capturedAtMs,
    readOnly: true,
    writesPerformed: 0,
    executableOperations: [],
    event: actionSnapshot,
    inputSha256,
    disposition: effectiveTimeIsUsable(event) ? "manual_review_required" : "effective_time_unverified",
    rationale,
    orders,
  };
}
