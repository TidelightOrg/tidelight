import { renderEarningsRelease, renderForwardRevenueOutlook } from "./research-earnings-release.ts";
import type { IssuerEarningsEvidence } from "./research-answer-sec.ts";
export type ResearchFact = {
  id: string;
  label: string;
  value: number;
  unit: string;
  periodEnd: string;
  filedAt: string;
  form: string;
  sourceUrl: string;
  fiscalPeriod?: string;
};

const day = 86_400_000;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function utcDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN;
}

function isEdgarCompanyFacts(url: string) {
  return /^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK\d{10}\.json$/.test(url);
}

type OfficialExcerpt = { title: string; url: string; publishedAt: string | null; snippet: string };

function directCustomerConcentration(source: OfficialExcerpt | null | undefined, fact: ResearchFact, asOf: number) {
  if (!source || source.title !== `SEC 10-Q for the period ended ${fact.periodEnd}` || !source.publishedAt) return null;
  const accepted = Date.parse(source.publishedAt);
  const cik = Number(fact.sourceUrl.match(/CIK(\d{10})\.json$/)?.[1]);
  const url = source.url.match(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/(\d+)\/\d{18}\/([A-Za-z0-9][A-Za-z0-9._-]{0,115}\.html?)$/);
  if (!cik || !url || Number(url[1]) !== cik || url[2].includes("..") || !Number.isFinite(accepted) ||
      accepted > asOf || accepted < utcDate(fact.periodEnd)) return null;

  const date = dateLabel.format(utcDate(fact.periodEnd));
  const fiscalPeriod = fact.fiscalPeriod?.match(/^Q([1-4])\s+FY\s*(20\d{2})$/i);
  const fiscal = fiscalPeriod ? `${["first", "second", "third", "fourth"][Number(fiscalPeriod[1]) - 1]} quarter of fiscal year ${fiscalPeriod[2]}` : null;
  const prefix = [`(?:the )?(?:three months|quarter) ended ${date}`, ...(fiscal ? [`(?:the )?${fiscal}`] : [])].join("|");
  const pattern = new RegExp(`\\b(?:${prefix})[,]?\\s+(one|two|three|four|five) direct customers?\\s+(?:represented|accounted for)\\s+([0-9.%,\\s]+(?:(?:and\\s+)\\d+(?:\\.\\d+)?%)?)\\s+of\\s+(?:our\\s+)?(?:total\\s+)?revenue\\b`, "i");
  const match = pattern.exec(source.snippet.slice(0, 2400));
  if (!match) return null;
  const counts: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const count = counts[match[1].toLowerCase()];
  const values = [...match[2].matchAll(/(\d+(?:\.\d+)?)%/g)].map(entry => Number(entry[1]));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (values.length !== count || values.some(value => value <= 0 || value > 100) || total > 100) return null;
  return { count, total, values, url: source.url };
}

type FilingAnswer = { text: string; sourceUrls: string[]; status?: "answered" };
export type FilingIssuer = { cik: string; ticker: string; companyName?: string };

const guidanceWords = "(?:outlook|guidance|forecast)";
const relativeQuarter = "(?:next|following|upcoming) (?:fiscal )?quarter";
const futureQuarter = "(?:for|in) (?:the )?" + relativeQuarter;
const earningsRelease = "(?:(?:after|from|in|on) (?:its |the |their )?(?:latest|most recent) (?:earnings(?: (?:release|report|call))?|quarterly results))";
const qualifier = "(?: " + futureQuarter + ")?(?: " + earningsRelease + ")?";
const publisher = "(the company|management|they|it|[a-z][a-z0-9.-]{1,19}(?: [a-z][a-z0-9.-]{1,19}){0,3})";
const owner = "(?:(the company's|company's|management's|its|their|[a-z][a-z0-9.-]{1,19}(?: [a-z][a-z0-9.-]{1,19}){0,3}'s) )?";
const explicitRevenueGuidance = "revenue " + guidanceWords;
const exactGuidanceQuestion = new RegExp("^(?:what(?: (?:about|is)|'s) (?:the )?" + relativeQuarter + "'s " + explicitRevenueGuidance
  + "|what about (?:the )?" + explicitRevenueGuidance + " for (?:the )?" + relativeQuarter
  + "|(?:what (?:is|was) |what's |any )?(?:the )?" + owner + "(?:latest )?(?:company(?:-wide)? |total )?(?:revenue )?" + guidanceWords + qualifier
  + "|what (?:revenue )?" + guidanceWords + " did " + publisher + " (?:give|provide|share|report|publish|announce)" + qualifier
  + "|what did " + publisher + " (?:expect|forecast|guide to) " + futureQuarter + "(?: " + earningsRelease + ")?)$", "i");

function asksForOutlook(question: string) {
  return (/\b(?:guidance|outlook|forecast)\b/i.test(question)
    || /\bwhat did\b.*\b(?:expect|guide to)\b.*\b(?:next|following|upcoming) (?:fiscal )?quarter\b/i.test(question))
    && !/\b(?:what (?:changed|drove|explains?)|why (?:did|does)|which risks?|risks? (?:could|would|might))\b/i.test(question);
}

function issuerLabel(value: string) {
  return value.toLowerCase().replace(/'s$/, "").replace(/[.,]$/, "").replace(/\s+(?:inc|corp(?:oration)?|company|limited|ltd|plc|sa)\.?$/i, "").trim();
}

function asksForSupportedOutlook(question: string, issuer: FilingIssuer | null | undefined) {
  const normalized = question.trim().replace(/[’‘]/g, "'").replace(/\?$/, "").replace(/\s+/g, " ");
  const match = exactGuidanceQuestion.exec(normalized);
  if (!match) return false;
  const source = match[1] ?? match[2] ?? match[3];
  if (!source || /^(?:management(?:'s)?|(?:(?:the )?company)(?:'s)?|they|their|it|its)$/i.test(source)) return true;
  const name = issuerLabel(source);
  return !!issuer && [issuer.ticker, ...(issuer.companyName ? [issuer.companyName] : [])].some(label => issuerLabel(label) === name);
}

function validUtcInstant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return false;
  const instant = Date.parse(value);
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 19) === value.slice(0, 19);
}

export function isContextualManagementOutlook(question: string) {
  return /\b(?:management|company|revenue\s+(?:guidance|outlook|forecast))\b/i.test(question) && asksForSupportedOutlook(question, null);
}

export function filingAnswerLimitation(question: string): string | undefined {
  if (!asksForOutlook(question)) return undefined;
  return "I couldn’t verify management’s guidance for the period you asked about. You can inspect the sources I found or try again.";
}

export function filingAnswer(question: string, facts: readonly ResearchFact[], asOf = Date.now(), sources: readonly OfficialExcerpt[] = [], earnings?: Omit<IssuerEarningsEvidence, "sources">, issuer?: FilingIssuer | null): FilingAnswer | null {
  const identity = /\b(?:name|identify|who|identities)\b/i.test(question) && /\b(?:those|these|direct|major|largest) customers?\b/i.test(question);
  const wantsOutlook = asksForOutlook(question);
  if (!Number.isFinite(asOf)) return null;
  if (wantsOutlook) {
    if (!asksForSupportedOutlook(question, issuer)) return null;
  } else if (identity) {
    if (/\b(?:20\d{2}|Q[1-4]|annual|last year|prior year|historical)\b/i.test(question)) return null;
  } else if (!/\b(?:latest|last|recent|most recent)\b/i.test(question)
      || !/\b(?:earnings|quarterly results)\b/i.test(question)
      || /\b(?:20\d{2}|Q[1-4]|annual|fiscal year|10-K|year[- ]over[- ]year|stock price|share price|price reaction|market reaction|EPS|guidance only)\b/i.test(question)) return null;

  const revenue = facts.filter(fact =>
    /^(?:10-Q|10-K)$/.test(fact.form) && fact.id === `${fact.form}:${fact.periodEnd}:revenue`
    && fact.unit === "USD" && Number.isFinite(fact.value) && fact.value > 0
    && isEdgarCompanyFacts(fact.sourceUrl) && utcDate(fact.periodEnd) <= utcDate(fact.filedAt)
    && utcDate(fact.filedAt) < Math.floor(asOf / day) * day
  ).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.filedAt.localeCompare(a.filedAt));
  const latest = revenue[0];
  const release = earnings?.release;
  const noticeAt = earnings?.latestNoticeAt ?? "";
  const noticeTime = Date.parse(noticeAt);
  const dossier = Date.parse(release?.publishedAt ?? "");
  if (wantsOutlook) {
    const issuerCik = issuer?.cik;
    const citation = release && sources.find(source => source.url === release.url && source.publishedAt === release.publishedAt);
    const archive = release?.url.match(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/(\d{1,10})\/\d{18}\/[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.html?$/);
    if (!release || !citation || !issuerCik || !/^\d{10}$/.test(issuerCik) || Number(issuerCik) === 0 || !archive || Number(archive[1]) !== Number(issuerCik)
        || release.url.includes("..") || !validUtcInstant(release.publishedAt) || !validUtcInstant(noticeAt) || !Number.isFinite(utcDate(release.periodEnd))
        || dossier !== noticeTime || dossier > asOf || dossier < utcDate(release.periodEnd)
        || asOf - utcDate(release.periodEnd) > 145 * day || (latest && latest.periodEnd > release.periodEnd)
        || utcDate(earnings?.latestPublishedReportEnd ?? "") > utcDate(release.periodEnd)) return null;
    return renderForwardRevenueOutlook(release);
  }
  if (release && Number.isFinite(dossier) && dossier <= asOf && dossier >= utcDate(release.periodEnd) &&
      (!latest || latest.periodEnd <= release.periodEnd)) {
    const answer = renderEarningsRelease(release, identity, /\brisks?\b/i.test(question), new Set(sources.map(source => source.url)));
    if (answer) return answer;
    if (!latest || latest.periodEnd !== release.periodEnd) return null;
  }
  if (!release && earnings?.latestNoticeAt && Number.isFinite(noticeTime) && noticeTime <= asOf &&
      (!latest || utcDate(latest.filedAt) < Math.floor(noticeTime / day) * day)) return null;
  if (!latest || latest.form !== "10-Q" || asOf - utcDate(latest.periodEnd) > 125 * day) return null;

  const concentration = sources.slice(0, 8).map(source => directCustomerConcentration(source, latest, asOf)).find(value => value !== null);
  if (identity) {
    if (!concentration) return null;
    const shares = concentration.values.map(value => percent.format(value / 100)).join(", ");
    return { text: `The disclosure gives the direct-customer shares of revenue (${shares}), but does not name them in that passage. I couldn’t verify their identities from the evidence here.`, sourceUrls: [concentration.url] };
  }

  const line = `The most recent quarter I could verify ended ${dateLabel.format(utcDate(latest.periodEnd))}. The company reported ${money.format(latest.value)} in revenue.`;
  const prior = revenue.find(item => item.periodEnd < latest.periodEnd && item.form === "10-Q" && item.sourceUrl === latest.sourceUrl);
  const daysBetween = prior ? (utcDate(latest.periodEnd) - utcDate(prior.periodEnd)) / day : NaN;
  const delta = prior ? (latest.value - prior.value) / prior.value : NaN;
  const comparison = prior && daysBetween >= 75 && daysBetween <= 108 && Number.isFinite(delta)
    ? Math.abs(delta) < 0.0005 ? " Revenue was roughly flat from the prior quarter." : ` That was ${percent.format(Math.abs(delta))} ${delta > 0 ? "higher" : "lower"} than the prior quarter.`
    : "";
  if (concentration && /\brisks?\b/i.test(question)) {
    const buyers = concentration.count === 1 ? "One direct customer" : `${concentration.count} direct customers`;
    const risk = `${buyers} accounted for about ${percent.format(concentration.total / 100)} of reported sales. If a large customer cuts orders, growth could slow. I couldn’t verify what drove the overall result or how the share price reacted from this evidence alone.`;
    return { text: line + comparison + " " + risk, sourceUrls: [latest.sourceUrl, concentration.url] };
  }
  const limitation = "I couldn’t verify what drove the result, how the share price reacted, or which risks could change the outlook from these figures alone.";
  return { text: line + comparison + " " + limitation, sourceUrls: [latest.sourceUrl] };
}
