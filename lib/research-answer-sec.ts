import { secIdentityFromSubmissions, secUniqueTickerCik } from "./sec-issuer-identity.ts";
import { parseEarningsRelease, publicFilingText, type EarningsRelease } from "./research-earnings-release.ts";
import type { FlowEvidence } from "./agent-flow-sources";
import { filingAnswer, filingAnswerLimitation, type FilingIssuer, type ResearchFact } from "./research-answer-filing.ts";

type Filing = { form: string; reportDate: string; publishedAt: string; url: string };
const day = 86_400_000;

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function selectResearchFiling(cik: string, input: unknown, asOf: number, question: string, includeAmendments = false): Filing | null {
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !Number.isFinite(asOf) ||
      !/\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|filings?|10-[QK]|guidance|outlook|forecast)\b/i.test(question) ||
      /\b(?:Q[1-4]|FY|annual only|as of|last year|prior year|historical|20\d{2})\b/i.test(question)) return null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { filings, cik: returnedCik } = input as { filings?: { recent?: unknown }; cik?: unknown };
  if (String(returnedCik).replace(/^0+/, "") !== String(Number(cik))) return null;
  const recent = filings?.recent;
  if (!recent || typeof recent !== "object") return null;
  const { form, reportDate, filingDate, acceptanceDateTime, accessionNumber, primaryDocument } = recent as Record<string, unknown>;
  if (!Array.isArray(form) || !Array.isArray(reportDate) || !Array.isArray(filingDate) || !Array.isArray(acceptanceDateTime) || !Array.isArray(accessionNumber) || !Array.isArray(primaryDocument)) return null;
  const matches: Filing[] = [];
  for (let i = 0; i < Math.min(form.length, 150); i++) {
    const kind = form[i], date = reportDate[i], filed = filingDate[i], accepted = acceptanceDateTime[i], accession = accessionNumber[i], doc = primaryDocument[i];
    if ((kind !== "10-Q" && kind !== "10-K" && !(includeAmendments && (kind === "10-Q/A" || kind === "10-K/A"))) || (/\b10-Q\b/i.test(question) && kind !== "10-Q") || (/\b(?:10-K|annual)\b/i.test(question) && kind !== "10-K") ||
        !validDate(date) || !validDate(filed) ||
        typeof accepted !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(accepted) ||
        !Number.isFinite(Date.parse(accepted)) || Date.parse(accepted) > asOf || date > filed || Date.parse(date) > Date.parse(accepted) ||
        asOf - Date.parse(date) > (kind.startsWith("10-K") ? 400 : 160) * day ||
        typeof accession !== "string" || !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
        typeof doc !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,115}\.html?$/i.test(doc) || doc.includes("..")) continue;
    matches.push({ form: kind, reportDate: date, publishedAt: accepted, url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}/${doc}` });
  }
  return matches.sort((a, b) => b.reportDate.localeCompare(a.reportDate) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0] ?? null;
}

const CONTEXTS = [
  /(?:for the (?:first|second|third|fourth) quarter of fiscal year 20\d{2}|for the (?:three months|quarter) ended [A-Za-z]+ \d{1,2}, 20\d{2}),?\s+(?:one|two|three|four|five) direct customers?\s+(?:represented|accounted for)\s+[^.?!]{0,130}(?:of (?:our |total |net )?revenue)/gi,
  /(?:direct customers?|customers?)[^.?!]{0,230}(?:of (?:our |total |net )?revenue|sales|accounted for)/gi,
  /(?:customer concentration|concentration of (?:credit|revenue|sales|customers?))/gi,
  /(?:slowdown|constrain(?:ed|ts)?|delay(?:ed|s)?|risk|shortages?)[^.?!]{0,160}(?:financing|power|data centers?|supply|capacity|demand)/gi,
  /(?:capital|financing|power|data centers?|export controls?)[^.?!]{0,160}(?:constrain(?:ed|ts)?|delay(?:ed|s)?|risk|shortages?|fund(?:ing)?)/gi,
];

export function summarizeFilingExcerpt(html: string): string {
  const plain = publicFilingText(html);
  const selected: string[] = [];
  const used: number[] = [];
  for (const template of CONTEXTS) {
    const pattern = new RegExp(template.source, template.flags);
    for (const match of plain.matchAll(pattern)) {
      const index = match.index;
      if (used.some(previous => Math.abs(previous - index) < 185)) continue;
      const start = Math.max(0, index - 105);
      const end = Math.min(plain.length, index + match[0].length + 140);
      let words = plain.slice(start, end);
      if (start > 0) words = words.replace(/^\S+\s/, "");
      if (end < plain.length) words = words.replace(/\s\S+$/, "");
      words = words.trim();
      if (words.length < 100) continue;
      selected.push(words);
      used.push(index);
      break;
    }
  }
  return selected.join(" […] ").slice(0, 1_850);
}

async function boundedText(url: string, signal: AbortSignal, byteLimit: number, accept: string, revalidate: number | null = 3600): Promise<string | null> {
  const headers = { "User-Agent": process.env.SEC_USER_AGENT || "Tidelight contact research@tidelight.app", Accept: accept };
  const response = await fetch(url, { headers, redirect: "error", signal, ...(revalidate === null ? { cache: "no-store" as const } : { next: { revalidate } }) });
  if (!response.ok || !response.body) return null;
  if (Number(response.headers.get("content-length") || 0) > byteLimit) {
    await response.body.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > byteLimit) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

export async function getResearchFilingEvidence(cik: string, asOf: string | number, question: string): Promise<FlowEvidence | null> {
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !/\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|filings?|10-[QK]|guidance|outlook|forecast)\b/i.test(question)) return null;
  const signal = AbortSignal.timeout(7_000);
  try {
    const index = await boundedText(`https://data.sec.gov/submissions/CIK${cik}.json`, signal, 1_200_000, "application/json");
    if (!index) return null;
    const filing = selectResearchFiling(cik, JSON.parse(index), typeof asOf === "number" ? asOf : Date.parse(asOf), question);
    if (!filing) return null;
    return await fetchFilingEvidence(filing, signal);
  } catch { return null; }
}

type EarningsNotice = { form: "8-K" | "8-K/A"; cik: string; accession: string; archive: string; indexUrl: string; publishedAt: string; conflicting?: true };
type EarningsExhibits = { press: string; comment?: string; supplement?: string };
export type IssuerEarningsEvidence = { sources: FlowEvidence[]; release: EarningsRelease | null; latestNoticeAt: string | null; latestPublishedReportEnd?: string; latestPublishedReportAt?: string };

const earningsQuestion = /\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|guidance|outlook|forecast)\b/i;
const historicalQuestion = /\b(?:Q[1-4]|FY|annual only|as of|last year|prior year|historical|20\d{2}|10-[QK])\b/i;
const exactTradeDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const exhibitFile = /^[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.html?$/i;

export function selectEarningsNotice(cik: string, input: unknown, asOf: number): EarningsNotice | null {
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !Number.isFinite(asOf) || !input || typeof input !== "object") return null;
  const data = input as { cik?: unknown; filings?: { recent?: Record<string, unknown> } };
  if (String(data.cik).replace(/^0+/, "") !== String(Number(cik))) return null;
  const recent = data.filings?.recent;
  if (!recent || typeof recent !== "object") return null;
  const { form, reportDate, acceptanceDateTime, accessionNumber, items } = recent;
  if (!Array.isArray(form) || !Array.isArray(reportDate) || !Array.isArray(acceptanceDateTime) || !Array.isArray(accessionNumber) || !Array.isArray(items)) return null;
  const candidates: EarningsNotice[] = [];
  for (let i = 0; i < Math.min(form.length, 150); i++) {
    const kind = form[i], date = reportDate[i], publishedAt = acceptanceDateTime[i], accession = accessionNumber[i], item = items[i];
    if ((kind !== "8-K" && kind !== "8-K/A") || typeof item !== "string" || !item.split(/[;,]/).some(atom => atom.trim() === "2.02") ||
        !validDate(date) || typeof publishedAt !== "string" || !exactTradeDate.test(publishedAt) ||
        typeof accession !== "string" || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) continue;
    const accepted = Date.parse(publishedAt);
    if (!Number.isFinite(accepted) || new Date(accepted).toISOString().slice(0, 19) !== publishedAt.slice(0, 19) ||
        accepted > asOf || accepted < Date.parse(date) || asOf - accepted > 140 * day) continue;
    const archive = "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accession.replaceAll("-", "") + "/";
    candidates.push({ form: kind, cik, accession, archive, indexUrl: archive + accession + "-index.htm", publishedAt });
  }
  candidates.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || Number(b.form === "8-K/A") - Number(a.form === "8-K/A"));
  const latest = candidates[0];
  if (!latest) return null;
  const conflicting = candidates.some(row => row.form === latest.form && row.accession !== latest.accession &&
    Date.parse(row.publishedAt) === Date.parse(latest.publishedAt));
  return conflicting ? { ...latest, conflicting: true } : latest;
}

export function selectEarningsExhibits(html: string, notice: EarningsNotice): EarningsExhibits | null {
  const text = publicFilingText(html).slice(0, 32_000);
  if (!text.includes("SEC Accession No. " + notice.accession) || !/\bItem 2\.02:\s*Results of Operations and Financial Condition\b/i.test(text)) return null;
  const filers = new Set([...text.matchAll(/\bCIK\s*:\s*(\d{1,10})\b/g)].map(match => Number(match[1])));
  if (filers.size !== 1 || !filers.has(Number(notice.cik))) return null;
  const exhibitMap = new Map<string, string>();
  const types = new Map([["EX-99.1", "press"], ["EX-99.2", "comment"], ["EX-99.3", "supplement"]]);
  const pathPrefix = new URL(notice.archive).pathname;
  for (const row of html.matchAll(/<tr\b[^>]{0,400}>([\s\S]{0,8000}?)<\/tr\s*>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]{0,400}>([\s\S]{0,4000}?)<\/td\s*>/gi)];
    if (cells.length !== 5) continue;
    const type = types.get(publicFilingText(cells[3][1]).toUpperCase());
    if (!type) continue;
    const href = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i.exec(cells[2][1])?.[1];
    const file = href?.startsWith(pathPrefix) ? href.slice(pathPrefix.length) : href;
    if (!file || !exhibitFile.test(file) || file.includes("..")) continue;
    if (exhibitMap.has(type)) return null;
    exhibitMap.set(type, notice.archive + file);
  }
  const press = exhibitMap.get("press");
  if (!press) return null;
  const comment = exhibitMap.get("comment");
  const supplement = exhibitMap.get("supplement");
  return { press, ...(comment ? { comment } : {}), ...(supplement ? { supplement } : {}) };
}

async function fetchFilingEvidence(filing: Filing, signal: AbortSignal): Promise<FlowEvidence | null> {
  const html = await boundedText(filing.url, signal, 2_750_000, "text/html");
  if (!html) return null;
  const excerpt = summarizeFilingExcerpt(html);
  return excerpt ? { title: "SEC " + filing.form + " for the period ended " + filing.reportDate, url: filing.url, publisher: "SEC EDGAR", publishedAt: filing.publishedAt, via: "Official source", snippet: "Selected excerpts from the issuer's SEC filing, not the complete filing: " + excerpt } : null;
}

type FilingPresentation = { question: string; issuer: FilingIssuer; facts: readonly ResearchFact[]; allowGuidance: boolean | Promise<boolean> };

export async function getIssuerEarningsEvidence(cik: string, asOf: string | number, question: string, presentation?: FilingPresentation, upstreamSignal?: AbortSignal, pulse?: { submissions: unknown }): Promise<IssuerEarningsEvidence> {
  const none = { sources: [], release: null, latestNoticeAt: null };
  const timestamp = typeof asOf === "number" ? asOf : Date.parse(asOf);
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !Number.isFinite(timestamp) ||
      !/\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|filings?|10-[QK]|guidance|outlook|forecast)\b/i.test(question)) return none;

  const timeout = AbortSignal.timeout(6_500);
  const signal = upstreamSignal ? AbortSignal.any([timeout, upstreamSignal]) : timeout;
  try {
    const raw = pulse ? null : await boundedText("https://data.sec.gov/submissions/CIK" + cik + ".json", signal, 1_200_000, "application/json", 90);
    if (!pulse && !raw) return none;
    const data: unknown = pulse?.submissions ?? JSON.parse(raw ?? "null");
    const filing = selectResearchFiling(cik, data, timestamp, question, Boolean(pulse));
    const notice = earningsQuestion.test(question) && !historicalQuestion.test(question) ? selectEarningsNotice(cik, data, timestamp) : null;
    const fetchRelease = async (): Promise<IssuerEarningsEvidence> => {
      if (!notice) return none;
      const pending = { ...none, latestNoticeAt: notice.publishedAt };
      if (notice.conflicting) return pending;
      try {
        const index = await boundedText(notice.indexUrl, signal, 130_000, "text/html", pulse ? null : 3600);
        const urls = index ? selectEarningsExhibits(index, notice) : null;
        if (!urls) return pending;
        const fetchExhibit = (url?: string) => url ? boundedText(url, signal, 1_250_000, "text/html", pulse ? null : 3600).catch(() => null) : Promise.resolve(null);
        const includeComment = /\b(?:risks?|drivers?|what changed|guidance|outlook)\b/i.test(question);
        const includeSupplement = /\b(?:risks?|customers?|concentration)\b/i.test(question);
        const [press, comment, supplement] = await Promise.all([fetchExhibit(urls.press), fetchExhibit(includeComment ? urls.comment : undefined), fetchExhibit(includeSupplement ? urls.supplement : undefined)]);
        if (!press) return pending;
        const release = parseEarningsRelease({ html: press, url: urls.press, accepted: notice.publishedAt, asOf: timestamp,
          ...(comment && urls.comment ? { comment: { html: comment, url: urls.comment } } : {}),
          ...(supplement && urls.supplement ? { supplement: { html: supplement, url: urls.supplement } } : {}) });
        if (!release) return pending;
        const pressText = publicFilingText(press);
        const outlookAt = pressText.search(/\b(?:Business Outlook|Outlook)\b(?=.{0,130}\b(?:next|first|second|third|fourth)[- ]quarter\b)/i);
        const reportedExcerpt = pressText.slice(0, 1_270);
        const primary: FlowEvidence = {
          title: "SEC " + notice.form + " earnings release for the quarter ended " + release.periodEnd, url: urls.press, publisher: "SEC EDGAR",
          publishedAt: notice.publishedAt, via: "Official source", snippet: reportedExcerpt,
        };
        const displayQuestion = presentation?.question ?? question;
        const guidanceFocus = Boolean(filingAnswerLimitation(displayQuestion));
        const currentGuidance = guidanceFocus && release.outlook && presentation?.issuer.cik === cik && await presentation.allowGuidance
          ? filingAnswer(displayQuestion, presentation.facts, timestamp, [primary], {
            release, latestNoticeAt: notice.publishedAt, ...(filing ? { latestPublishedReportEnd: filing.reportDate } : {}),
          }, presentation.issuer)
          : null;
        const verifiedPassage = currentGuidance?.status === "answered" ? release.outlook?.evidenceExcerpt : undefined;
        const pressExcerpt = guidanceFocus
          ? (verifiedPassage ? verifiedPassage + " […] " : "") + reportedExcerpt
          : reportedExcerpt + (outlookAt >= 0 ? " […] " + pressText.slice(outlookAt, outlookAt + 560) : "");
        const sources: FlowEvidence[] = [{ ...primary, snippet: pressExcerpt }];
        if (comment && urls.comment && (release.financing || release.segment?.url === urls.comment)) {
          const text = publicFilingText(comment);
          const driver = text.search(/\brevenue for the (?:first|second|third|fourth) quarter\b/i);
          const financing = text.search(/\bcommitments (?:take effect only if|are contingent upon)\b/i);
          const first = text.slice(Math.max(0, driver - 30), Math.max(0, driver - 30) + 625);
          const risk = financing >= 0 ? text.slice(financing, financing + 380) : "";
          sources.push({ title: "SEC " + notice.form + " earnings commentary for the quarter ended " + release.periodEnd, url: urls.comment, publisher: "SEC EDGAR", publishedAt: notice.publishedAt, via: "Official source", snippet: first + (risk ? " […] " + risk : "") });
        }
        if (supplement && urls.supplement && release.concentration) sources.push({
          title: "SEC " + notice.form + " customer concentration for the quarter ended " + release.periodEnd, url: urls.supplement, publisher: "SEC EDGAR",
          publishedAt: notice.publishedAt, via: "Official source", snippet: summarizeFilingExcerpt(supplement) || "Direct customer shares of reported revenue: " + release.concentration.values.map(value => value + "%").join(", ") + ".",
        });
        return { sources, release, latestNoticeAt: notice.publishedAt };
      } catch { return pending; }
    };
    const [legacy, earnings] = await Promise.all([filing && !pulse ? fetchFilingEvidence(filing, signal).catch(() => null) : Promise.resolve(null), fetchRelease()]);
    return { ...earnings, sources: [...earnings.sources, ...(legacy ? [legacy] : [])], ...(filing ? { latestPublishedReportEnd: filing.reportDate, ...(pulse ? { latestPublishedReportAt: filing.publishedAt } : {}) } : {}) };
  } catch { return none; }
}

const pulseQuestion = "What did the company report in its latest earnings?";
const pulseIndexTtl = 21_600_000;
let pulseIndex: { value: unknown; expires: number } | null = null;
let pulseIndexPending: Promise<unknown> | null = null;

async function getPulseIndex() {
  if (pulseIndex && Date.now() < pulseIndex.expires) return pulseIndex.value;
  if (pulseIndexPending) return pulseIndexPending;
  pulseIndexPending = (async () => {
    const raw = await boundedText("https://www.sec.gov/files/company_tickers.json", AbortSignal.timeout(2_500), 2_000_000, "application/json", null);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !Object.values(value).length || Array.isArray(value)) return null;
    pulseIndex = { value, expires: Date.now() + pulseIndexTtl };
    return value;
  })().catch(() => null).finally(() => { pulseIndexPending = null; });
  return pulseIndexPending;
}

export async function getTokenPulseSecEvidence(ticker: string, asOf: number, signal: AbortSignal) {
  if (!/^[A-Z]{1,6}$/.test(ticker) || !Number.isFinite(asOf) || signal.aborted) return null;
  try {
    const index = await getPulseIndex();
    if (!index || signal.aborted) return null;
    const cik = secUniqueTickerCik(index, ticker);
    const raw = await boundedText(`https://data.sec.gov/submissions/CIK${cik}.json`, signal, 1_200_000, "application/json", null);
    if (!raw || signal.aborted) return null;
    const submissions: unknown = JSON.parse(raw);
    const issuer = secIdentityFromSubmissions(ticker, cik, submissions);
    const earnings = await getIssuerEarningsEvidence(cik, asOf, pulseQuestion, undefined, signal, { submissions });
    return signal.aborted ? null : { issuer, earnings };
  } catch { return null; }
}
