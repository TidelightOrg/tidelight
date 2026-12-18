import type { Metadata } from "next";
import Link from "next/link";
import {
  BITGET_ACTION_LEDGER_CHECKED_AT,
  BITGET_ACTION_LEDGER_CONTRACTS,
  BITGET_ACTION_METHOD_URL,
  BITGET_EWY_INITIAL_NOTICE_URL,
  BITGET_EWY_REDUCE_ONLY_NOTICE_URL,
  getPublishedBitgetActionLedger,
} from "@/lib/bitget-corporate-action-ledger";
import type { BitgetStockPerpNoticeState } from "@/lib/bitget-stock-perp-notice-evidence";
import { getVerifiedCorporateActionFacts } from "@/lib/bitget-verified-corporate-action-facts";
import styles from "./corporate-actions.module.css";

export const metadata: Metadata = {
  title: "Corporate actions · Tidelight",
  description: "Bitget stock perpetual corporate actions, with scheduled changes separated from exchange-confirmed results.",
};

const utc = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short", hourCycle: "h23" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const archivePath = "/markets/corporate-actions";

function timestamp(ms: number) {
  return <time dateTime={new Date(ms).toISOString()}>{utc.format(ms)}</time>;
}

function calendarDate(date: string) {
  return <><time dateTime={date}>{dateOnly.format(Date.parse(date))}</time> ET, date only</>;
}

function statusLabel(state: BitgetStockPerpNoticeState) {
  switch (state.status) {
    case "reconciliation_verified": return "Exchange result verified";
    case "settlement_unobserved": return "Payment not verified";
    case "halt_window_elapsed_unverified": return "Adjustment not verified";
    case "reconciliation_unverified": return "Result could not be verified";
    case "estimated_amount_announced": return "Estimated amount announced";
    case "announced": return "Announced";
    case "scheduled_halt_window": return "Within announced window";
    case "effective_time_elapsed_unverified": return "Application not verified";
    case "source_incomplete":
    case "stale_notice": return "Evidence unavailable";
  }
}

function ActionCard({ state }: { state: BitgetStockPerpNoticeState }) {
  const { notice } = state;
  const isSplit = notice.kind === "stock_reverse_split";
  const result = state.status === "reconciliation_verified" && notice.kind !== "margin_leverage_tier_change" ? notice.reconciliation : null;
  const confirmedFacts = getVerifiedCorporateActionFacts(state);
  const usableNotice = state.status !== "source_incomplete" && state.status !== "stale_notice";
  return <article className={styles.card} aria-labelledby={`action-${notice.noticeId}`}>
    <header className={styles.cardHead}>
      <div>
        <p className={styles.contract}>{notice.contract.symbol} <span>· Bitget</span></p>
        <h2 id={`action-${notice.noticeId}`}>{isSplit ? "Reverse split" : notice.kind === "dividend_funding_settlement" ? "Cash dividend adjustment" : "Margin tier change"}</h2>
      </div>
      <span className={styles.status} data-verified={Boolean(result)}>{statusLabel(state)}</span>
    </header>
    {usableNotice && (isSplit ? <>
      <dl className={styles.facts}>
        <div><dt>Announced ratio</dt><dd>{notice.ratio.newUnits}-for-{notice.ratio.oldUnits}</dd></div>
        <div><dt>Underlying effective date</dt><dd>{calendarDate(notice.underlyingEffectiveDate.date)}</dd></div>
        <div><dt>Scheduled halt start</dt><dd>{timestamp(notice.venueSchedule.haltStartsAtMs)}</dd></div>
        <div><dt>Expected reopening in the notice</dt><dd>{timestamp(notice.venueSchedule.expectedResumeAtMs)}</dd></div>
      </dl>
      <p>Bitget warned reopening could be delayed until {timestamp(notice.venueSchedule.possibleDelayUntilMs)}. It also said outstanding and protective orders would be canceled and protective orders would not be automatically restored.</p>
      {!result && <p className={styles.limit}>The notice does not verify when trading resumed, whether positions changed, or what happened to an account’s orders.</p>}
    </> : notice.kind === "dividend_funding_settlement" ? <>
      <dl className={styles.facts}>
        <div><dt>Amount in the notice</dt><dd>{notice.settlement.amount.value === null ? "Not stated" : `${notice.settlement.amount.currency} ${notice.settlement.amount.value} per share`}</dd></div>
        <div><dt>Scheduled processing start</dt><dd>{timestamp(notice.settlement.scheduledAtMs)}</dd></div>
        <div><dt>Underlying ex-dividend date</dt><dd>{calendarDate(notice.settlement.underlyingExDate.date)}</dd></div>
      </dl>
      <p>{notice.settlement.amount.status === "provisional" ? "The amount in the announcement is provisional. " : ""}This is a contract adjustment, separate from periodic funding and from a shareholder dividend.{notice.settlement.queueTakesPrecedence ? " Bitget says its settlement queue takes precedence." : ""}</p>
      {!result && <p className={styles.limit}>The announced amount and processing time do not verify what Bitget paid or charged.</p>}
    </> : null)}
    {confirmedFacts && <>
      <h3>Exchange result</h3>
      <dl className={styles.facts}>
        {confirmedFacts.kind === "dividend" ? <>
          <div><dt>Recorded adjustment</dt><dd>{confirmedFacts.currency} {confirmedFacts.amount}</dd></div>
          <div><dt>Recorded settlement time</dt><dd>{timestamp(confirmedFacts.settlementAtMs)}</dd></div>
        </> : <>
          <div><dt>Recorded adjustment time</dt><dd>{timestamp(confirmedFacts.adjustedAtMs)}</dd></div>
          <div><dt>Recorded reopening time</dt><dd>{timestamp(confirmedFacts.tradingResumedAtMs)}</dd></div>
        </>}
      </dl>
      <p className={styles.limit}>The exchange record does not establish an individual account outcome.</p>
    </>}
    <ul className={styles.sources} aria-label={`Sources for ${notice.contract.symbol}`}>
      <li><a href={notice.source.url} target="_blank" rel="noreferrer">Bitget announcement <span aria-hidden="true">↗</span></a></li>
      {notice.contract.symbol === "EWYUSDT" && <>
        <li><a href={BITGET_EWY_INITIAL_NOTICE_URL} target="_blank" rel="noreferrer">Earlier settlement schedule <span aria-hidden="true">↗</span></a></li>
        <li><a href={BITGET_EWY_REDUCE_ONLY_NOTICE_URL} target="_blank" rel="noreferrer">Separate reduce-only notice <span aria-hidden="true">↗</span></a></li>
      </>}
      {result && <li><a href={result.source.url} target="_blank" rel="noreferrer">Exchange result record <span aria-hidden="true">↗</span></a></li>}
    </ul>
  </article>;
}

export default async function CorporateActionsPage({ searchParams }: { searchParams: Promise<{ contract?: string | string[] }> }) {
  const { contract } = await searchParams;
  const selected = typeof contract === "string" ? contract.toUpperCase() : null;
  const archive = getPublishedBitgetActionLedger(contract);
  return <div className={`content-wrap inner-page ${styles.page}`}>
    <p className={styles.back}><Link href="/futures" prefetch={false}>← Stocks Perpetual Desk</Link></p>
    <header className={styles.heading}>
      <div>
        <p className={styles.contract}>BITGET STOCK PERPETUALS</p>
        <h1>Corporate actions</h1>
        <p>See what Bitget announced and what the available evidence actually confirms. A date passing does not prove an adjustment went through.</p>
      </div>
      <div className={styles.checked}><p>Evidence checked {timestamp(Date.parse(BITGET_ACTION_LEDGER_CHECKED_AT))}</p><Link href="/markets/corporate-actions/replay">Open Replay Lab ↗</Link></div>
    </header>
    <nav className={styles.filters} aria-label="Filter by contract">
      <Link href={archivePath} aria-current={contract === undefined ? "page" : undefined}>All contracts</Link>
      {BITGET_ACTION_LEDGER_CONTRACTS.map(symbol => <Link href={`${archivePath}?contract=${symbol}`} key={symbol} aria-current={selected === symbol ? "page" : undefined}>{symbol}</Link>)}
    </nav>
    <div className={styles.grid}>
      {archive.status === "available" ? archive.notices.map(state => <ActionCard key={state.noticeId} state={state} />) :
        <p className={styles.limit}>{archive.status === "no_notice" ? "No notice for that exact contract is included in this archive." : "Conflicting or invalid evidence prevents these notices from being shown."} <Link href={archivePath}>View all notices</Link>.</p>}
    </div>
    <footer className={styles.footer}>
      <p>This is a historical evidence snapshot, not a live settlement feed or a current listing check. It does not read, change, or verify any account, position, or order.</p>
      <a href={BITGET_ACTION_METHOD_URL} target="_blank" rel="noreferrer">How Bitget reports paid dividends <span aria-hidden="true">↗</span></a>
    </footer>
  </div>;
}
