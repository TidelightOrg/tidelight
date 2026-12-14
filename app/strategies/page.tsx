import "./decision-desk.css";
import Link from "next/link";
import TidelightAnimatedMark from "@/app/ui/tidelight-animated-mark";
import { createClient } from "@/lib/supabase/server";
import StrategyLab from "@/app/ui/strategy-lab";
import BitgetInstrumentCatalog from "@/app/ui/bitget-instrument-catalog";
import { getServerUser } from "@/lib/supabase/auth-user";

export default async function StrategiesPage({ searchParams }: { searchParams: Promise<{ symbol?: string; researchRunId?: string; market?: string }> }) {
  const { symbol: requestedSymbol, researchRunId: requestedResearchRunId, market: requestedMarket } = await searchParams;
  const initialSymbol = requestedSymbol?.toUpperCase().match(/^[A-Z0-9]{2,32}$/)?.[0] ?? "RAAPLUSDT";
  const initialResearchRunId = requestedResearchRunId?.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)?.[0] ?? null;
  const initialMarketCategory = requestedMarket === "USDT-FUTURES" ? "USDT-FUTURES" : "SPOT";
  const supabase = await createClient();
  const user = await getServerUser();
  const { data } = user
    ? await supabase.from("strategy_backtest_runs").select("id, symbol, interval, strategy_key, parameters, train_metrics, test_metrics, data_start, data_end, candle_count, created_at").order("created_at", { ascending: false }).limit(12)
    : { data: [] };

  return <div className="content-wrap inner-page strategy-page">
    <header className="decision-heading strategy-replay-header">
      <div>
        <h1>Strategy Lab</h1>
        <p>Replay a rule on completed Bitget candles. Compare it with buy and hold on later candles you didn’t use to train. Eligible runs need at least 60 days of history and 30 days out of sample.</p>
        <nav className="strategy-replay-links" aria-label="Strategy Lab sections">
          <a href="#strategy-workbench-title">Open workbench <span aria-hidden="true">↘</span></a>
          <a href="#strategy-method-title">Read the method <span aria-hidden="true">↘</span></a>
        </nav>
      </div>
      <figure className="strategy-replay-figure">
        <svg viewBox="0 0 320 96" aria-hidden="true" focusable="false">
          <path className="strategy-replay-grid" d="M8 16H312M8 40H312M8 64H312M8 88H312M8 16V88M80 16V88M152 16V88M224 16V88M312 16V88" />
          <path className="strategy-replay-holdout" d="M208 16H312V88H208Z" />
          <path className="strategy-replay-wave" d="M12 76L36 66L60 72L84 49L108 54L132 40L156 48L180 33L208 42" />
          <path className="strategy-replay-wave strategy-replay-future" d="M208 42L232 59L256 45L280 50L308 27" />
          <path className="strategy-replay-divider" d="M208 12V92" />
        </svg>
        <figcaption><span>Training</span><span>Holdout</span></figcaption>
      </figure>
    </header>
    <StrategyLab signedIn={Boolean(user)} initialRuns={data ?? []} initialSymbol={initialSymbol} initialResearchRunId={initialResearchRunId} initialMarketCategory={initialMarketCategory} />
    <BitgetInstrumentCatalog surface="strategy-lab" />
    <section className="strategy-method"><div><span className="eyebrow small-eyebrow">METHOD · TRANSPARENT MARKET RULES</span><h2 id="strategy-method-title">Rules you can inspect and replay.</h2><p>Choose among six fixed rule families: trend, mean reversion, price channel, after-hours drift, trend pullback, and a volume-confirmed semiconductor breakout. Each replays one verified Bitget market at a time; the basket comparison selects a training leader but does not model continuous rotation. Signals use completed candles and simulate at the next eligible open. Version 4 perpetual runs model captured public taker fees, contract increments, funding and 1× isolated margin. Earlier runs retain the assumptions recorded in each run. Generated hypotheses select only implemented rules.</p></div><div className="strategy-method-facts"><div><b>20 / 50</b><span>Trend reference</span></div><div><b>66 / 34</b><span>Training and holdout split</span></div><div><b>0.15%</b><span>Assumed cost per side</span></div></div></section>
    <div className="route-footnote"><span>i</span> Historical replay is not a forecast. Results omit dividends, issuer actions and order-book liquidity. Version 4 perpetual replays approximate liquidation from 4-hour mark-candle lows; they do not model exact fills, partial liquidations or your account’s actual fee tier. Earlier runs do not apply the version 4 contract and margin model. See the saved run for its assumptions. No orders are placed.</div>
    {!user ? <div className="sign-in-panel strategy-signin"><div className="empty-glyph empty-mark"><TidelightAnimatedMark /></div><div><span className="eyebrow small-eyebrow">SAVE YOUR RESEARCH</span><h2>Sign in to keep a private run history.</h2><p>You can inspect the method without signing in; saving results is account scoped.</p><Link className="primary-link" href="/login">Sign in <span>↗</span></Link></div></div> : null}
  </div>;
}
