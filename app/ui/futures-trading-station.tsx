"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ALPHA_STRATEGIES, BACKTEST_STRATEGY, type StrategyKey } from "@/lib/backtest";
import { STOCK_PERP_UNIVERSE } from "@/lib/bitget-market";
import PaperPositionStress from "@/app/ui/paper-position-stress";
import ChartShareButton, { type ShareCandle, type ShareMarker } from "@/app/ui/chart-share-button";
import { createClient } from "@/lib/supabase/client";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import { useModalKeyboard } from "@/app/ui/use-modal-keyboard";
import { LeverageControl, OrderGuideSheet, OrderTypeControl, TradingToolsButton, type OrderType, type TradePreferences } from "@/app/ui/futures-workshop-panels";
import { bestExecutableBookPrices, estimateBookSweep, estimateFundingAtRate, estimateSizeSensitivity, executionSidesForAction, isFreshBookTimestamp, serverAnchoredSnapshotNow, type ExecutionBookLevel, type ExecutionSide } from "@/lib/execution-feasibility";
import { describeMarketQuoteFreshness, FUTURES_LIVE_QUOTE_MAX_AGE_MS, FUTURES_PAPER_QUOTE_MAX_AGE_MS } from "@/lib/market-quote-freshness";
import { buildPaperPortfolioAttribution, paperLastPriceAttributionCopy, summarizePaperFillWindow, type PaperFillSource, type PaperPositionSource } from "@/lib/futures-paper-attribution";
import { summarizePaperEquity } from "@/lib/futures-paper-equity";
import type { FuturesPaperMarketEvidence } from "@/lib/futures-paper-market-evidence";
import DiscoveredPerpetualContext from "@/app/ui/discovered-perpetual-context";
import BitgetDividendAdjustmentCard from "@/app/ui/bitget-dividend-adjustment-card";

type PaperPosition=Omit<PaperPositionSource,"quantity"|"entry_fill"|"entry_fee">&{quantity:number;entry_fill:number;entry_fee:number;margin:number};
type Fill=Omit<PaperFillSource,"quantity"|"fill_price">&{quantity:number;fill_price:number;notional:number;fee:number;realized_pnl:number};
type PaperOrder={id:string;symbol:string;action:"open_long"|"open_short";order_type:"limit"|"conditional";margin:number;leverage:number;limit_price:number|null;trigger_price:number|null;post_only:boolean;status:"pending"|"processing"|"filled"|"canceled"|"blocked";reason:string|null;fill_price:number|null;quantity:number|null;created_at:string;filled_at:string|null};
type Decision={id:string;symbol:string;action:string;outcome:string;reason:string;reference_price:number;realized_pnl:number;as_of:string;created_at:string;snapshot?:{agent?:{rationale?:string;evidence?:unknown;risks?:unknown;invalidation?:string};marketEvidenceStatus?:"verified"|"missing"|"unverified";marketEvidenceDigest?:string|null;marketEvidenceCapturedAt?:string|null;marketEvidence?:FuturesPaperMarketEvidence|null;researchRunId?:string|null;playbook?:{key?:string;label?:string};marketObservation?:{capturedAt?:number}}|null};
type Candle=ShareCandle;
type Depth={price:number;size:number};
type PublicTrade={id:string;price:number;size:number;side:"buy"|"sell";timestamp:number};
type LiveAccount={availableUSDT:number;equityUSDT:number;holdMode:string;symbolSetting:{marginMode:string;leverage:string}|null;positions:Array<{symbol:string;side:string;quantity:number;entryPrice:number;markPrice:number;unrealizedPnl:number;leverage:number;marginMode:string}>};
type MarketPayload={market:{symbol:string;lastPrice:number;change24h:number|null;high24h:number|null;low24h:number|null;open24h:number|null;volume24h:number|null;turnover24h:number|null;providerTimestamp:number|null};funding:{rate:number;nextUpdate:number;intervalHours:number|null;providerTimestamp:number;receivedAt:number}|null;candles:Candle[];orderbook:{asks:Depth[];bids:Depth[];timestamp:number|null;receivedAt:number;processingMs?:number};trades:PublicTrade[];interval:string};
const usd=(value:number,decimals=2)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:decimals,minimumFractionDigits:decimals}).format(value);
const usdt=(value:number)=>`${new Intl.NumberFormat("en-US",{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)} USDT`;
const compact=(value:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(value);
const time=(value:string|number)=>new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(value));
const exactTime=(value:string|number)=>new Date(value).toISOString();
const intervals=["15m","1H","4H","1D"] as const;
type Interval=typeof intervals[number];
type AccessStatus="not_requested"|"pending"|"approved"|"rejected";

function PaperFillReview({ fills, chinese }: { fills: Fill[]; chinese: boolean }) {
  const review = summarizePaperFillWindow(fills);
  const asMoney = (cents: number) => (cents / 100).toLocaleString("en-US", {
    signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2,
  }) + " USDT";
  if (review.status !== "ready") {
    return <p className="station-portfolio-limit">{review.status === "invalid"
      ? chinese ? "成交记录不完整或不一致，暂不汇总。" : "Some paper fills are incomplete or inconsistent. Totals are unavailable."
      : chinese ? "没有可供查看的模拟成交记录。" : "No paper fills are loaded for review."}</p>;
  }
  const { rows, contracts, net, entryFees, exitFees, priceEffect } = review;
  const largest = Math.abs(contracts[0].net);
  const dates = [rows[rows.length - 1], rows[0]].map(row => row.timestamp.slice(0, 10));
  const dateRange = dates[0] === dates[1] ? dates[0] : dates.join(" → ");
  return <section className="station-portfolio-intelligence" aria-labelledby="paper-fill-review-title">
    <div className="station-portfolio-head">
      <div>
        <span className="station-eyebrow">{chinese ? "模拟成交" : "Paper fills"} · {dateRange} UTC</span>
        <h3 id="paper-fill-review-title">{chinese ? "哪些成交影响了结果？" : "What drove the result?"}</h3>
      </div>
      <span className="station-portfolio-scope">{chinese ? "只读" : "READ ONLY"}</span>
    </div>
    <article className="station-portfolio-calculation">
      <div>
        <span>{chinese ? "已记录的模拟净盈亏" : "Recorded paper P&L after fees"}</span>
        <b data-state={net === 0 ? "flat" : net > 0 ? "positive" : "negative"}>{asMoney(net)}</b>
      </div>
      <p>{chinese ? rows.length + " 笔成交 · " + contracts.length + " 个合约"
        : rows.length + (rows.length === 1 ? " fill · " : " fills · ")
          + contracts.length + (contracts.length === 1 ? " contract" : " contracts")}
        {contracts.length > 1 && largest > 0 && largest !== Math.abs(contracts[1].net)
          ? <span className="station-paper-size">{chinese ? "影响最大的是 " : "Largest effect: "}{contracts[0].symbol} ({asMoney(contracts[0].net)})</span>
          : null}
      </p>
      <dl className="station-paper-bridge">
        <div><dt>{chinese ? "平仓结果（扣费前）" : "Closes before fees"}</dt><dd>{asMoney(priceEffect)}</dd></div>
        <div><dt>{chinese ? "开仓手续费" : "Entry fees"}</dt><dd>{asMoney(-entryFees)}</dd></div>
        <div><dt>{chinese ? "平仓手续费" : "Exit fees"}</dt><dd>{asMoney(-exitFees)}</dd></div>
      </dl>
      <small>{chinese ? "仅统计已加载的最近成交（最多 30 笔）。不含未平仓价格变动，未模拟资金费。不是账户收益率或实盘表现。"
        : "Only the latest loaded fills (up to 30). Excludes changes on open positions. Funding is not modeled. This is not an account return or live performance."}</small>
    </article>
    <details className="station-paper-records">
      <summary>{chinese ? "按合约和成交查看" : "View by contract and fill"}</summary>
      <p>{chinese ? "净盈亏为成交记录中已实现盈亏之和。开仓时记入手续费，平仓时已扣除平仓手续费。每笔费用只计一次。较早的开仓可能不在此范围内。"
        : "Net is the sum of recorded P&L. Each entry records its fee; each close already includes its exit fee. Fees count once. Earlier entries may be outside this window."}</p>
      <ul className="station-book-breakdown">
        {contracts.map(contract => <li key={contract.symbol}>
          <b>{contract.symbol}</b>
          <strong>{asMoney(contract.net)}</strong>
          {contracts.length > 1 && largest > 0 ? <span className="station-paper-contribution" aria-hidden="true">
            <span data-loss={contract.net < 0} style={{ width: Math.abs(contract.net) / largest * 50 + "%" }}/>
          </span> : null}
          <small>{chinese ? contract.count + " 笔成交，含手续费 " : contract.count + (contract.count === 1 ? " fill, including " : " fills, including ")}
            {usdt(contract.fees / 100)}{chinese ? "" : " in fees"}</small>
        </li>)}
      </ul>
      <details>
        <summary>{chinese ? "查看已保存的成交记录" : "Inspect saved fills"}</summary>
        <ol className="station-book-breakdown station-book-records" tabIndex={0} aria-label={chinese ? "已保存的模拟成交" : "Saved paper fills"}>
          {rows.map(row => <li key={row.id}>
            <b>{row.symbol} · {row.closed ? chinese ? "平仓" : "Close" : chinese ? "开仓" : "Entry"}</b>
            <strong>{asMoney(row.net)}</strong>
            <small>{chinese ? "手续费" : "Fee"}: {usdt(row.fee / 100)} · <time dateTime={row.timestamp}>{row.timestamp}</time></small>
            <small>{chinese ? "成交" : "Fill"}: <code>{row.id}</code></small>
            <small>{chinese ? "决策" : "Decision"}: <code>{row.decision}</code></small>
          </li>)}
        </ol>
      </details>
    </details>
  </section>;
}

function PaperPortfolioIntelligence({ position, review, quoteSymbol, chinese }: {
  position: PaperPosition;
  review: ReturnType<typeof buildPaperPortfolioAttribution<Decision>>;
  quoteSymbol: string | null;
  chinese: boolean;
}) {
  const { fill, decision, gross, amount, entryFee, entryPrice, lastPrice, providerTimestamp: quoteTimestamp, ageSeconds } = review;
  const missing = chinese ? "暂无数据" : "Unavailable";
  const signedAmount = (value: number | null) => value === null ? missing
    : value !== 0 && Math.abs(value) < .000001 ? (value < 0 ? "−" : "+") + "<0.000001 USDT"
    : value.toLocaleString("en-US", { signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 6 }) + " USDT";
  const formatPrice = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 10 });
  const quoteAge = ageSeconds === null ? null : chinese ? `报价于 ${ageSeconds} 秒前` : `Quote ${ageSeconds}s ago`;
  const side = position.direction === "long" ? (chinese ? "做多" : "Long") : position.direction === "short" ? (chinese ? "做空" : "Short") : "—";

  const priceCopy=paperLastPriceAttributionCopy(chinese);
  const agent=decision?.snapshot?.agent;
  const evidence=Array.isArray(agent?.evidence)?agent.evidence.filter((item):item is string=>typeof item==="string").slice(0,4):[];
  const risks=Array.isArray(agent?.risks)?agent.risks.filter((item):item is string=>typeof item==="string").slice(0,4):[];
  const decisionSnapshot=decision?.snapshot;
  const captureStatus=decisionSnapshot?.marketEvidenceStatus??"missing";
  const matchingCapture = captureStatus === "verified" && decisionSnapshot?.marketEvidence?.symbol === position.symbol;
  const canShowAiNote = matchingCapture && typeof agent?.rationale === "string" && Boolean(agent.rationale.trim());
  const quoteLabel = quoteSymbol && quoteSymbol !== position.symbol
    ? chinese ? "请选择持仓合约以查看报价" : "Select the held contract to see its price."
    : review.status === "stale" ? chinese ? "报价已过期，暂停计算。" : "This price is stale. The change is withheld."
    : review.status === "before_entry" ? chinese ? "报价早于开仓，等待新成交。" : "This quote predates the entry. Waiting for a newer trade."
    : review.status === "unverified" ? chinese ? "无法核实持仓或报价。" : "The position or quote could not be verified."
    : lastPrice === null ? chinese ? "等待持仓合约的报价。" : "Waiting for a price for this position."
    : chinese ? "最新成交价" : "Last traded price";
  const gap = !fill ? (chinese ? "无法确定唯一的开仓成交。" : "No unique opening fill was found.")
    : !decision ? (chinese ? "未找到关联的开仓决策。" : "No matching entry decision.")
    : !canShowAiNote ? (chinese ? "未提供可验证的 AI 记录。" : "No verified AI note is available.")
    : null;

  return <section className="station-portfolio-intelligence" aria-labelledby="station-portfolio-intelligence-title">
    <div className="station-portfolio-head">
      <div>
        <span className="station-eyebrow">{chinese ? "模拟持仓" : "Paper position"} · {position.symbol} · {side}</span>
        <h3 id="station-portfolio-intelligence-title">{chinese ? "开仓以来有何变化？" : "What changed since entry?"}</h3>
      </div>
      <span className="station-portfolio-scope">{chinese ? "只读" : "READ ONLY"}</span>
    </div>
    <article className="station-portfolio-calculation">
      <div>
        <span>{chinese ? "扣除开仓手续费后的模拟变动" : "Paper change after entry fee"}</span>
        <b data-state={amount === null ? "unavailable" : amount >= 0 ? "positive" : "negative"}>{signedAmount(amount)}</b>
      </div>
      <p>{lastPrice !== null && entryPrice !== null
        ? <>{chinese ? `开仓价 ${formatPrice(entryPrice)} → 最新成交价 ${formatPrice(lastPrice)} USDT`
          : `Entry ${formatPrice(entryPrice)} → last trade ${formatPrice(lastPrice)} USDT`}
          <span className="station-paper-size">{chinese ? `${formatPrice(Number(position.quantity))} 份`
            : `${formatPrice(Number(position.quantity))} ${Number(position.quantity) === 1 ? "unit" : "units"}`}
            {quoteAge ? ` · ${quoteAge}` : null}</span></>
        : <>{quoteLabel}{quoteAge ? ` ${quoteAge}.` : null}</>}</p>
      <dl className="station-paper-bridge">
        <div><dt>{chinese ? "价格变动影响" : "Price effect"}</dt><dd>{signedAmount(gross)}</dd></div>
        <div><dt>{chinese ? "开仓手续费" : "Entry fee"}</dt><dd>{signedAmount(entryFee === null ? null : -entryFee)}</dd></div>
        <div><dt>{chinese ? "资金费" : "Funding"}</dt><dd>{chinese ? "未模拟" : "Not modeled"}</dd></div>
      </dl>
      <small>{chinese ? "仅为未平仓模拟持仓的变动。不含平仓手续费，不是已实现盈亏或实盘收益。" : "Open paper position only. Excludes exit fees. This is not realized P&L or a live account return."}</small>
      {review.status === "missing_fee" ? <small>{chinese ? "未记录有效开仓手续费，无法计算净变动。" : "The entry fee is missing or invalid, so the net change is unavailable."}</small> : null}
      {gap ? <small>{gap}</small> : null}
    </article>
    <details className="station-paper-records">
      <summary>{chinese ? "查看计算过程和开仓记录" : "View calculation and entry records"}</summary>
      <p>{priceCopy.formula} {chinese ? "做多方向为 +1，做空方向为 −1。" : "Long uses +1. Short uses −1."}</p>
      <p>{chinese ? "名义敞口（数量 × 价格，并非账户权益）" : "Gross exposure (units × price, not account equity)"}:
        {" "}{chinese ? "开仓时" : "at entry"} {review.entryExposure === null ? missing : usdt(review.entryExposure)}
        {" · "}{chinese ? "最新成交时" : "at last trade"} {review.latestExposure === null ? missing : usdt(review.latestExposure)}
      </p>

      <div className="station-portfolio-sources">
        <div><span>{chinese?"持仓记录":"POSITION RECORD"}</span><code>{position.id}</code><small>{chinese?"已保存的模拟持仓":"Persisted paper position"} · {Number.isFinite(Date.parse(position.opened_at)) ? exactTime(position.opened_at) : missing}</small></div>
        <div><span>{chinese?"市场报价":"MARKET QUOTE"}</span><b>{quoteSymbol===position.symbol&&quoteTimestamp?`${quoteLabel} · ${quoteSymbol}`:quoteLabel}</b><small>{quoteSymbol===position.symbol?(quoteTimestamp?`Bitget USDT-FUTURES · ${exactTime(quoteTimestamp)}`:chinese?"Bitget USDT-FUTURES · 缺少提供方时间":"Bitget USDT-FUTURES · provider timestamp missing"):chinese?"没有与持仓合约匹配的可用报价":"No available quote matching the held contract"}</small></div>
        <div><span>{chinese?"开仓成交":"OPENING FILL"}</span>{fill?<code>{fill.id}</code>:<b>{chinese?"未解析":"Unresolved"}</b>}<small>{fill?`decision ${fill.decision_id}`:chinese?"没有匹配的已保存成交":"No matching saved fill was resolved"}</small></div>
      </div>
      <div className="station-portfolio-ai">
        <div className="station-portfolio-ai-head"><b>{chinese?"开仓时的 AI 记录":"AI note recorded at entry"}</b>{decision?<code>decision {decision.id}</code>:null}</div>
        {canShowAiNote&&decision? <>
          <p>{agent!.rationale}</p>
          {evidence.length?<div><span>{chinese?"记录的观察":"RECORDED OBSERVATIONS"}</span><ul>{evidence.map((item,index)=><li key={`${index}-${item}`}>{item}</li>)}</ul></div>:null}
          {risks.length?<div><span>{chinese?"记录的风险":"RECORDED RISKS"}</span><ul>{risks.map((item,index)=><li key={`${index}-${item}`}>{item}</li>)}</ul></div>:null}
          <small>{chinese?"决策来源":"Decision source"}: fill <code>{fill?.id}</code> · market input captured <code>{decisionSnapshot?.marketEvidenceCapturedAt??exactTime(decision.as_of)}</code> · SHA-256 <code>{decisionSnapshot?.marketEvidenceDigest?.slice(0,16)}…</code></small>
          {decisionSnapshot?.researchRunId?<small>{chinese?"关联研究记录":"Linked research record"}: <code>{decisionSnapshot.researchRunId}</code> · {chinese?"本面板未重新校验其来源内容。":"its source content is not revalidated in this panel."}</small>:null}
          {decisionSnapshot?.marketEvidence?<details className="station-portfolio-capture"><summary>{chinese?`查看已验证的 4H 输入 · ${decisionSnapshot.marketEvidence.candles.length} 根 K 线`:`View verified 4H input · ${decisionSnapshot.marketEvidence.candles.length} candles`}</summary><div className="station-portfolio-capture-meta"><span>Bitget {decisionSnapshot.marketEvidence.marketCategory} · {decisionSnapshot.marketEvidence.source}</span><span>{chinese?"采集":"Captured"} {exactTime(decisionSnapshot.marketEvidence.capturedAt)} · {chinese?"提供方":"Provider"} {decisionSnapshot.marketEvidence.providerTimestamp?exactTime(decisionSnapshot.marketEvidence.providerTimestamp):chinese?"时间戳不可用":"timestamp unavailable"}</span><details><summary>{chinese?"完整 SHA-256":"Full SHA-256"}</summary><code>{decisionSnapshot.marketEvidenceDigest}</code></details></div><div className="station-portfolio-capture-table" role="region" tabIndex={0} aria-label={chinese?"4 小时 K 线明细":"4-hour candle data"}><table aria-label={chinese?"已验证的 Bitget 4 小时 K 线输入":"Verified Bitget 4 hour candle input"}><thead><tr><th scope="col">{chinese?"时间 UTC":"Time UTC"}</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th><th scope="col">Volume</th><th scope="col">Turnover</th></tr></thead><tbody>{decisionSnapshot.marketEvidence.candles.map(candle=><tr key={candle.timestamp}><td><time dateTime={new Date(candle.timestamp).toISOString()}>{new Date(candle.timestamp).toISOString()}</time></td><td>{candle.open}</td><td>{candle.high}</td><td>{candle.low}</td><td>{candle.close}</td><td>{candle.volume??"—"}</td><td>{candle.turnover??"—"}</td></tr>)}</tbody></table></div></details>:null}
          <small>{chinese?"该摘要和观察来自已保存的 AI 输出。哈希验证了保存的 Bitget K 线快照完整性；不会独立验证 AI 解释或市场含义。":"This is the saved AI output. The hash verifies the stored Bitget candle capture's integrity; it does not independently validate the AI interpretation or market meaning."}</small>
        </>:decision&&matchingCapture?<p>{chinese?"开仓时未记录 AI 说明。":"No AI note was recorded at entry."}</p>
        :decision&&captureStatus==="verified"?<p>{chinese?"没有与此合约匹配的已验证市场快照，AI 记录已隐藏。":"There is no verified snapshot for this contract. The AI note is hidden."}</p>
        :decision?<p>{captureStatus==="unverified"?chinese?"该决策的市场输入校验失败，AI 摘要已隐藏。":"The decision's market input failed integrity verification, so its AI note is hidden.":chinese?"此旧决策没有可验证的 K 线输入快照，未显示 AI 摘要。":"This decision has no verifiable candle input capture, so its AI note is hidden."} <code>{decision.id}</code></p>
        :<p>{fill?chinese?"找到了开仓成交，但没有匹配的已保存 AI 决策；仅显示持仓记录和报价计算。":"An opening fill was found, but no linked saved AI decision. Only the position record and quote calculation are shown.":chinese?"未在已加载的成交记录中找到可匹配的开仓成交；AI 归因不可用。":"No matching opening fill was found in the loaded ledger; AI attribution is unavailable."}</p>}
      </div>
      <p className="station-portfolio-limit">{chinese?"范围：仅此 Tidelight 模拟账户和单个合约。不会读取实盘余额或其他场所；陈旧报价不用于计算。数值为 USDT，不假设与 USD 等价。":"Scope: this Tidelight paper account and one contract only. No live balances or other venues are read; stale quotes are excluded. Values are USDT; no USD equivalence is assumed."}</p>
    </details>
  </section>;
}
const LIVE_TERMS=[
  {key:"market_risk",title:"Market and liquidation risk",body:"US stock perpetuals are leveraged derivatives. Price gaps, volatility and liquidation can rapidly reduce or eliminate the margin you commit; weekend and overnight liquidity can be thin."},
  {key:"liquidation",title:"Margin, fees and execution",body:"Market orders can fill at a different price than the quote shown. Funding, trading fees, slippage and exchange risk controls affect results. You are responsible for maintaining margin and monitoring positions."},
  {key:"api_permissions",title:"Exchange account and permissions",body:"You must own and be authorized to use the connected Bitget account, comply with Bitget terms and local law, and grant only the API permissions needed for trading. Never enable withdrawals for a trading key."},
  {key:"key_security",title:"Credential security",body:"Tidelight stores API credentials encrypted server-side. You remain responsible for key scope, IP allowlisting, rotation and revocation. Do not share keys or paste them into chat."},
  {key:"manual_orders",title:"Your order responsibility",body:"You will review each live order and its size before submission. Research, charts and agent analysis are informational and do not guarantee outcomes or make decisions on your behalf."},
] as const;
const tradeSide=(fill:Fill):"B"|"S"=>fill.action==="open_long"||(fill.action==="close"&&fill.direction==="short")?"B":"S";

function hasCurrentFunding(funding: MarketPayload["funding"], now: number): funding is NonNullable<MarketPayload["funding"]> {
  if (!funding || !Number.isFinite(now) || !Number.isFinite(funding.rate)) return false;
  const { providerTimestamp, receivedAt, nextUpdate } = funding;
  return Number.isSafeInteger(providerTimestamp) && Number.isSafeInteger(receivedAt)
    && receivedAt <= now && now - receivedAt <= 15_000
    && providerTimestamp <= receivedAt + 5_000 && now - providerTimestamp <= 15_000
    && Number.isSafeInteger(nextUpdate) && nextUpdate > Math.max(now, providerTimestamp);
}

function FundingStat({funding, now, chinese}: {
  funding: MarketPayload["funding"];
  now: number | null;
  chinese: boolean;
}) {
  const title = chinese ? "资金费率 / 下次更新" : "FUNDING / NEXT UPDATE";
  if (now === null || !hasCurrentFunding(funding, now)) {
    return <div className="station-funding"><span>{title}</span><b>—</b></div>;
  }
  const seconds = Math.ceil((funding.nextUpdate - now) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const countdown = [hours, minutes, seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
  const interval = funding.intervalHours;
  const cadence = interval !== null && Number.isInteger(interval) && interval > 0 && interval <= 24
    ? " · " + interval + (chinese ? "小时" : "h") : "";
  return <div className="station-funding">
    <span>{title}</span>
    <b className={funding.rate >= 0 ? "positive" : "negative"}>{(funding.rate * 100).toFixed(4)}%</b>
    <small>{countdown}{cadence}</small>
  </div>;
}

function PaperExecutionEstimate({action,quantity,direction,symbol,market,clientRequestStartedAt,now,chinese,pendingOrder=false}:{action:"open_long"|"open_short"|"close";quantity:number;direction:"long"|"short"|null;symbol:string;market:MarketPayload|null;clientRequestStartedAt:number|null;now:number;chinese:boolean;pendingOrder?:boolean}){
  const isClose=action==="close";
  const {primarySide:entrySide,secondarySide:exitSide}=executionSidesForAction(action,direction);
  const book=market?.market.symbol===symbol?market.orderbook:undefined;
  const {bestAsk,bestBid}=bestExecutableBookPrices(book?.asks??[],book?.bids??[]);
  const validBook=bestAsk!==null&&bestBid!==null&&bestAsk>=bestBid;
  const referencePrice=validBook?(bestAsk!+bestBid!)/2:null;
  const levels=(side:ExecutionSide,halfDepth=false):ExecutionBookLevel[]=>{
    const rows=side==="buy"?book?.asks??[]:book?.bids??[];
    return halfDepth?rows.map(level=>({...level,size:level.size*.5})):rows;
  };
  const snapshotNow=serverAnchoredSnapshotNow(book?.receivedAt,clientRequestStartedAt,now,book?.processingMs);
  const sweep=(side:ExecutionSide|null,stress=false)=>side?estimateBookSweep({levels:levels(side,stress),side,quantity,referencePrice,oppositeBestPrice:side==="buy"?bestBid:bestAsk,bookTimestamp:validBook?book?.timestamp??null:null,receivedAt:book?.receivedAt,now:snapshotNow}):null;
  const entry=sweep(entrySide),exit=sweep(exitSide),stressEntry=sweep(entrySide,true),stressExit=sweep(exitSide,true);
  const sensitivity=entrySide?estimateSizeSensitivity({levels:levels(entrySide),side:entrySide,quantity,referencePrice,oppositeBestPrice:entrySide==="buy"?bestBid:bestAsk,bookTimestamp:validBook?book?.timestamp??null:null,receivedAt:book?.receivedAt,now:snapshotNow}):[];
  const validQuantity=Number.isFinite(quantity)&&quantity>0;
  const tradeDirection=action==="open_long"?"long":action==="open_short"?"short":direction;
  const funding= !isClose&&tradeDirection&&market?.market.symbol===symbol&&referencePrice&&isFreshBookTimestamp(book?.timestamp,book?.receivedAt,snapshotNow)&&hasCurrentFunding(market.funding,snapshotNow)
    ? estimateFundingAtRate({notional:quantity*referencePrice,direction:tradeDirection,rate:market.funding.rate,rateReceivedAt:clientRequestStartedAt,now,maxAgeMs:15_000})
    : null;
  const line=(label:string,result:ReturnType<typeof estimateBookSweep>|null)=><div className="execution-estimate-row"><span>{label}</span>{!validQuantity?<b>Unavailable · enter a valid size</b>:!result||result.status==="unavailable"?<b>Unavailable · fresh book required</b>:<b className={result.status==="estimated"?"":"execution-estimate-warning"}>{result.status==="estimated"?`${result.slippageBps!.toFixed(1)} bps · ${usd(result.averagePrice!,4)}`:`${result.coveragePct.toFixed(0)}% depth · incomplete`}</b>}</div>;
  const stressUnavailable=!stressEntry||stressEntry.status==="unavailable"||(!isClose&&(!stressExit||stressExit.status==="unavailable"));
  const stressIncomplete=stressEntry?.status==="insufficient_depth"||(!isClose&&stressExit?.status==="insufficient_depth");
  return <section className="execution-estimate" aria-label="Visible order book execution estimate">
    <header><span>BITGET · VISIBLE BOOK</span><b>{Number.isFinite(quantity)&&quantity>0?`${quantity.toFixed(4)} contract units`:"Size unavailable"}</b></header>
    {line(isClose?"Close sweep":pendingOrder?"Current-book entry scenario":"Entry sweep",entry)}{isClose?null:line("Exit sweep",exit)}
    {isClose?null:<div className="execution-estimate-row"><span>{chinese?"按当前费率估算":"Funding at current rate"}</span><b className={funding?.status==="estimated"?"":"execution-estimate-warning"}>{funding?.status==="estimated"?`${funding.cost!>0?(chinese?"预计支付 ":"Would pay "):funding.cost!<0?(chinese?"预计收取 ":"Would receive "):(chinese?"约 ":"About ")}${usd(Math.abs(funding.cost!),2)} · ${(funding.rate!*100).toFixed(4)}%`:chinese?"不可用 · 需要最新资金费率":"Unavailable · fresh funding rate required"}</b></div>}
    <div className="execution-estimate-stress"><span>50% depth stress</span><b className={stressIncomplete||stressUnavailable?"execution-estimate-warning":""}>{!validQuantity?"Unavailable · enter a valid size":stressUnavailable?"Unavailable · fresh book required":stressIncomplete?"Insufficient visible depth":isClose?`${stressEntry!.slippageBps!.toFixed(1)} bps · close`:`${stressEntry!.slippageBps!.toFixed(1)} / ${stressExit!.slippageBps!.toFixed(1)} bps · entry / exit`}</b></div>
    {sensitivity.map(({multiplier,sweep:result})=><div key={multiplier} className="execution-estimate-row"><span>{chinese?`${multiplier}× 仓位 · ${isClose?"平仓":"入场"}情景`:`${multiplier}× size · ${isClose?"close":"entry"} scenario`}</span><b className={result.status==="estimated"?"":"execution-estimate-warning"}>{!validQuantity?(chinese?"不可用 · 请输入有效数量":"Unavailable · enter a valid size"):result.status==="estimated"?`${result.slippageBps!.toFixed(1)} bps · ${usd(result.averagePrice!,4)}`:result.status==="insufficient_depth"?(chinese?`深度覆盖 ${result.coveragePct.toFixed(0)}% · 不完整`:`${result.coveragePct.toFixed(0)}% depth · incomplete`):(chinese?"不可用 · 需要最新订单簿":"Unavailable · fresh book required")}</b></div>)}
    <p>{chinese?"仓位情景使用同一可见订单簿，不会更改拟议订单。":"Size scenarios use the same visible book and do not change the proposed order."}</p>
    <p>{chinese?"仅估算当前公开数据；成交、手续费与后续资金费率可能变化。":"Current public data only; fills, fees and future funding rates can change."}{pendingOrder?chinese?" 限价或条件单之后可能在不同订单簿成交。":" A resting order may fill against a different book.":""}</p>
  </section>;
}

function CandlestickChart({candles,symbol,lastPrice,interval,fills,position}:{candles:Candle[];symbol:string;lastPrice:number|null;interval:string;fills:Fill[];position:PaperPosition|null}){
  const visible=candles.slice(-96);
  if(visible.length<2)return <div className="station-chart-empty">Bitget candles are loading for this contract.</div>;
  const rawLow=Math.min(...visible.map(c=>c.low)),rawHigh=Math.max(...visible.map(c=>c.high)),rawSpan=rawHigh-rawLow||Math.max(rawHigh*.01,.01),floor=rawLow-rawSpan*.06,ceiling=rawHigh+rawSpan*.06,span=ceiling-floor||1;
  const plot={left:30,right:900,top:24,bottom:304,volTop:330,volBottom:394};
  const slot=(plot.right-plot.left)/visible.length,body=Math.max(2,Math.min(8,slot*.62)),maxVol=Math.max(1,...visible.map(c=>c.volume??0));
  const yAt=(price:number)=>plot.bottom-((price-floor)/span)*(plot.bottom-plot.top),xAt=(index:number)=>plot.left+slot*(index+.5);
  const highs=Array.from({length:5},(_,i)=>ceiling-(span*i/4));
  const markers:ShareMarker[]=[];
  for(const fill of fills.filter(item=>item.symbol===symbol&&item.fill_price>0)){
    const stamp=new Date(fill.created_at).getTime();if(stamp<visible[0].timestamp||stamp>visible.at(-1)!.timestamp)continue;
    markers.push({side:tradeSide(fill),timestamp:stamp,price:fill.fill_price});
  }
  if(position?.symbol===symbol&&position.opened_at){
    const stamp=new Date(position.opened_at).getTime();
    if(stamp>=visible[0].timestamp&&stamp<=visible.at(-1)!.timestamp&&!markers.some(m=>Math.abs(m.timestamp-stamp)<60_000))markers.push({side:position.direction==="long"?"B":"S",timestamp:stamp,price:position.entry_fill});
  }
  const markerPoints=markers.map((marker,index)=>{
    const candleIndex=visible.reduce((best,candle,i)=>Math.abs(candle.timestamp-marker.timestamp)<Math.abs(visible[best].timestamp-marker.timestamp)?i:best,0);
    return {...marker,index,x:xAt(candleIndex),y:Math.max(plot.top+8,Math.min(plot.bottom-8,yAt(marker.price)+(index%2?10:-10)))};
  });
  const first=visible[0],last=visible.at(-1)!;
  return <div className="station-chart-canvas"><svg viewBox="0 0 1000 440" role="img" aria-label={symbol+" Bitget "+interval+" candlestick chart"}>
    {highs.map((price,index)=>{const y=plot.top+index*(plot.bottom-plot.top)/4;return <g key={index}><line x1={plot.left} x2={plot.right} y1={y} y2={y} className="station-grid"/><text x={plot.right+12} y={y+4} className="station-axis">{price.toLocaleString(undefined,{maximumFractionDigits:4})}</text></g>;})}
    {visible.map((candle,index)=>{const x=xAt(index),up=candle.close>=candle.open,color=up?"#28d5b8":"#e77a82",openY=yAt(candle.open),closeY=yAt(candle.close),volumeHeight=(plot.volBottom-plot.volTop)*(candle.volume??0)/maxVol;return <g key={candle.timestamp} className={up?"station-candle-up":"station-candle-down"}><title>{time(candle.timestamp)+" · O "+candle.open+" H "+candle.high+" L "+candle.low+" C "+candle.close}</title><line x1={x} x2={x} y1={yAt(candle.high)} y2={yAt(candle.low)} stroke={color} strokeWidth="1.2"/><rect x={x-body/2} y={Math.min(openY,closeY)} width={body} height={Math.max(1.5,Math.abs(closeY-openY))} rx=".6" fill={color}/><rect x={x-body/2} y={plot.volBottom-volumeHeight} width={body} height={volumeHeight} fill={color} opacity=".45"/></g>;})}
    {lastPrice&&lastPrice>0?<g><line x1={plot.left} x2={plot.right} y1={yAt(lastPrice)} y2={yAt(lastPrice)} className="station-last-line"/><rect x="905" y={yAt(lastPrice)-10} width="86" height="20" rx="5" className="station-price-chip"/><text x="948" y={yAt(lastPrice)+4} textAnchor="middle" className="station-price-text">{lastPrice.toLocaleString(undefined,{maximumFractionDigits:4})}</text></g>:null}
    {markerPoints.map(marker=><g key={String(marker.timestamp)+"-"+marker.index} transform={"translate("+marker.x+" "+marker.y+")"} className={marker.side==="B"?"station-fill-marker buy":"station-fill-marker sell"}><title>{marker.side==="B"?"Buy / long entry":"Sell / short entry or long exit"}</title><circle r="7"/><text textAnchor="middle" dominantBaseline="central">{marker.side}</text></g>)}
    <line x1={plot.left} x2={plot.right} y1={plot.volTop-8} y2={plot.volTop-8} className="station-grid"/>
    <text x={plot.left} y="420" className="station-axis">{time(first.timestamp)}</text><text x={plot.right} y="420" textAnchor="end" className="station-axis">{time(last.timestamp)}</text><text x={plot.left} y={plot.volTop+10} className="station-volume-label">VOLUME</text>
  </svg></div>;
}

function OrderBook({payload,tab,setTab,chinese,onPrice}:{payload:MarketPayload|null;tab:"book"|"trades";setTab:(tab:"book"|"trades")=>void;chinese:boolean;onPrice:(value:number)=>void}){
  const [groupSize,setGroupSize]=useState(0.01);
  const group=(levels:Depth[])=>{const buckets=new Map<number,number>();for(const level of levels){const groupedPrice=Math.floor(level.price/groupSize)*groupSize;buckets.set(groupedPrice,(buckets.get(groupedPrice)??0)+level.size);}return Array.from(buckets,([price,size])=>({price,size}));};
  const asks=group(payload?.orderbook.asks??[]).slice(0,8).reverse(),bids=group(payload?.orderbook.bids??[]).slice(0,8);
  const maxSize=Math.max(1,...asks.map(x=>x.size),...bids.map(x=>x.size));
  const askTotal=asks.reduce((sum,item)=>sum+item.size,0),bidTotal=bids.reduce((sum,item)=>sum+item.size,0),buyRatio=askTotal+bidTotal?Math.round(bidTotal/(askTotal+bidTotal)*100):50;
  const bestAsk=payload?.orderbook.asks[0]?.price,bestBid=payload?.orderbook.bids[0]?.price,spread=bestAsk&&bestBid?bestAsk-bestBid:null;
  return <section className="station-panel station-depth">
    <div className="station-panel-head"><div><span className="station-eyebrow">{chinese?"BITGET · 公开市场数据":"BITGET · PUBLIC MARKET DATA"}</span><h2>{chinese?"市场深度":"Market depth"}</h2></div><div className="station-tabs"><button type="button" aria-pressed={tab==="book"} onClick={()=>setTab("book")}>{chinese?"订单簿":"Order book"}</button><button type="button" aria-pressed={tab==="trades"} onClick={()=>setTab("trades")}>{chinese?"近期成交":"Recent trades"}</button></div></div>
    {!payload?<p className="station-data-note" role="status">{chinese?"正在等待 Bitget 市场数据…":"Waiting for Bitget market data…"}</p>:tab==="book"?<><div className="station-book-labels"><span>{chinese?"价格（USDT）":"Price (USDT)"}</span><span>{chinese?"数量":"Size"}</span><span>{chinese?"累计":"Total"}</span></div><div className="station-book-asks">{asks.map((level,index)=><button type="button" className="station-book-row ask" key={"a"+index} onClick={()=>onPrice(level.price)} title="Use this price in the limit ticket"><i style={{width:Math.max(2,level.size/maxSize*100)+"%"}}/><b>{level.price.toLocaleString(undefined,{maximumFractionDigits:4})}</b><span>{level.size.toFixed(4)}</span><small>{(level.price*level.size).toLocaleString(undefined,{maximumFractionDigits:2})}</small></button>)}</div><div className="station-spread"><b>{payload?usd(payload.market.lastPrice,4):"—"}</b><span>{spread===null?(chinese?"价差计算中":"Spread waiting"):(chinese?"价差 "+spread.toFixed(4)+" USDT":"Spread "+spread.toFixed(4)+" USDT")}</span></div><div className="station-book-bids">{bids.map((level,index)=><button type="button" className="station-book-row bid" key={"b"+index} onClick={()=>onPrice(level.price)} title="Use this price in the limit ticket"><i style={{width:Math.max(2,level.size/maxSize*100)+"%"}}/><b>{level.price.toLocaleString(undefined,{maximumFractionDigits:4})}</b><span>{level.size.toFixed(4)}</span><small>{(level.price*level.size).toLocaleString(undefined,{maximumFractionDigits:2})}</small></button>)}</div><div className="station-book-footer"><div className="station-depth-ratio" aria-label={`Bid depth ${buyRatio}%, ask depth ${100-buyRatio}%`}><b>B {buyRatio}%</b><i><span style={{width:buyRatio+"%"}}/></i><b>S {100-buyRatio}%</b></div><label>Group<select aria-label="Order book price grouping" value={groupSize} onChange={event=>setGroupSize(Number(event.target.value))}><option value={0.01}>0.01</option><option value={0.1}>0.1</option><option value={1}>1</option></select></label></div><p className="station-data-note">{chinese?"Bitget 公开市场深度 · 随行情快照更新":"Public depth from Bitget · grouped for display; select a price to populate the limit ticket"}</p></>:<div className="station-trades">{(payload?.trades??[]).slice(0,14).map(trade=><div className="station-trade-row" key={trade.id}><b className={trade.side==="buy"?"buy":"sell"}>{trade.price.toLocaleString(undefined,{maximumFractionDigits:4})}</b><span>{trade.size.toFixed(4)}</span><small>{time(trade.timestamp)}</small></div>)}</div>}
  </section>;
}

function LiveTradePanel({symbol,price,leverage,setLeverage}:{symbol:string;price:number|null;leverage:number;setLeverage:(value:number)=>void}){
  const router=useRouter();
  const [account,setAccount]=useState<LiveAccount|null>(null);
  const [accountError,setAccountError]=useState("");
  const [margin,setMargin]=useState("50");
  const [action,setAction]=useState<"open_long"|"open_short"|"close"|null>(null);
  const [acknowledged,setAcknowledged]=useState(false);
  const [mfaCode,setMfaCode]=useState("");
  const [mfaVerified,setMfaVerified]=useState(false);
  const [mfaBusy,setMfaBusy]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const liveOrderDialogRef=useRef<HTMLElement>(null);
  const liveOrderCloseRef=useRef<HTMLButtonElement>(null);
  function closeLiveOrder(){if(busy)return;setAction(null);setMfaCode("");setMfaVerified(false);}
  useModalKeyboard({open:action!==null,dialogRef:liveOrderDialogRef,initialFocusRef:liveOrderCloseRef,onEscape:closeLiveOrder,closeOnEscape:!busy});
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    const refresh=async()=>{try{const response=await fetch("/api/futures/live-account?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:controller.signal});const next=await response.json() as LiveAccount&{error?:string};if(!response.ok)throw new Error(next.error??"Live account unavailable.");if(active){setAccount(next);setAccountError("");}}catch(cause){if(active&&!(cause instanceof DOMException&&cause.name==="AbortError"))setAccountError(cause instanceof Error?cause.message:"Live account unavailable.");}};
    void refresh();const timer=window.setInterval(()=>void refresh(),10000);
    return()=>{active=false;controller.abort();window.clearInterval(timer);};
  },[symbol]);
  const position=account?.positions[0]??null;
  const quantity=price&&Number(margin)>0?Math.floor((Number(margin)*leverage/price)*1e6)/1e6:0;
  async function verifyAuthenticator(){
    if(!/^\d{6}$/.test(mfaCode)){setError("Enter the six-digit code from your authenticator app.");return;}
    setMfaBusy(true);setError("");
    try{
      const client=createClient();
      const {data,error:factorError}=await client.auth.mfa.listFactors();
      if(factorError)throw factorError;
      const factor=data.totp.find(item=>item.status==="verified");
      if(!factor)throw new Error("Add and verify an authenticator in Settings before trading live.");
      const {data:challenge,error:challengeError}=await client.auth.mfa.challenge({factorId:factor.id});
      if(challengeError)throw challengeError;
      const {error:verifyError}=await client.auth.mfa.verify({factorId:factor.id,challengeId:challenge.id,code:mfaCode});
      if(verifyError)throw verifyError;
      setMfaVerified(true);setError("");
    }catch(cause){setError(cause instanceof Error?cause.message:"Authenticator verification failed.");}
    finally{setMfaBusy(false);}
  }
  async function submit(){
    if(!action||!acknowledged||!mfaVerified)return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/futures/live-order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,action,margin:action==="close"?0:Number(margin),leverage,confirmation:"PLACE LIVE FUTURES ORDER"})});
      const result=await response.json() as {accepted?:boolean;orderId?:string|null;clientOid?:string;error?:string};
      if(!response.ok||!result.accepted)throw new Error(result.error??"Bitget did not confirm this order.");
      setNotice("Bitget accepted the live order · "+(result.orderId?"Order "+result.orderId:"Ref "+result.clientOid));
      setAction(null);setAcknowledged(false);
      window.setTimeout(()=>router.refresh(),800);
    }catch(cause){setError(cause instanceof Error?cause.message:"Live order could not be confirmed.");}
    finally{setBusy(false);}
  }
  return <section className="station-panel station-live-ticket">
    <div className="station-panel-head"><div><span className="station-eyebrow">LIVE EXECUTION · BITGET</span><h2>Trade {symbol}</h2></div><span className="station-leverage">ISOLATED · {leverage}×</span></div>
    <div className="station-live-wallet"><div><span>USDT equity</span><b>{account?usd(account.equityUSDT):"—"}</b></div><div><span>Available</span><b>{account?usd(account.availableUSDT):"—"}</b></div></div>
    <LeverageControl value={leverage} margin={Number(margin)} onChange={setLeverage} disabled={!!position}/>
    <label className="station-size-field"><span>Isolated margin <small>USDT · cap $250 per order</small></span><span className="station-size-input"><input type="number" min="10" max="250" step="1" value={margin} onChange={event=>setMargin(event.target.value)} disabled={!!position}/></span></label>
    <div className="station-live-estimate"><span>Market execution</span><b>{price?usd(price,4)+" USDT":"Waiting for Bitget quote"}</b><span>Est. quantity · {leverage}×</span><b>{quantity?quantity.toFixed(6)+" "+symbol.replace("USDT",""):"—"}</b><span>Account mode</span><b>{account?.holdMode?.replaceAll("_"," ")??"Loading…"}</b></div>
    {!position?<div className="station-ticket-switch"><button type="button" className="buy" disabled={busy||!price||!!accountError||Number(margin)<10||Number(margin)>250||Number(margin)>(account?.availableUSDT??0)} onClick={()=>{setAction("open_long");setAcknowledged(false);setMfaCode("");setMfaVerified(false);setError("");}}>Open Long</button><button type="button" className="sell" disabled={busy||!price||!!accountError||Number(margin)<10||Number(margin)>250||Number(margin)>(account?.availableUSDT??0)} onClick={()=>{setAction("open_short");setAcknowledged(false);setMfaCode("");setMfaVerified(false);setError("");}}>Open Short</button></div>:<div className="station-open-position"><div><span>OPEN {position.side.toUpperCase()} · LIVE</span><b>{position.quantity.toFixed(6)} {symbol.replace("USDT","")}</b></div><div><small>Entry {usd(position.entryPrice,4)}</small><small>Unrealized {usd(position.unrealizedPnl)}</small></div><button type="button" className="station-close-button" disabled={busy||!position.quantity} onClick={()=>{setAction("close");setAcknowledged(false);setMfaCode("");setMfaVerified(false);setError("");}}>Close live position at market</button></div>}
    <p className="station-risk-note">Every live order requires a separate confirmation. New positions are capped at $250 isolated margin and use selected leverage. Check your Bitget positions and order history after execution.</p>
    {accountError?<p className="station-error" role="alert">{accountError}</p>:null}{error?<p className="station-error" role="alert">{error}</p>:null}{notice?<p className="station-notice" role="status">{notice}</p>:null}
    <div className="station-live-footer"><span>Live position snapshot refreshes every 10 seconds</span><a href="/settings">API connection settings ↗</a></div>
    {action?<div className="station-modal-backdrop"><section ref={liveOrderDialogRef} tabIndex={-1} className="station-terms-modal station-live-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="live-order-confirm-title"><button ref={liveOrderCloseRef} className="station-modal-close" type="button" aria-label="Cancel live order" disabled={busy} onClick={closeLiveOrder}>×</button><span className="station-eyebrow">BITGET · LIVE ORDER CONFIRMATION</span><h2 id="live-order-confirm-title">{action==="close"?"Close live position":action==="open_long"?"Open live long":"Open live short"} · {symbol}</h2><div className="station-live-order-summary"><div><span>Execution</span><b>Market order</b></div><div><span>Reference price</span><b>{price?usd(price,4)+" USDT":"—"}</b></div><div><span>{action==="close"?"Position quantity":"Estimated quantity"}</span><b>{action==="close"?(position?.quantity??0).toFixed(6)+" "+symbol.replace("USDT",""):quantity.toFixed(6)+" "+symbol.replace("USDT","")}</b></div><div><span>{action==="close"?"Account margin":`Isolated margin · ${leverage}×`}</span><b>{action==="close"?"Bitget position":usd(Number(margin))}</b></div></div><p className="station-terms-note">This submits a real order to Bitget. The final fill price may differ from the quote. Verify the contract, direction and size. Tidelight never requests withdrawal permission.</p><label className="station-live-check"><input type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.target.checked)}/><span>I reviewed this live order and authorize Bitget to submit it.</span></label><div className="station-mfa-stepup"><label htmlFor="live-order-totp">Authenticator code · required for each live order</label><div><input id="live-order-totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event=>{setMfaCode(event.target.value.replace(/\D/g,""));setMfaVerified(false);}} placeholder="000000"/><button type="button" disabled={mfaBusy||mfaCode.length!==6} onClick={()=>void verifyAuthenticator()}>{mfaBusy?"Verifying…":mfaVerified?"Verified ✓":"Verify code"}</button></div></div>{error?<p className="station-error" role="alert">{error}</p>:null}<div className="station-terms-actions"><button type="button" className="station-cancel" disabled={busy} onClick={closeLiveOrder}>Cancel order</button><button type="button" className="station-accept" disabled={!acknowledged||!mfaVerified||busy||!price} onClick={()=>void submit()}>{busy?"Submitting…":"Confirm & send live order"}</button></div></section></div>:null}
  </section>;
}

export default function FuturesTradingStation({signedIn,initialSymbol,researchRunId,cash,paused,position,portfolioOpeningFill,decisions,fills,liveStatus,liveRequestedAt,liveReviewNote,liveKeyConfigured,liveOrdersEnabled}:{signedIn:boolean;initialSymbol?:string;researchRunId?:string;cash:number|null;paused:boolean;position:PaperPosition|null;portfolioOpeningFill:Fill|null;decisions:Decision[];fills:Fill[];liveStatus:AccessStatus;liveRequestedAt:string|null;liveReviewNote:string|null;liveKeyConfigured:boolean;liveOrdersEnabled:boolean}){
  const router=useRouter();
  const {language}=useLanguage();
  const chinese=language==="zh-CN";
  const [marketView,setMarketView]=useState<{symbol:string;interval:Interval}>({symbol:initialSymbol??position?.symbol??"NVDAUSDT",interval:"15m"});
  const {symbol,interval}=marketView;
  const [marketResult,setMarketResult]=useState<{view:typeof marketView;payload:MarketPayload;requestStartedAt:number}|null>(null);
  const payload=marketResult?.payload??null;
  const marketRequestStartedAt=marketResult?.requestStartedAt??null;
  const [heldQuote,setHeldQuote]=useState<{market:Pick<MarketPayload["market"],"symbol"|"lastPrice"|"providerTimestamp">;receivedAt:number;processingMs?:number;requestStartedAt:number}|null>(null);
  const [clockNow,setClockNow]=useState(0);
  const [marketFailure,setMarketFailure]=useState<{view:typeof marketView;message:string}|null>(null);
  const dataError=marketFailure?.view===marketView?marketFailure.message:"";
  const [depthTab,setDepthTab]=useState<"book"|"trades">("book");
  const [accountTab,setAccountTab]=useState<"positions"|"orders"|"assets">("positions");
  const [orderType,setOrderType]=useState<OrderType>("Market");
  const [guideOpen,setGuideOpen]=useState(false);
  const [paperOrders,setPaperOrders]=useState<PaperOrder[]>([]);
  const [limitPrice,setLimitPrice]=useState("");
  const [triggerPrice,setTriggerPrice]=useState("");
  const [postOnly,setPostOnly]=useState(false);
  const [timeInForce,setTimeInForce]=useState("GTC");
  const [tradePreferences,setTradePreferences]=useState<TradePreferences>({confirm:true,priceProtection:true,largeOrderAlert:true});
  const [paperConfirmation,setPaperConfirmation]=useState<"open_long"|"open_short"|"close"|null>(null);
  const [confirmationChecked,setConfirmationChecked]=useState(false);
  const [size,setSize]=useState("50");
  const [leverage,setLeverage]=useState(10);
  useEffect(()=>{const stored=Number(window.localStorage.getItem("tidelight-stocks-perpetual-leverage"));if(Number.isInteger(stored)&&stored>=1&&stored<=100){const timer=window.setTimeout(()=>setLeverage(stored),0);return()=>window.clearTimeout(timer);}},[]);
  function updateLeverage(value:number){setLeverage(value);window.localStorage.setItem("tidelight-stocks-perpetual-leverage",String(value));}
  useEffect(()=>{const timer=window.setTimeout(()=>{try{const saved=JSON.parse(window.localStorage.getItem("tidelight-trade-preferences")??"null") as Partial<TradePreferences>|null;if(saved)setTradePreferences(current=>({...current,...Object.fromEntries(Object.entries(saved).filter(([,value])=>typeof value==="boolean"))}));}catch{}},0);return()=>window.clearTimeout(timer);},[]);
  useEffect(()=>{const tick=()=>setClockNow(Date.now());tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [liveMode,setLiveMode]=useState(false);
  const ledgerRef = useRef<HTMLElement>(null);
  const [ledgerOnScreen, setLedgerOnScreen] = useState(false);
  useEffect(() => {
    const ledger = ledgerRef.current;
    if (!ledger || !signedIn || position || liveMode || fills.length === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setLedgerOnScreen(entry.isIntersecting));
    observer.observe(ledger);
    return () => observer.disconnect();
  }, [signedIn, position, liveMode, fills.length]);
  const [termsOpen,setTermsOpen]=useState(false);
  const liveTermsDialogRef=useRef<HTMLElement>(null);
  const liveTermsCloseRef=useRef<HTMLButtonElement>(null);
  const [terms,setTerms]=useState<Record<string,boolean>>({market_risk:false,liquidation:false,api_permissions:false,key_security:false,manual_orders:false});
  const [accessBusy,setAccessBusy]=useState(false);
  const [accessError,setAccessError]=useState("");
  const [isPaused,setPaused]=useState(paused);
  const [playbook,setPlaybook]=useState<StrategyKey>(BACKTEST_STRATEGY);
  const paperConfirmationDialogRef=useRef<HTMLElement>(null);
  const paperConfirmationCloseRef=useRef<HTMLButtonElement>(null);
  function closePaperConfirmation(){setPaperConfirmation(null);setConfirmationChecked(false);}
  function chooseContract(nextSymbol:string){
    if(nextSymbol===symbol)return;
    setLimitPrice("");
    setTriggerPrice("");
    closePaperConfirmation();
    setMarketResult(null);
    setMarketFailure(null);
    setMarketView({symbol:nextSymbol,interval});
  }
  useModalKeyboard({open:termsOpen,dialogRef:liveTermsDialogRef,initialFocusRef:liveTermsCloseRef,onEscape:()=>setTermsOpen(false)});
  useModalKeyboard({open:paperConfirmation!==null,dialogRef:paperConfirmationDialogRef,initialFocusRef:paperConfirmationCloseRef,onEscape:closePaperConfirmation});
  const activePosition=position?.symbol===symbol?position:null;
  const allTermsAccepted=LIVE_TERMS.every(item=>terms[item.key]);
  const currentPayload=payload?.market.symbol===symbol?payload:null;
  const visiblePayload=marketResult?.view===marketView?currentPayload:null;
  const price=currentPayload?.market.lastPrice??null;
  const quantity=price?Math.max(0,Number(size)||0)*leverage/price:0;
  const heldSymbol=position?.symbol;
  const equityQuote=position&&heldQuote?.market.symbol===position.symbol&&heldQuote.market.providerTimestamp!==null
    &&heldQuote.market.providerTimestamp>=Date.parse(position.opened_at)?heldQuote:null;
  const equityEvaluatedAt=equityQuote?serverAnchoredSnapshotNow(equityQuote.receivedAt,equityQuote.requestStartedAt,clockNow,equityQuote.processingMs):null;
  const savedPaperCash = signedIn ? cash : null;
  const {reservedMargin,subtotal,unrealized,equity}=summarizePaperEquity(savedPaperCash,position,equityQuote?.market??null,equityEvaluatedAt);
  const equityToShow = equity ?? subtotal;
  const paperBalanceNotice = signedIn
    ? <p className="station-account-foot" role="status">{chinese ? "暂未加载到已保存的模拟账户余额。" : "The saved paper balance couldn’t be loaded."}</p>
    : <a className="station-signin" href="/login">{chinese ? "登录后查看模拟账户余额" : "Sign in to view your paper balance"}</a>;
  const equityLabel=equity===null?(chinese?"现金与保证金小计":"Cash + reserved margin"):(chinese?"账户权益":"Account equity");
  const unavailablePnl=chinese?"暂不可用":"Unavailable";
  const heldTimestamp=equityQuote?.market.providerTimestamp;
  const heldAge=heldTimestamp!=null&&equityEvaluatedAt!==null&&equity!==null
    ? Math.max(0,Math.floor((equityEvaluatedAt-heldTimestamp)/1000)):null;
  const heldStatus=heldAge!==null
    ? (chinese?`最新成交价 · ${heldAge} 秒前`:`Last price · ${heldAge}s ago`)
    : equityEvaluatedAt!==null&&describeMarketQuoteFreshness(heldTimestamp,equityEvaluatedAt,FUTURES_PAPER_QUOTE_MAX_AGE_MS).status==="stale"
      ? (chinese?"报价已过期":"Stale quote")
      : (chinese?"暂无有效报价":"Quote unavailable");
  const pnlClass=!position||unrealized===null?undefined:unrealized>=0?"positive":"negative";
  const pnlValue=unrealized===null?unavailablePnl:usdt(unrealized);
  const fillsOnChart=useMemo(()=>fills.filter(fill=>fill.symbol===symbol).map(fill=>({side:tradeSide(fill),timestamp:new Date(fill.created_at).getTime(),price:fill.fill_price})),[fills,symbol]);
  useEffect(()=>{
    let active=true,issued=0,applied=0;
    const controller=new AbortController();
    const refresh=async()=>{
      const sequence=++issued;
      try{
        const requestStartedAt=Date.now();
        const response=await fetch("/api/futures/candles?symbol="+encodeURIComponent(symbol)+"&interval="+encodeURIComponent(interval),{cache:"no-store",signal:controller.signal});
        const next=await response.json() as MarketPayload&{error?:string};
        if(!response.ok)throw new Error(next.error??"Bitget market data is unavailable.");
        if(next?.market?.symbol!==symbol||next.interval!==interval)throw new Error("Waiting for matching Bitget market data.");
        if(active&&sequence>applied){
          applied=sequence;
          setMarketResult({view:marketView,payload:next,requestStartedAt});
          setMarketFailure(null);
          if(next.market.symbol===heldSymbol){
            const {symbol:quoteSymbol,lastPrice,providerTimestamp}=next.market;
            const {receivedAt,processingMs}=next.orderbook;
            setHeldQuote(current=>current?.market.symbol===quoteSymbol&&current.requestStartedAt>requestStartedAt
              ?current:{market:{symbol:quoteSymbol,lastPrice,providerTimestamp},receivedAt,processingMs,requestStartedAt});
          }
        }
      }catch(cause){
        if(active&&sequence>applied&&!(cause instanceof DOMException&&cause.name==="AbortError")){
          applied=sequence;
          setMarketFailure({view:marketView,message:cause instanceof Error?cause.message:"Bitget market data is unavailable."});
        }
      }
    };
    void refresh();const timer=window.setInterval(()=>void refresh(),8000);
    return()=>{active=false;controller.abort();window.clearInterval(timer);};
  },[marketView,symbol,interval,heldSymbol]);
  useEffect(()=>{
    if(!signedIn||liveMode)return;
    let active=true;const controller=new AbortController();
    const refreshOrders=async()=>{try{const response=await fetch("/api/futures/orders?symbol="+encodeURIComponent(symbol)+"&evaluate=1",{cache:"no-store",signal:controller.signal});if(!response.ok)return;const data=await response.json() as {orders?:PaperOrder[]};if(active)setPaperOrders(data.orders??[]);}catch(cause){if(!(cause instanceof DOMException&&cause.name==="AbortError"))console.warn("Paper order refresh unavailable.");}};
    void refreshOrders();const timer=window.setInterval(()=>void refreshOrders(),10000);
    return()=>{active=false;controller.abort();window.clearInterval(timer);};
  },[signedIn,liveMode,symbol]);
  function switchToLive(){
    if(!liveOrdersEnabled){setNotice("Live exchange execution is disabled on this deployment. Paper futures remain available.");return;}
    if(!signedIn){router.push("/login");return;}
    if(liveStatus==="approved"&&liveKeyConfigured){setLiveMode(true);return;}
    if(!liveKeyConfigured){router.push("/settings?setup=futures-live");return;}
    setAccessError("");setTermsOpen(true);
  }
  async function requestLiveAccess(){
    if(!liveOrdersEnabled){setAccessError("Live exchange execution is disabled on this deployment.");return;}
    if(!allTermsAccepted)return;
    setAccessBusy(true);setAccessError("");
    try{
      const accepted=Object.fromEntries(LIVE_TERMS.map(item=>[item.key,true]));
      const response=await fetch("/api/futures/live-access",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({termsVersion:"2026-10-13",accepted})});
      const result=await response.json() as {status?:AccessStatus;error?:string};
      if(!response.ok)throw new Error(result.error??"Could not submit live access request.");
      setTermsOpen(false);setNotice("LIVE ACCESS REQUEST · SUBMITTED FOR REVIEW");router.refresh();
    }catch(cause){setAccessError(cause instanceof Error?cause.message:"Could not submit live access request.");}
    finally{setAccessBusy(false);}
  }
  async function place(action:"open_long"|"open_short"|"close"){
    if(!signedIn){router.push("/login");return;}
    if(!currentPayload?.market.lastPrice){setError("Wait for a verified Bitget quote for the selected contract before placing a paper order.");return;}
    if(action!=="close"&&(!Number.isFinite(Number(size))||Number(size)<10||Number(size)>250)){setError("Enter a paper margin between $10 and $250 USDT.");return;}
    if(action!=="close"&&!['Market','Limit','Conditional'].includes(orderType)){setError(`${orderType} is available as an execution guide. Tidelight does not run that live or paper execution algorithm.`);return;}
    if(action!=="close"&&orderType==="Limit"&&(!Number.isFinite(Number(limitPrice||price))||Number(limitPrice||price)<=0)){setError("Enter a valid limit price.");return;}
    if(action!=="close"&&orderType==="Conditional"&&(!Number.isFinite(Number(triggerPrice||price))||Number(triggerPrice||price)<=0)){setError("Enter a valid trigger price.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      if(action!=="close"&&orderType!=="Market"){
        const response=await fetch("/api/futures/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,action,orderType:orderType.toLowerCase(),margin:Number(size),leverage,limitPrice:Number(limitPrice||price),triggerPrice:Number(triggerPrice||price),postOnly,referencePrice:price,priceProtection:tradePreferences.priceProtection})});
        const result=await response.json() as {order?:PaperOrder;error?:string};
        if(!response.ok||!result.order)throw new Error(result.error??"Paper order was not accepted.");
        setPaperOrders(items=>[result.order!,...items.filter(item=>item.id!==result.order!.id)]);
        setNotice(orderType.toUpperCase()+" · "+result.order.status.toUpperCase()+" · "+(result.order.reason??"Order saved to your paper ledger."));
        router.refresh();return;
      }
      const response=await fetch("/api/futures/manual",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,action,margin:action==="close"?0:Number(size),leverage,referencePrice:price,priceProtection:tradePreferences.priceProtection})});
      const result=await response.json() as {result?:{action:string;outcome:string;reason:string;fillPrice:number;quantity:number};error?:string};
      if(!response.ok||!result.result)throw new Error(result.error??"Order was not accepted.");
      setNotice(result.result.action.replaceAll("_"," ").toUpperCase()+" · "+result.result.outcome.toUpperCase()+" · "+result.result.reason);
      router.refresh();
    }catch(cause){setError(cause instanceof Error?cause.message:"Paper order failed.");}
    finally{setBusy(false);}
  }
  function requestPaperAction(action:"open_long"|"open_short"|"close"){
    if(action!=="close"&&!['Market','Limit','Conditional'].includes(orderType)){setError(`${orderType} is available as an execution guide. Tidelight does not run that live or paper execution algorithm.`);return;}
    const projectedNotional=action==="close"?0:Number(size)*leverage;
    if(tradePreferences.confirm||(tradePreferences.largeOrderAlert&&projectedNotional>=5000)){setPaperConfirmation(action);setConfirmationChecked(false);return;}
    void place(action);
  }
  async function cancelPaperOrder(id:string){
    setBusy(true);setError("");
    try{const response=await fetch("/api/futures/orders?id="+encodeURIComponent(id),{method:"DELETE"});const result=await response.json() as {error?:string};if(!response.ok)throw new Error(result.error??"Order could not be canceled.");setPaperOrders(items=>items.map(item=>item.id===id?{...item,status:"canceled",reason:"Canceled by you."}:item));}
    catch(cause){setError(cause instanceof Error?cause.message:"Order could not be canceled.");}
    finally{setBusy(false);}
  }
  async function runAgent(){
    if(!signedIn){router.push("/login");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/futures/paper",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol,mode:"check",playbookKey:playbook,researchRunId})});
      const result=await response.json() as {result?:{action?:string;outcome:string;reason:string};error?:string};
      if(!response.ok||!result.result)throw new Error(result.error??"Agent check could not finish.");
      setNotice("ALPHA CHECK · "+(result.result.action??"hold").replaceAll("_"," ").toUpperCase()+" · "+result.result.reason);router.refresh();
    }catch(cause){setError(cause instanceof Error?cause.message:"Alpha Factory check unavailable.");}
    finally{setBusy(false);}
  }
  async function setAccountPause(){
    if(!signedIn){router.push("/login");return;}setBusy(true);setError("");
    try{const response=await fetch("/api/futures/paper",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({paused:!isPaused})});const result=await response.json() as {error?:string};if(!response.ok)throw new Error(result.error??"Paper control unavailable.");setPaused(!isPaused);router.refresh();}
    catch(cause){setError(cause instanceof Error?cause.message:"Paper control unavailable.");}
    finally{setBusy(false);}
  }
  const {bestAsk,bestBid}=bestExecutableBookPrices(currentPayload?.orderbook.asks??[],currentPayload?.orderbook.bids??[]);
  const spread=bestAsk&&bestBid?((bestAsk-bestBid)/((bestAsk+bestBid)/2))*10000:null;
  const quoteTimestamp=currentPayload?.market.providerTimestamp??null;
  const quoteEvaluatedAt=currentPayload&&marketRequestStartedAt!==null?serverAnchoredSnapshotNow(currentPayload.orderbook.receivedAt,marketRequestStartedAt,clockNow,currentPayload.orderbook.processingMs):null;
  const quoteFreshness=quoteEvaluatedAt===null?null:describeMarketQuoteFreshness(quoteTimestamp,quoteEvaluatedAt,liveMode?FUTURES_LIVE_QUOTE_MAX_AGE_MS:FUTURES_PAPER_QUOTE_MAX_AGE_MS);
  const freshnessStatus=quoteFreshness?.status??null;
  const freshness=quoteFreshness&&quoteFreshness.status!=="unverified"&&quoteFreshness.providerTimestampMs!==null?Math.max(0,Math.floor((quoteFreshness.evaluatedAtMs-quoteFreshness.providerTimestampMs)/1000)):null;
  const freshnessAgeLabel=freshness===null?null:freshness<60?freshness+"s":Math.floor(freshness/60)+"m";
  const freshnessLabel=freshness===null?(quoteTimestamp===null||freshnessStatus===null?(chinese?"等待 Bitget 数据":"Waiting for Bitget"):chinese?"报价时间戳未验证":"Quote timestamp unverified"):freshnessStatus==="stale"?(chinese?"报价已过 "+freshnessAgeLabel+" · 已过期":"Quote is "+freshnessAgeLabel+" old · stale"):freshness<60?(chinese?"Bitget 报价 · "+freshness+" 秒前":"Bitget quote · "+freshness+"s ago"):(chinese?"报价已过 "+Math.floor(freshness/60)+" 分钟":"Quote is "+Math.floor(freshness/60)+"m old");
  const portfolioAttribution=signedIn&&!liveMode&&position?buildPaperPortfolioAttribution({position,fills:portfolioOpeningFill?[portfolioOpeningFill,...fills]:fills,decisions,quote:currentPayload?{symbol:currentPayload.market.symbol,lastPrice:currentPayload.market.lastPrice,providerTimestamp:currentPayload.market.providerTimestamp}:null,evaluatedAt:quoteEvaluatedAt}):null;
  const paperReviewQuantity=paperConfirmation==="close"?(activePosition?.quantity??0):(price&&Number(size)>0?Number(size)*leverage/price:0);
  return <div className="content-wrap inner-page futures-station" {...localizeAfterHydration}>
    <header className="station-heading"><div><span className="station-eyebrow">TIDELIGHT · {chinese?"BITGET 美股永续合约":"BITGET USDT FUTURES"}</span><h1>{chinese?<>美股 <span>永续交易台</span></>:<>Stocks <span>perpetual desk</span></>}</h1><p>{chinese?"Bitget 实时行情和 10,000 USDT 模拟账户。":"Bitget’s live market data and a funded $10,000 paper account."}{liveOrdersEnabled?(chinese?" 实盘权限需经过审批。":" Live access follows a separate approval flow."):(chinese?" 实盘订单已在此部署全局关闭。":" Live exchange orders are disabled across this deployment.")}</p></div><div className="station-mode"><i/>{liveMode?"LIVE ACCESS APPROVED":"PAPER ACCOUNT"}<span>{liveMode?"LIVE MODE":"SIMULATED EXECUTION"}</span><div className="station-mode-switch" role="group" aria-label="Execution mode"><button type="button" aria-pressed={!liveMode} onClick={()=>setLiveMode(false)}>{chinese?"模拟":"Paper"}</button><button type="button" aria-pressed={liveMode} onClick={switchToLive} disabled={!liveOrdersEnabled} title={!liveOrdersEnabled?"Live exchange execution is disabled":"Request or open approved live access"}>{chinese?"实盘":"Live"}</button></div></div></header>
    {!liveOrdersEnabled?<section className="station-live-status disabled"><b>Live exchange execution is disabled</b><span>Live access requests and real Bitget orders are blocked server-side. Paper futures continue to work normally.</span></section>:null}
    {liveOrdersEnabled&&liveStatus==="pending"?<section className="station-live-status pending"><b>Live access review in progress</b><span>Your request is securely queued for review. Reviews typically take minutes to a few hours. You can continue using paper mode while we review it.</span>{liveRequestedAt?<time>{time(liveRequestedAt)}</time>:null}</section>:null}
    {liveStatus==="rejected"?<section className="station-live-status rejected"><b>Live access needs attention</b><span>Review the operator note below, update your Bitget connection if requested, then submit a new request.</span>{liveReviewNote?<small>{liveReviewNote}</small>:null}</section>:null}
    {liveMode?<section className="station-live-status approved"><b>Live trading access approved</b><span>Live orders affect your Bitget account. Review the contract, quantity and estimated margin before each submission.</span><button type="button" onClick={()=>router.push("/settings")}>Connection settings ↗</button></section>:null}
    {termsOpen?<div className="station-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setTermsOpen(false);}}><section ref={liveTermsDialogRef} tabIndex={-1} className="station-terms-modal" role="dialog" aria-modal="true" aria-labelledby="live-terms-title"><button ref={liveTermsCloseRef} className="station-modal-close" type="button" aria-label="Close live access terms" onClick={()=>setTermsOpen(false)}>×</button><span className="station-eyebrow">TIDELIGHT · LIVE ACCESS REVIEW</span><h2 id="live-terms-title">Before you enable live futures</h2><p className="station-terms-intro">Read and acknowledge each item. This requests access; it does not immediately place an order. Your Bitget futures permissions are checked before the request enters review.</p><div className="station-terms-list">{LIVE_TERMS.map(item=><label key={item.key}><input type="checkbox" checked={!!terms[item.key]} onChange={event=>setTerms(value=>({...value,[item.key]:event.target.checked}))}/><span><b>{item.title}</b><small>{item.body}</small></span></label>)}</div><p className="station-terms-note">Live access requires a verified Bitget live connection and operator approval. Approval can take minutes to hours. Your paper account remains available during review.</p>{accessError?<p className="station-error" role="alert">{accessError}</p>:null}<div className="station-terms-actions"><button type="button" className="station-cancel" onClick={()=>setTermsOpen(false)}>Cancel</button><button type="button" className="station-accept" disabled={!allTermsAccepted||accessBusy||liveStatus==="pending"} onClick={()=>void requestLiveAccess()}>{accessBusy?"Checking connection…":"Accept terms & request access"}</button></div></section></div>:null}
    {paperConfirmation?<div className="station-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)closePaperConfirmation()}}><section ref={paperConfirmationDialogRef} tabIndex={-1} className="station-terms-modal workshop-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="paper-confirm-title"><button ref={paperConfirmationCloseRef} className="station-modal-close" type="button" aria-label="Cancel paper order" onClick={closePaperConfirmation}>×</button><span className="station-eyebrow">TIDELIGHT · SIMULATED EXECUTION</span><h2 id="paper-confirm-title">Review {paperConfirmation==="close"?"position close":paperConfirmation==="open_long"?"long order":"short order"}</h2><div className="workshop-confirm-grid"><div><span>Contract</span><b>{symbol}</b></div><div><span>Order type</span><b>{paperConfirmation==="close"?"Market close":orderType}</b></div><div><span>Reference quote</span><b>{price?usd(price,4)+" USDT":"Waiting"}</b></div><div><span>Margin · leverage</span><b>{paperConfirmation==="close"?"Open position":usd(Number(size))+" · "+leverage+"×"}</b></div><div><span>Estimated notional</span><b>{paperConfirmation==="close"?"Open position":usd(Number(size)*leverage)}</b></div><div><span>Estimated paper fee</span><b>{paperConfirmation==="close"?"Calculated at close":usd(Number(size)*leverage*.001)}</b></div>{orderType==="Limit"&&paperConfirmation!=="close"?<div><span>Limit price</span><b>{usd(Number(limitPrice||price),4)} USDT</b></div>:null}{orderType==="Conditional"&&paperConfirmation!=="close"?<div><span>Trigger price</span><b>{usd(Number(triggerPrice||price),4)} USDT</b></div>:null}</div><PaperExecutionEstimate action={paperConfirmation} quantity={paperReviewQuantity} direction={activePosition?.direction??null} symbol={symbol} market={currentPayload} clientRequestStartedAt={marketRequestStartedAt} now={clockNow} chinese={chinese} pendingOrder={paperConfirmation!=="close"&&orderType!=="Market"}/>{tradePreferences.largeOrderAlert&&Number(size)*leverage>=5000&&paperConfirmation!=="close"?<p className="workshop-large-alert">Large order review · estimated exposure is at least $5,000 USDT.</p>:null}<p className="station-terms-note">This action updates your Tidelight paper account. It does not place an order with Bitget. Paper fees and slippage are estimates; simulated execution cannot reproduce exchange liquidity or liquidation.</p><label className="station-live-check"><input type="checkbox" checked={confirmationChecked} onChange={event=>setConfirmationChecked(event.target.checked)}/><span>I reviewed the direction, contract, size and simulated execution assumptions.</span></label><div className="station-terms-actions"><button type="button" className="station-cancel" onClick={closePaperConfirmation}>Back</button><button type="button" className="station-accept" disabled={!confirmationChecked||busy} onClick={()=>{const currentAction=paperConfirmation;closePaperConfirmation();if(currentAction)void place(currentAction);}}>{busy?"Submitting…":"Confirm paper order"}</button></div></section></div>:null}
    <section className="station-market-strip">
      <label className="station-symbol"><span>{chinese?"选择合约":"Choose contract"}</span><select value={symbol} onChange={event=>chooseContract(event.target.value)}>{STOCK_PERP_UNIVERSE.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
      <div className="station-last"><span>{chinese?"最新成交价":"Last price"} · USDT</span><b>{price?usd(price,4):"—"}</b><small className={currentPayload?.market.change24h==null?undefined:currentPayload.market.change24h>=0?"positive":"negative"}>{currentPayload?.market.change24h===null||currentPayload?.market.change24h===undefined?"24h change —":(currentPayload.market.change24h>=0?"+":"")+(currentPayload.market.change24h*100).toFixed(2)+"% · 24h"}</small>
        <div className="station-feed" data-state={freshnessStatus??"waiting"}><i/>{freshnessLabel}</div>
      </div>
      <div className="station-stat"><span>24H HIGH</span><b>{currentPayload?.market.high24h?usd(currentPayload.market.high24h,4):"—"}</b></div><div className="station-stat"><span>24H LOW</span><b>{currentPayload?.market.low24h?usd(currentPayload.market.low24h,4):"—"}</b></div><div className="station-stat"><span>TURNOVER</span><b>{currentPayload?.market.turnover24h?compact(currentPayload.market.turnover24h)+" USDT":"—"}</b></div>
      <FundingStat funding={currentPayload?.funding ?? null} now={quoteEvaluatedAt} chinese={chinese}/>
    </section>
    <DiscoveredPerpetualContext key={symbol} symbol={symbol} />
    <BitgetDividendAdjustmentCard symbol={symbol} />
    <Link className="station-corporate-action-link" href="/markets/corporate-actions">{chinese?"查看公司行动及核实结果":"See corporate actions and what’s verified"} <span aria-hidden="true">↗</span></Link>
    <section className="station-dyor-glass" aria-label={chinese?"交易前独立研究提示":"Do your own research reminder"}>
      <span className="station-dyor-orbit" aria-hidden="true"><i/><i/><b>DYOR</b></span>
      <div className="station-dyor-copy">
        <span className="station-dyor-eyebrow">{chinese?"TIDELIGHT · 研究标准":"TIDELIGHT · RESEARCH STANDARD"}</span>
        <h2>{chinese?"先看证据，再做交易。":"DYOR. Trade with context."}</h2>
        <p>{chinese?"行情只是一个信号。下单前，请核实标的、流动性、交易时段和仓位风险。":"A quote is one input. Before placing an order, check the underlying asset, liquidity, market session and position risk."}</p>
      </div>
      <span className="station-dyor-foot">{chinese?"研究 · 风险 · 决策":"RESEARCH · RISK · DECISION"}</span>
    </section>
    <div className="station-workshop-toolbar"><div><span className="station-eyebrow">WORKSTATION CONTROLS</span><b>Build the order with context.</b></div><div className="station-workshop-actions"><button type="button" className="workshop-guide-button" onClick={()=>setGuideOpen(true)}>Trading guide <span>↗</span></button><TradingToolsButton symbol={symbol} price={price} spreadBps={spread} freshnessSeconds={freshness} freshnessStatus={freshnessStatus} freshnessTimestampAvailable={quoteTimestamp!==null} leverage={leverage} size={Number(size)||0} paused={isPaused} preferences={tradePreferences} onPreferencesChange={setTradePreferences} onPause={()=>void setAccountPause()} onGuide={()=>setGuideOpen(true)} onDemo={()=>setLiveMode(false)}/></div></div>
    {guideOpen?<OrderGuideSheet value={orderType} onChange={setOrderType} onClose={()=>setGuideOpen(false)}/>:null}
    <div className="station-workspace">
      <main className="station-main">
        <section className="station-panel station-chart-panel">
          <div className="station-chart-head"><div><span className="station-eyebrow">{chinese?"BITGET · K线":"BITGET · OHLCV"}</span><h2>{symbol}<small>{chinese?" / USDT 永续合约":" / USDT PERPETUAL"}</small></h2></div><div className="station-chart-tools"><div className="station-intervals" role="group" aria-label="Chart interval">{intervals.map(item=><button type="button" key={item} aria-pressed={interval===item} onClick={()=>{if(item!==interval)setMarketView({symbol,interval:item});}}>{item}</button>)}</div><ChartShareButton key={symbol+":"+interval} symbol={symbol} interval={interval} candles={visiblePayload?.candles??[]} markers={fillsOnChart} market="BITGET USDT FUTURES"/></div></div>
          <div className="station-ohlc"><span>O <b>{visiblePayload?.candles.at(-1)?.open.toLocaleString(undefined,{maximumFractionDigits:4})??"—"}</b></span><span>H <b>{visiblePayload?.candles.at(-1)?.high.toLocaleString(undefined,{maximumFractionDigits:4})??"—"}</b></span><span>L <b>{visiblePayload?.candles.at(-1)?.low.toLocaleString(undefined,{maximumFractionDigits:4})??"—"}</b></span><span>C <b>{visiblePayload?.candles.at(-1)?.close.toLocaleString(undefined,{maximumFractionDigits:4})??"—"}</b></span><span className="station-volume-read">VOL <b>{visiblePayload?.candles.at(-1)?.volume?compact(visiblePayload.candles.at(-1)!.volume!):"—"}</b></span></div>
          {visiblePayload?.candles.length?<CandlestickChart candles={visiblePayload.candles} symbol={symbol} lastPrice={price} interval={interval} fills={fills} position={position}/>:<div className="station-chart-empty" role="status">{dataError||(chinese?"正在载入 Bitget K 线…":"Loading Bitget candlesticks…")}</div>}
          <div className="station-chart-foot"><span>{visiblePayload?.candles.length??0} candles · {interval} · Bitget USDT-FUTURES</span><span>Prices in USDT · completed and current market bars</span></div>
        </section>
        <OrderBook payload={visiblePayload} tab={depthTab} setTab={setDepthTab} chinese={chinese} onPrice={value=>{setOrderType("Limit");setLimitPrice(String(value));}}/>
        <section ref={ledgerRef} className="station-panel station-account-ledger" aria-label="Account activity">
          <div className="station-panel-head"><div><span className="station-eyebrow">TIDELIGHT · ACCOUNT WORKSPACE</span><h2>Orders, positions & assets</h2></div><span className="station-subtle">{liveMode?"Live account":"Private paper ledger"}</span></div>
          <div className="station-ledger-tabs" role="tablist" aria-label="Account workspace">
            {([ ["positions","Positions"],["orders","Orders"],["assets","Assets"] ] as const).map(([key,label])=><button key={key} type="button" role="tab" aria-selected={accountTab===key} onClick={()=>setAccountTab(key)}>{label}<span>{key==="positions"?(position?1:0):key==="orders"?paperOrders.length+fills.length:savedPaperCash===null?null:2}</span></button>)}
          </div>
          {liveMode?<div className="station-live-ledger-note"><b>Live activity stays with Bitget.</b><span>Use the live ticket above for the current position snapshot. Verify completed orders, fills and balances in your Bitget account.</span><a href="https://www.bitget.com/" target="_blank" rel="noreferrer">Open Bitget ↗</a></div>:<>
            {accountTab==="positions"?<div className="station-ledger-summary"><div><span>{chinese?"未平仓模拟持仓":"Open paper position"}</span><b>{position?.symbol===symbol?`${position.direction.toUpperCase()} · ${Number(position.quantity).toFixed(6)} ${symbol.replace("USDT","")}`:(chinese?"没有此合约的未平仓持仓":"No open position for this contract")}</b></div><div><span>{chinese?"最新成交价":"Last traded price"}</span><b>{price?usd(price,4)+" USDT":(chinese?"等待已验证报价":"Waiting for verified quote")}</b></div><div><span>{chinese?"未实现盈亏":"Unrealized P&L"}</span><b className={activePosition?pnlClass:undefined}>{activePosition?pnlValue:"—"}</b></div></div>:null}
            {accountTab==="positions"&&activePosition?<PaperPositionStress direction={activePosition.direction} quantity={activePosition.quantity} margin={activePosition.margin} mark={price} markAsOf={currentPayload?.market.providerTimestamp??null} now={marketRequestStartedAt===null?NaN:serverAnchoredSnapshotNow(currentPayload?.orderbook.receivedAt,marketRequestStartedAt,clockNow,currentPayload?.orderbook.processingMs)}/>:null}
            {accountTab==="positions"&&position&&portfolioAttribution?<PaperPortfolioIntelligence position={position} review={portfolioAttribution} quoteSymbol={currentPayload?.market.symbol??null} chinese={chinese}/>:null}
            {signedIn && !liveMode && ((accountTab === "positions" && !position) || (accountTab === "assets" && position))
              ? <PaperFillReview fills={fills} chinese={chinese}/> : null}
            {accountTab==="orders"?<><p className="workshop-paper-order-watch">Pending paper orders are checked against fresh public marks every 10 seconds while this desk is open. No background executor or Bitget order is running.</p>{paperOrders.length||fills.length?<div className="station-orders-list">{paperOrders.slice(0,12).map(order=><article key={order.id} className={`station-paper-order ${order.status}`}><div><b>{order.action==="open_long"?"BUY / LONG":"SELL / SHORT"} · {order.symbol}</b><span>{order.order_type.toUpperCase()} · {order.order_type==="limit"?usd(Number(order.limit_price),4):"Trigger "+usd(Number(order.trigger_price),4)} · {order.leverage}×</span>{order.reason?<small>{order.reason}</small>:null}</div><div><strong>{order.status.toUpperCase()}</strong>{order.status==="pending"?<button type="button" disabled={busy} onClick={()=>void cancelPaperOrder(order.id)}>Cancel</button>:order.fill_price?<small>Fill {usd(Number(order.fill_price),4)}</small>:null}</div></article>)}{fills.slice(0,4).map(fill=><div className="station-fill-row" key={fill.id}><b className={tradeSide(fill)==="B"?"buy":"sell"}>{tradeSide(fill)} · {fill.action.replaceAll("_"," ")}</b><span data-label="Contract">{fill.symbol}</span><span data-label="Fill price">{usd(fill.fill_price,4)}</span><span data-label="Quantity">{Number(fill.quantity).toFixed(5)}</span><small data-label="Time">{Number.isFinite(Date.parse(fill.created_at)) ? time(fill.created_at) : "—"}</small></div>)}</div>:<p className="station-empty">No open or completed paper orders yet.</p>}</>:null}
            {accountTab==="assets"&&(savedPaperCash===null||equityToShow===null?paperBalanceNotice:
              <div className="station-ledger-summary">
                <div><span>{equityLabel}</span><b>{usdt(equityToShow)}</b>{heldSymbol?<small>{heldSymbol} · {heldStatus}</small>:null}</div>
                <div><span>{chinese?"可用现金":"Available cash"}</span><b>{usdt(savedPaperCash)}</b></div>
                <div><span>{chinese?"预留保证金":"Reserved margin"}</span><b>{usdt(reservedMargin)}</b></div>
              </div>)}
            <p className="station-data-note">Paper ledger entries are simulated and never sent to an exchange.</p>
          </>}
        </section>
        {!liveMode?        <section className="station-panel station-history"><div className="station-panel-head"><div><span className="station-eyebrow">{chinese?"私人模拟执行":"PRIVATE SIMULATED EXECUTION"}</span><h2>Recent fills</h2></div><span className="station-subtle">{fills.length} recorded</span></div>{fills.length?<div className="station-fill-table"><div className="station-table-labels"><span>Side</span><span>Contract</span><span>Fill price</span><span>Quantity</span><span>Time</span></div>{fills.slice(0,8).map(fill=><div className="station-fill-row" key={fill.id}><b className={tradeSide(fill)==="B"?"buy":"sell"}>{tradeSide(fill)} · {fill.action.replaceAll("_"," ")}</b><span data-label="Contract">{fill.symbol}</span><span data-label="Fill price">{usd(fill.fill_price,4)}</span><span data-label="Quantity">{Number(fill.quantity).toFixed(5)}</span><small data-label="Time">{Number.isFinite(Date.parse(fill.created_at)) ? time(fill.created_at) : "—"}</small></div>)}</div>:<p className="station-empty">Your paper fills appear here after an order is submitted.</p>}</section>:null}
      </main>
      <aside className="station-aside">
        {!liveMode?<section className="station-panel station-ticket">
          <div className="station-panel-head"><div><span className="station-eyebrow">{chinese?"下单 · 模拟执行":"ORDER ENTRY · PAPER EXECUTION"}</span><h2>Trade {symbol}</h2></div><span className="station-leverage">ISOLATED · {leverage}×</span></div>
          <OrderTypeControl value={orderType} onChange={setOrderType}/>
          {orderType==="Limit"?<label className="station-size-field workshop-price-field"><span>Limit price <small>USDT</small></span><span className="station-size-input"><input type="number" min="0" step="any" value={limitPrice} onChange={event=>setLimitPrice(event.target.value)} placeholder={price?price.toFixed(4):"Waiting for quote"}/><button type="button" disabled={!bestBid} onClick={()=>setLimitPrice(String(bestBid??""))}>BID</button><button type="button" disabled={!bestAsk} onClick={()=>setLimitPrice(String(bestAsk??""))}>ASK</button></span></label>:null}
          {orderType==="Conditional"?<label className="station-size-field workshop-price-field"><span>Trigger price <small>USDT · market after trigger</small></span><span className="station-size-input"><input type="number" min="0" step="any" value={triggerPrice} onChange={event=>setTriggerPrice(event.target.value)} placeholder={price?price.toFixed(4):"Waiting for quote"}/><button type="button" onClick={()=>setTriggerPrice(String(price??""))} disabled={!price}>MARK</button></span></label>:null}
          {!['Market','Limit','Conditional'].includes(orderType)?<p className="workshop-unsupported-note">{orderType} is explained in the trading guide. Tidelight does not yet operate a paper or live execution manager for this algorithm, so order entry is disabled.</p>:null}
          <div className="station-ticket-switch"><button type="button" className="buy" disabled={!!position||busy||isPaused||!signedIn||!['Market','Limit','Conditional'].includes(orderType)} onClick={()=>requestPaperAction("open_long")}>Buy / Long</button><button type="button" className="sell" disabled={!!position||busy||isPaused||!signedIn||!['Market','Limit','Conditional'].includes(orderType)} onClick={()=>requestPaperAction("open_short")}>Sell / Short</button></div>
          <LeverageControl value={leverage} margin={Number(size)} onChange={updateLeverage} disabled={!!position}/>
          <label className="station-size-field"><span>Margin size <small>USDT</small></span><span className="station-size-input"><input type="number" min="10" max="250" step="1" value={size} onChange={event=>setSize(event.target.value)} disabled={!!position}/><button type="button" onClick={()=>setSize("250")} disabled={!!position}>MAX</button></span></label>
          <div className="station-size-rail" aria-hidden="true"><i style={{width:Math.max(0,Math.min(100,(Number(size)||0)/250*100))+"%"}}/></div><label className="workshop-allocation"><span>SIZE ALLOCATION <b>{Math.round(Math.max(0,Math.min(100,(Number(size)||0)/250*100)))}%</b></span><input type="range" min="0" max="4" step="1" value={[10,25,50,100,250].reduce((best,value,index)=>Math.abs(value-(Number(size)||0))<Math.abs([10,25,50,100,250][best]-(Number(size)||0))?index:best,0)} onChange={event=>setSize(String([10,25,50,100,250][Number(event.target.value)]))} disabled={!!position} aria-label="Paper margin allocation"/><span><i>10</i><i>25</i><i>50</i><i>100</i><i>250 USDT</i></span></label>
          <div className="workshop-value-box"><div><span>Value</span><b>{quantity?usd(quantity*(price??0),2):"—"} USDT</b></div><div><span>Cost · initial margin</span><b>{Number(size)>=10?usd(Number(size)):"—"} USDT</b></div><div><span>Est. liquidation <small>simplified</small></span><b>{price&&leverage>1?usd(price*(1-1/leverage),4):"Not estimated"}</b></div></div>
          <div className="workshop-order-flags"><label><input type="checkbox" checked={postOnly} disabled={orderType!=="Limit"} onChange={event=>setPostOnly(event.target.checked)}/><span>Post-only <small>{orderType!=="Limit"?"Limit only":"Maker intent"}</small></span></label><label><input type="checkbox" disabled aria-label="Reduce-only is not available for entry orders"/><span>Reduce-only <small>Use close position for reductions</small></span></label><label className="workshop-tif"><span>Time in force</span><select value={timeInForce} onChange={event=>setTimeInForce(event.target.value)}><option>GTC</option><option disabled>IOC · venue only</option><option disabled>FOK · venue only</option></select></label></div>
          <dl className="station-order-estimates"><div><dt>Order type</dt><dd>{orderType}</dd></div><div><dt>Est. quantity</dt><dd>{quantity?quantity.toFixed(6)+" "+symbol.replace("USDT",""):"—"}</dd></div><div><dt>Fee estimate · paper 0.10%</dt><dd>{Number(size)>=10?usd(Number(size)*leverage*.001):"—"}</dd></div><div><dt>Best bid / ask</dt><dd>{bestBid&&bestAsk?bestBid.toFixed(4)+" / "+bestAsk.toFixed(4):"—"}</dd></div><div><dt>Spread</dt><dd>{spread===null?"—":spread.toFixed(2)+" bps"}</dd></div></dl>
          <p className="station-risk-note">{chinese?`模拟成交参考 Bitget 最新公开价格，预计不利滑点为 0.05%，手续费为 0.10%。初始保证金上限为 250 USDT，当前杠杆 ${leverage}×。`:`Paper fills use Bitget's latest public mark with 0.05% estimated adverse slippage and a 0.10% fee. Maximum initial margin is $250 at ${leverage}×. Liquidation is an estimate for planning; the paper account does not model real liquidation.`}</p>
          {!signedIn?<a className="station-signin" href="/login">Sign in to place paper orders</a>:isPaused?<button className="station-submit-muted" disabled>Entries paused · resume below</button>:null}
          {position&&position.symbol===symbol?<div className="station-open-position"><div><span>OPEN {position.direction.toUpperCase()}</span><b>{Number(position.quantity).toFixed(6)} {symbol.replace("USDT","")}</b></div><div><small>Entry {usd(Number(position.entry_fill),4)}</small><small>{chinese?"未实现盈亏":"Unrealized"} {pnlValue}</small></div><button type="button" className="station-close-button" disabled={busy} onClick={()=>requestPaperAction("close")}>{busy?"Closing…":"Close position at market"}</button></div>:position?<p className="station-risk-note">You have an open {position.symbol} position. Close it before opening another contract.</p>:null}
          {error?<p className="station-error" role="alert">{error}</p>:null}{notice?<p className="station-notice" role="status">{notice}</p>:null}
        </section> : <LiveTradePanel symbol={symbol} price={price} leverage={leverage} setLeverage={updateLeverage}/> }
        {!liveMode?<section className="station-panel station-account">
          <div className="station-panel-head"><div><span className="station-eyebrow">{chinese?"模拟账户":"PAPER ACCOUNT"}</span><h2>{chinese?"风险与抵押品":"Risk & collateral"}</h2></div><button type="button" className="station-pause" onClick={()=>void setAccountPause()} disabled={busy||!signedIn}>{isPaused?"Resume entries":"Pause entries"}</button></div>
          {savedPaperCash===null||equityToShow===null?paperBalanceNotice:<>
            <div className="station-held-quote">
              {heldSymbol ? <>
                <span>{chinese?"持仓合约":"Held contract"} <strong>{heldSymbol}</strong></span>
                <span data-available={equity!==null}>{heldStatus}</span>
              </> : <span>{chinese?"暂无模拟持仓":"No open paper position"}</span>}
            </div>
            <div className="station-account-grid">
              <div><span>{equityLabel}</span><b>{usdt(equityToShow)}</b></div>
              <div><span>{chinese?"可用现金":"Available cash"}</span><b>{usdt(savedPaperCash)}</b></div>
              <div><span>{chinese?"预留保证金":"Reserved margin"}</span><b>{usdt(reservedMargin)}</b></div>
              <div><span>{chinese?"未实现盈亏":"Unrealized P&L"}</span><b className={pnlClass}>{position?pnlValue:"—"}</b></div>
            </div>
            {equity===null?<p className="station-account-foot">{chinese?`需要 ${heldSymbol} 的最新成交价才能计算完整权益和未实现盈亏。`:`A fresh ${heldSymbol} trade price is needed for full equity and unrealized P&L.`}</p>:null}
          </>}
          <p className="station-account-foot">{chinese?"仅使用模拟资金 · 独立保证金 · 每日亏损熔断 200 美元 · 每天最多 5 笔成交":"Paper capital only · isolated position · daily loss circuit $200 · up to 5 fills per day"}</p>
        </section> : null}
        {!liveMode?<details className="station-panel station-agent">
          <summary><span><span className="station-eyebrow">{chinese?"ALPHA FACTORY · 可选策略检查":"ALPHA FACTORY · OPTIONAL AGENT CHECK"}</span><b>{chinese?"使用策略分析此市场":"Review this market with a strategy"}</b></span><i>⌄</i></summary>
          <p>{chinese?"此策略会单独检查已完成的 K 线，不会与手动模拟订单混用。":"Runs the existing completed-candle strategy review separately from manual paper orders."}</p>
          <label>Playbook<select value={playbook} onChange={event=>setPlaybook(event.target.value as StrategyKey)}>{Object.entries(ALPHA_STRATEGIES).map(([key,item])=><option key={key} value={key}>{item.label}</option>)}</select></label>
          <button type="button" onClick={()=>void runAgent()} disabled={busy||!signedIn}>{busy?(chinese?"分析中…":"Reviewing…"):(chinese?"运行策略检查":"Run strategy check")}</button>
          {decisions.slice(0,3).map(item=><div className="station-decision" key={item.id}><span>{item.symbol} · {item.action.replaceAll("_"," ")} · {item.outcome}</span><small>{item.reason}</small></div>)}
        </details>:null}
      </aside>
    </div>
    {!liveMode&&!position?<div className="station-mobile-tradebar" data-review-visible={signedIn && fills.length > 0 && accountTab === "positions" && ledgerOnScreen} role="group" aria-label={chinese?"模拟交易控制":"Paper trading controls"}>
      <button type="button" className="mobile-long" disabled={!!position||busy||isPaused||!price||!signedIn||!['Market','Limit','Conditional'].includes(orderType)} onClick={()=>requestPaperAction("open_long")}><span>{chinese?"做多":"Long"}</span><b>{price?price.toLocaleString(undefined,{maximumFractionDigits:4}):"—"}</b></button>
      <label className="mobile-size"><span>Margin · USDT</span><input type="number" min="10" max="250" step="1" inputMode="decimal" aria-label="Paper margin in USDT" value={size} onChange={event=>setSize(event.target.value)} disabled={!!position}/></label>
      <button type="button" className="mobile-short" disabled={!!position||busy||isPaused||!price||!signedIn||!['Market','Limit','Conditional'].includes(orderType)} onClick={()=>requestPaperAction("open_short")}><span>{chinese?"做空":"Short"}</span><b>{price?price.toLocaleString(undefined,{maximumFractionDigits:4}):"—"}</b></button>
    </div>:null}
    <p className="station-boundary">{liveMode?(chinese?"实盘模式会将逐笔确认的 USDT 永续合约订单发送至 Bitget。模拟资金与实盘资金相互独立。":"Approved live mode routes individually confirmed USDT perpetual orders to Bitget. Paper capital remains separate."):(chinese?"模拟模式使用 Bitget 公开行情和 Tidelight 模拟撮合，不会发送真实订单。":"Paper mode uses Bitget public market data and Tidelight paper execution. No real orders are sent.")}</p>
  </div>;
}
