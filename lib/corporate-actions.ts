import { createHash } from "node:crypto";
import {
  canonicalCorporateActionJson,
  effectiveTimeIsUsable,
  validateCorporateActionEvent,
  type CorporateActionEffectiveTimeBasis,
  type CorporateActionKind,
  type ReverseSplitEvent,
  type StockSplitEvent,
} from "./corporate-action-history.ts";

export { applySplitAdjustmentsToHistory, validateCorporateActionEvent } from "./corporate-action-history.ts";
export type {
  CashDividendEvent,
  CorporateActionEffectiveTimeBasis,
  CorporateActionEvent,
  CorporateActionKind,
  CorporateActionSource,
  HistoryAdjustmentAudit,
  HistoryAdjustmentContext,
  ReverseSplitEvent,
  SplitAdjustedHistory,
  StockSplitEvent,
} from "./corporate-action-history.ts";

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

export function sha256Canonical(value: unknown): string {
  return createHash("sha256").update(canonicalCorporateActionJson(value)).digest("hex");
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
