"use client";

import { useSyncExternalStore } from "react";
import {
  BITGET_META_DIVIDEND_NOTICE,
  META_ISSUER_DIVIDEND_TERMS,
  getContractDividendAdjustmentCardViewModel,
} from "@/lib/bitget-contract-dividend-adjustment";
import { useLanguage } from "@/app/ui/language-provider";
import styles from "./bitget-dividend-adjustment-card.module.css";

const defaultNotices = [BITGET_META_DIVIDEND_NOTICE];

type CardProps = { symbol: string; notices?: unknown[]; evaluationClockMs?: number };

function subscribeClock(listener: () => void) {
  const timer = window.setInterval(listener, 30_000);
  return () => window.clearInterval(timer);
}

function getClockSnapshot() {
  return Math.floor(Date.now() / 30_000) * 30_000;
}

function getServerClockSnapshot(): number | null {
  return null;
}

function exDateLabel(chinese: boolean): string {
  const [year, month, day] = BITGET_META_DIVIDEND_NOTICE.underlyingDividend.exDate.split("-");
  return chinese ? `${year}年${Number(month)}月${Number(day)}日` : `Dec ${Number(day)}, ${year}`;
}

export default function BitgetDividendAdjustmentCard({ symbol, notices = defaultNotices, evaluationClockMs }: CardProps) {
  if (symbol !== "METAUSDT") return null;
  return <MetaDividendAdjustmentCard notices={notices} evaluationClockMs={evaluationClockMs} />;
}

function MetaDividendAdjustmentCard({ notices, evaluationClockMs }: { notices: unknown[]; evaluationClockMs?: number }) {
  const { language } = useLanguage();
  const chinese = language === "zh-CN";
  const clockMs = useSyncExternalStore<number | null>(subscribeClock, getClockSnapshot, getServerClockSnapshot);

  const viewModel = clockMs === null && evaluationClockMs === undefined
    ? null
    : getContractDividendAdjustmentCardViewModel(notices, evaluationClockMs ?? clockMs ?? 0);
  const evaluation = viewModel?.evaluation ?? null;
  const text = (english: string, chineseText: string) => chinese ? chineseText : english;

  let statusLabel = text("Checking notice time…", "正在核对公告时间…");
  let statusTone = "pending";
  if (evaluation) {
    switch (evaluation.status) {
      case "scheduled":
        statusLabel = text("Scheduled · no observation recorded", "已排期 · 尚无观察记录");
        statusTone = "scheduled";
        break;
      case "not_observed":
        statusLabel = text("Start time passed · no observation recorded", "开始时间已过 · 尚无观察记录");
        statusTone = "unknown";
        break;
      case "observed":
        statusLabel = evaluation.observation.kind === "processing_started"
          ? text("Processing start observed", "已观察到处理开始")
          : text("Adjustment record observed", "已观察到调整记录");
        statusTone = "observed";
        break;
      case "no_notice":
        statusLabel = text("No current notice available", "当前没有可用公告");
        statusTone = "unknown";
        break;
      case "stale_notice":
        statusLabel = text("Notice is stale · details withheld", "公告已过期 · 已隐藏详情");
        statusTone = "unknown";
        break;
      case "conflicting_notices":
        statusLabel = text("Conflicting notice entries · details withheld", "公告记录冲突 · 已隐藏详情");
        statusTone = "unknown";
        break;
      case "invalid_notice":
        statusLabel = text("Notice provenance is invalid · details withheld", "公告来源信息无效 · 已隐藏详情");
        statusTone = "unknown";
        break;
      case "observation_unverified":
        statusLabel = text("Observation could not be verified", "无法验证观察记录");
        statusTone = "unknown";
        break;
    }
  }

  const detailsAvailable = viewModel?.showDetails ?? false;
  const notice = viewModel?.visibleNotice ?? null;
  const issuerTerms = viewModel?.visibleIssuerTerms ?? null;
  const identityEvidence = notice?.contract.identityEvidence ?? [];
  const observation = evaluation?.status === "observed" ? evaluation.observation : null;

  return <section className={styles.card} aria-labelledby="meta-dividend-adjustment-title">
    <header className={styles.header}>
      <div>
        <span className={styles.kicker}>{text("CORPORATE ACTION EVIDENCE", "公司行动证据")}</span>
        <h3 id="meta-dividend-adjustment-title">{text("META contract adjustment", "META 合约调整")}</h3>
      </div>
      <span className={styles.readOnly}>{text("READ ONLY", "只读")}</span>
    </header>

    <div className={styles.status} data-tone={statusTone} role="status" aria-live="polite">
      <span className={styles.statusDot} aria-hidden="true" />
      <span>{statusLabel}</span>
    </div>

    {detailsAvailable && notice ? <>
      <div className={styles.facts}>
        <div className={styles.fact}>
          <span>{text("Bitget contract", "Bitget 合约")}</span>
          <b>BITGET · METAUSDT</b>
          <small>{text("USDT-FUTURES stock perpetual", "USDT-FUTURES 股票永续合约")}</small>
        </div>
        <div className={styles.fact}>
          <span>{text("Bitget processing start", "Bitget 处理开始时间")}</span>
          <b>{text("Dec 12, 2026 · 09:00", "2026年12月12日 · 09:00")}</b>
          <small>{text("UTC+8 · gradual processing", "UTC+8 · 分阶段处理")}</small>
        </div>
        <div className={styles.fact}>
          <span>{text("Underlying ex-date stated by Bitget", "Bitget 所述标的除息日")}</span>
          <b>{exDateLabel(chinese)} · ET</b>
          <small>{text("Date only; no time or instant inferred", "仅日期；未推断具体时间")}</small>
        </div>
        <div className={styles.fact}>
          <span>{notice.underlyingDividend.termsStatus === "provisional"
            ? text("Announced amount · provisional", "公告金额 · 暂定")
            : text("Final amount in later Bitget notice", "Bitget 后续公告中的最终金额")}</span>
          <b>USD {notice.underlyingDividend.amountPerShare} / {text("share", "股")}</b>
          <small>{notice.underlyingDividend.termsStatus === "provisional"
            ? text("Subject to official data on the actual ex-date; may change", "以实际除息日的官方数据为准，金额可能调整")
            : text("Terms supplied by a separate official Bitget notice", "条款来自 Bitget 的另一份官方公告")}</small>
        </div>
        {issuerTerms && <div className={`${styles.fact} ${styles.issuerFact}`}>
          <span>{text("Meta issuer declaration · shareholder terms", "Meta 发行人公告 · 股东条款")}</span>
          <b>USD {issuerTerms.amountPerShare} / {text("share", "股")}</b>
          <small>{text("Record date Dec 14, 2026 · close of business; payable Dec 22, 2026", "登记日：2026年12月14日收盘时；支付日：2026年12月22日")}</small>
          <small>{text("Record date is not the ex-date. These shareholder terms do not determine Bitget settlement.", "登记日不是除息日。这些股东条款不决定 Bitget 结算。")}</small>
        </div>}
      </div>

      {notice.contract.underlyingAssetId === null && <p className={styles.withheld}>
        {text("Underlying identity is unresolved; issuer-specific terms are withheld.", "标的身份尚未确认；已隐藏发行人条款。")}
      </p>}

      {observation && <p className={styles.observation}>
        {observation.sourceClaim} · {text("observed at", "观察时间")}: {new Date(observation.observedAt).toISOString().replace("T", " ").replace(".000Z", " UTC")}
      </p>}

      <p className={styles.noticeCopy}>
        {text(
          "Bitget’s announced contract treatment posts this adjustment as a funding-fee entry: longs are credited and shorts deducted, subject to netting rules. That is separate from recurring periodic funding. This notice does not establish share ownership or shareholder rights and is not an account-specific settlement confirmation.",
          "Bitget 表示该合约调整将记入资金费用：多头入账、空头扣减，并受净额结算规则约束。这与定期资金费不同。该公告不代表拥有股票或股东权利，也不是账户级结算确认。",
        )}
      </p>
    </> : <p className={styles.withheld}>
      {evaluation?.status === "stale_notice"
        ? text("Refresh from the official source before relying on this notice.", "请先从官方来源刷新公告，再使用这些信息。")
        : text("No amount, ex-date, or completion claim is shown until the notice and its provenance are usable.", "在公告及其来源信息可用前，不显示金额、除息日或完成状态。")}
    </p>}

    <footer className={styles.footer}>
      <span>{text("Sources", "来源")}</span>
      <a href="https://www.bitget.com/support/articles/12560603902650" target="_blank" rel="noreferrer">{text("Bitget notice", "Bitget 公告")}</a>
      {issuerTerms && <a href={META_ISSUER_DIVIDEND_TERMS.source.url} target="_blank" rel="noreferrer">{text("Meta issuer release", "Meta 发行人公告")}</a>}
      {identityEvidence.map((item) => <a key={item.source.recordId} href={item.source.url} target="_blank" rel="noreferrer">
        {item.source.organization === "Bitget"
          ? text("Bitget instrument identity", "Bitget 合约标识")
          : item.source.organization === "U.S. Securities and Exchange Commission"
            ? text("SEC issuer identity", "SEC 发行人标识")
            : text("Identity evidence · ", "身份来源证据 · ") + item.source.organization}
      </a>)}
      {notice?.underlyingDividend.finalTermsEvidence && <a href={notice.underlyingDividend.finalTermsEvidence.url} target="_blank" rel="noreferrer">{text("Final Bitget terms", "Bitget 最终条款")}</a>}
      {observation && <a href={observation.source.url} target="_blank" rel="noreferrer">{text("Observation source", "观察来源")}</a>}
    </footer>
    <p className={styles.clockNote}>{text("Scheduled status uses this device’s clock. This static notice is not a live settlement feed.", "排期状态依据此设备时钟。本公告为静态信息，不是实时结算数据源。")}</p>
  </section>;
}
