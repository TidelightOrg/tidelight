import type { BitgetStockPerpNoticeState } from "./bitget-stock-perp-notice-evidence.ts";

export function getVerifiedCorporateActionFacts(state: BitgetStockPerpNoticeState) {
  if (state.status !== "reconciliation_verified") return null;
  const { notice } = state;
  if (notice.kind === "dividend_funding_settlement" && notice.reconciliation) {
    const { amount, currency, settlementAtMs } = notice.reconciliation;
    return {
      kind: "dividend" as const,
      settlementAtMs,
      amount,
      currency,
    };
  }
  if (notice.kind === "stock_reverse_split" && notice.reconciliation) {
    const { adjustedAtMs, tradingResumedAtMs } = notice.reconciliation;
    return {
      kind: "reverse_split" as const,
      adjustedAtMs,
      tradingResumedAtMs,
    };
  }
  return null;
}
