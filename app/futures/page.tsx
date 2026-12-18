import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { STOCK_PERP_UNIVERSE } from "@/lib/bitget-market";
import FuturesTradingStation from "@/app/ui/futures-trading-station";
import "./paper.css";
import { getServerUser } from "@/lib/supabase/auth-user";
import { isLiveOrderExecutionEnabled } from "@/lib/live-order-policy";
import { verifyFuturesPaperMarketEvidence } from "@/lib/futures-paper-market-evidence";
import { findPaperPositionOpeningFill, type PaperFillSource } from "@/lib/futures-paper-attribution";
import { parsePaperCashBalance } from "@/lib/futures-paper-equity";
import BitgetInstrumentCatalog from "@/app/ui/bitget-instrument-catalog";

export const dynamic = "force-dynamic";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export default async function FuturesPage({ searchParams }: { searchParams: Promise<{ symbol?: string; researchRunId?: string }> }) {
  const params = await searchParams;
  const requestedSymbol = params.symbol?.toUpperCase() ?? "";
  const researchRunId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.researchRunId ?? "") ? params.researchRunId : undefined;
  const supabase = await createClient();
  const user = await getServerUser();
  if (user) {
    const admin = createAdminClient();
    await admin.from("futures_paper_accounts").upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });
  }
  const [account, position, decisions, fills, access] = user ? await Promise.all([
    supabase.from("futures_paper_accounts").select("cash_balance,paused").maybeSingle(),
    supabase.from("futures_paper_positions").select("id,symbol,direction,quantity,entry_fill,margin,entry_fee,opened_at").maybeSingle(),
    supabase.from("futures_paper_decisions").select("id,symbol,as_of,action,outcome,reason,reference_price,realized_pnl,snapshot,created_at").order("created_at",{ ascending: false }).limit(30),
    supabase.from("futures_paper_fills").select("id,decision_id,symbol,action,direction,quantity,fill_price,notional,fee,realized_pnl,created_at").order("created_at",{ ascending: false }).limit(30),
    supabase.from("futures_live_access_requests").select("status,requested_at,reviewed_at,review_note").maybeSingle(),
  ]) : [{ data: null }, { data: null }, { data: [] }, { data: [] }, { data: null }];
  const open = position.data as { id: string; symbol: string; direction: "long" | "short"; quantity: number; entry_fill: number; margin: number; entry_fee: number; opened_at: string } | null;
  const openingFillQuery = open ? await supabase.from("futures_paper_fills")
    .select("id,decision_id,symbol,action,direction,quantity,fill_price,notional,fee,realized_pnl,created_at")
    .eq("symbol", open.symbol).eq("action", open.direction === "long" ? "open_long" : "open_short").eq("direction", open.direction)
    .gte("created_at", open.opened_at).lte("created_at", new Date(Date.parse(open.opened_at) + 2_000).toISOString())
    .order("created_at", { ascending: true }).limit(5) : { data: [] };
  const portfolioOpeningFill = open ? findPaperPositionOpeningFill(open, (openingFillQuery.data ?? []) as PaperFillSource[]) : null;
  let decisionRows = decisions.data ?? [];
  if (portfolioOpeningFill && !decisionRows.some(item => item.id === portfolioOpeningFill.decision_id)) {
    const linked = await supabase.from("futures_paper_decisions")
      .select("id,symbol,as_of,action,outcome,reason,reference_price,realized_pnl,snapshot,created_at")
      .eq("id", portfolioOpeningFill.decision_id).maybeSingle();
    if (linked.data) decisionRows = [...decisionRows, linked.data];
  }
  const safeDecisions = decisionRows.map(item => {
    const snapshot = record(item.snapshot);
    if (!snapshot) return { ...item, snapshot: null };
    const capture = record(snapshot.marketEvidence);
    const hasCapture = snapshot.marketEvidence != null || snapshot.marketEvidenceDigest != null;
    const verifiedCapture = hasCapture && verifyFuturesPaperMarketEvidence(snapshot.marketEvidence, snapshot.marketEvidenceDigest) ? snapshot.marketEvidence : null;
    const marketEvidenceStatus = !hasCapture ? "missing" : verifiedCapture ? "verified" : "unverified";
    const clientSnapshot = { ...snapshot };
    delete clientSnapshot.marketEvidence;
    delete clientSnapshot.marketEvidenceDigest;
    return { ...item, snapshot: {
      ...clientSnapshot,
      marketEvidenceStatus,
      marketEvidenceDigest: verifiedCapture ? snapshot.marketEvidenceDigest : null,
      marketEvidenceCapturedAt: marketEvidenceStatus === "verified" && typeof capture?.capturedAt === "number" ? new Date(capture.capturedAt).toISOString() : null,
      ...(item.id === portfolioOpeningFill?.decision_id && verifiedCapture ? { marketEvidence: verifiedCapture } : {}),
    } };
  });
  let connection: { mode: string; live_enabled: boolean; last_validated_at: string | null } | null = null;
  if (user) {
    const admin = createAdminClient();
    const result = await admin.from("bitget_connections").select("mode,live_enabled,last_validated_at").eq("user_id", user.id).maybeSingle();
    connection = result.data;
  }
  return <>
    <FuturesTradingStation signedIn={Boolean(user)} liveOrdersEnabled={isLiveOrderExecutionEnabled()} liveStatus={access.data?.status ?? "not_requested"} liveRequestedAt={access.data?.requested_at ?? null} liveReviewNote={access.data?.review_note ?? null} liveKeyConfigured={connection?.mode === "live" && Boolean(connection.live_enabled && connection.last_validated_at)} initialSymbol={STOCK_PERP_UNIVERSE.some(symbol => symbol === requestedSymbol) ? requestedSymbol : undefined} researchRunId={researchRunId} cash={parsePaperCashBalance(account.data?.cash_balance)} paused={Boolean(account.data?.paused)} position={open} portfolioOpeningFill={portfolioOpeningFill as never} decisions={safeDecisions as never} fills={(fills.data ?? []) as never} />
    <BitgetInstrumentCatalog surface="stocks-perpetual-desk" />
  </>;
}
