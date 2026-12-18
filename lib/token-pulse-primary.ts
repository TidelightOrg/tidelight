import type { FlowEvidence } from "./agent-flow-sources.ts";
import { filingAnswer } from "./research-answer-filing.ts";
import type { IssuerEarningsEvidence } from "./research-answer-sec.ts";
import { parseResearchEvidenceUrl, takeResearchEvidence } from "./research-answer.ts";
import type { SecCompanyIdentity } from "./sec-fundamentals.ts";

const day = 86_400_000;
const recentDays = 14;
const maxHistoricalDays = 145;
const formatDate = (value: number) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(value);
const question = "What did the company report in its latest earnings?";
type Issuer = Pick<SecCompanyIdentity, "ticker" | "cik" | "companyName" | "issuerIdentityVerified" | "issuerRecordMatchCount" | "retrievedAt">;

export type TokenPulsePrimary = {
  issuer: string;
  ticker: string;
  symbol: string;
  overview: string;
  significance: string;
  publishedAt: string;
  historical: boolean;
  earlierRelease: boolean;
  filingUrls: string[];
  sources: FlowEvidence[];
};

export function tokenPulseRealityTicker(token: string): string | null {
  return /^r([A-Z]{1,6})$/.exec(token)?.[1]
    ?? /^R([A-Z]{1,6})USDT$/.exec(token)?.[1]
    ?? null;
}

export function tokenPulseDiscoveryIntent(input: string) {
  const realityTicker = tokenPulseRealityTicker(input);
  if (realityTicker) return { kind: "reality-requested" as const, lookup: realityTicker, literal: input };
  if (/\b(stock|equity|shares|ETF)\b/i.test(input)) return { kind: "issuer-requested" as const, lookup: input, literal: input };
  const pair = /^([a-z]{1,6})USDT$/i.exec(input);
  const bounded = pair?.[1] ?? (/^[a-z]{1,6}$/i.test(input) ? input : null);
  return { kind: "unclassified" as const, lookup: bounded, literal: input };
}

function instant(value: string | null | undefined): number {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19) ? time : NaN;
}

function reportDate(value: string | null | undefined): number {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

function officialAccessionUrl(url: string, cik: string): boolean {
  const parsed = parseResearchEvidenceUrl(url);
  if (!parsed || parsed.origin !== "https://www.sec.gov" || parsed.search || parsed.hash || parsed.href !== url) return false;
  const path = /^\/Archives\/edgar\/data\/(\d{1,10})\/\d{18}\/[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.html?$/.exec(parsed.pathname);
  return Boolean(path && !url.includes("..") && Number(path[1]) === Number(cik));
}

export function tokenPulsePrimaryEvidence(input: {
  token: string;
  reference: FlowEvidence | null;
  issuer: Issuer | null;
  earnings: IssuerEarningsEvidence | null;
  asOf: number;
  checkedAt: number;
}): TokenPulsePrimary | null {
  const { token, reference, issuer, earnings, asOf, checkedAt } = input;
  const ticker = tokenPulseRealityTicker(token);
  if (!ticker || !reference || !issuer || !earnings?.release ||
      !Number.isFinite(asOf) || !Number.isFinite(checkedAt) || checkedAt < asOf ||
      issuer.ticker !== ticker || issuer.issuerIdentityVerified !== true || issuer.issuerRecordMatchCount !== 1 ||
      !/^\d{10}$/.test(issuer.cik) || Number(issuer.cik) === 0 || !issuer.companyName.trim()) return null;
  const symbol = `R${ticker}USDT`;
  if (reference.url !== `https://api.bitget.com/api/v3/reality/market/stock-info?symbol=${symbol}`
      || reference.publisher !== "Bitget" || reference.via !== "Official source") return null;
  const retrievedAt = instant(issuer.retrievedAt);
  if (!Number.isFinite(retrievedAt) || retrievedAt > checkedAt || checkedAt - retrievedAt > day) return null;
  const release = earnings.release;
  const published = instant(release.publishedAt);
  const period = reportDate(release.periodEnd);
  const newerPeriod = reportDate(earnings.latestPublishedReportEnd);
  if (!Number.isFinite(published) || !Number.isFinite(period) || period > published || published > asOf
      || asOf - period > maxHistoricalDays * day || published !== instant(earnings.latestNoticeAt)
      || (earnings.latestPublishedReportEnd != null && (!Number.isFinite(newerPeriod) || newerPeriod > period))
      || !Number.isFinite(release.revenue.value) || release.revenue.value <= 0
      || [release.revenue.qoq, release.revenue.yoy].some(comparison => comparison &&
        (!Number.isFinite(comparison.value) || comparison.value < 0 || !["up", "down", "flat"].includes(comparison.direction)))) return null;

  const matchingSources = earnings.sources.filter(s => s.publisher === "SEC EDGAR" && s.via === "Official source"
    && s.publishedAt === release.publishedAt && officialAccessionUrl(s.url, issuer.cik));
  const primaryCandidates = matchingSources.filter(s => s.url === release.url);
  const [firstCitation] = primaryCandidates;
  if (!firstCitation || primaryCandidates.some(s => s.title !== firstCitation.title || s.snippet !== firstCitation.snippet)) return null;
  const filings = takeResearchEvidence(matchingSources, new Set(), 4);
  if (!filings.some(s => s.url === release.url)) return null;
  const finding = filingAnswer(question, [], asOf, filings, { ...earnings, release: {
    periodEnd: release.periodEnd, fiscal: release.fiscal, publishedAt: release.publishedAt, url: release.url, revenue: release.revenue,
  } }, issuer);
  if (!finding || !finding.sourceUrls.includes(release.url) || finding.sourceUrls.some(url => !filings.some(s => s.url === url))) return null;
  const issuerName = issuer.companyName.trim();
  const historical = asOf - published > recentDays * day;
  const laterPeriodic = instant(earnings.latestPublishedReportAt);
  const hasLaterSamePeriod = newerPeriod === period && Number.isFinite(laterPeriodic) && laterPeriodic > published && laterPeriodic <= asOf;
  const form = firstCitation.title.startsWith("SEC 8-K/A ") ? "8-K/A" : "8-K";
  const reported = `As reported in ${issuerName}’s ${form} on ${formatDate(published)}.`;
  const intro = historical
    ? `No verified new issuer filing in the last ${recentDays} days was established here. Historical issuer context. ${reported}`
    : reported;
  const reconciliation = hasLaterSamePeriod ? ` A later periodic filing for the same quarter was accepted on ${formatDate(laterPeriodic)}. Its figures were not checked here, so the earlier figures are not confirmed against it.` : "";
  const compares = [release.revenue.qoq, release.revenue.yoy].some(value => value && Number.isFinite(value.value));
  const comparisonNote = compares ? "" : " This source did not establish a comparable prior-period revenue change.";
  const reportedAmount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(release.revenue.value);
  const citation: FlowEvidence = { url: release.url, publisher: "SEC EDGAR", via: "Official source", publishedAt: release.publishedAt,
    title: `SEC ${form} issuer earnings exhibit`, snippet: `Issuer reported ${reportedAmount} in revenue for the quarter ended ${release.periodEnd}.` };
  const sources = takeResearchEvidence([citation, reference]);
  return { issuer: issuerName, ticker, symbol, overview: `${intro} ${finding.text}${comparisonNote}${reconciliation}`,
    significance: `The filing is about ${issuerName}, not how r${ticker} moved on Bitget. The product reference establishes an issuer link, not the token’s price, liquidity, availability, or reaction.`,
    publishedAt: release.publishedAt, historical, earlierRelease: historical || hasLaterSamePeriod, filingUrls: finding.sourceUrls, sources };
}

type PrimaryLookups = {
  reference: (ticker: string, signal: AbortSignal) => Promise<FlowEvidence | null>;
  sec: (ticker: string, asOf: number, signal: AbortSignal) => Promise<{ issuer: Issuer; earnings: IssuerEarningsEvidence } | null>;
};

export async function loadTokenPulsePrimaryEvidence(
  token: string, asOf: number, lookups: PrimaryLookups, budgetMs = 12_000,
): Promise<TokenPulsePrimary | null> {
  const ticker = tokenPulseRealityTicker(token);
  if (!ticker || !Number.isFinite(asOf) || !Number.isFinite(budgetMs) || budgetMs <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budgetMs);
  const abandoned = new Promise<null>(resolve => controller.signal.addEventListener("abort", () => resolve(null), { once: true }));
  const work = async () => {
    try {
      const reference = await lookups.reference(ticker, controller.signal);
      if (!reference || controller.signal.aborted
        || reference.url !== `https://api.bitget.com/api/v3/reality/market/stock-info?symbol=R${ticker}USDT`
        || reference.publisher !== "Bitget" || reference.via !== "Official source") return null;
      const evidence = await lookups.sec(ticker, asOf, controller.signal);
      return !evidence || controller.signal.aborted ? null : tokenPulsePrimaryEvidence({ token, reference, ...evidence, asOf, checkedAt: Date.now() });
    } catch { return null; }
  };
  try { return await Promise.race([work(), abandoned]); }
  finally { clearTimeout(timer); }
}
