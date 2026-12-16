import type { FlowEvidence } from "./agent-flow-sources";

type Filing = { form: string; reportDate: string; publishedAt: string; url: string };
const day = 86_400_000;

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function selectResearchFiling(cik: string, input: unknown, asOf: number, question: string): Filing | null {
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !Number.isFinite(asOf) ||
      !/\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|filings?|10-[QK]|guidance|outlook)\b/i.test(question) ||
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
    if ((kind !== "10-Q" && kind !== "10-K") || (/\b10-Q\b/i.test(question) && kind !== "10-Q") || (/\b(?:10-K|annual)\b/i.test(question) && kind !== "10-K") ||
        !validDate(date) || !validDate(filed) ||
        typeof accepted !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(accepted) ||
        !Number.isFinite(Date.parse(accepted)) || Date.parse(accepted) > asOf || date > filed || Date.parse(date) > Date.parse(accepted) ||
        asOf - Date.parse(date) > (kind === "10-K" ? 400 : 160) * day ||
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
  const plain = html.replace(/<(script|style|ix:header|ix:hidden|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160|#xA0);/gi, " ")
    .replace(/&(?:amp|#38);/gi, "&")
    .replace(/&(?:rsquo|#8217|apos|#39);/gi, "'")
    .replace(/(\d)\s+%/g, "$1%")
    .replace(/\s+/g, " ").trim();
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

async function boundedText(url: string, signal: AbortSignal, byteLimit: number, accept: string): Promise<string | null> {
  const headers = { "User-Agent": process.env.SEC_USER_AGENT || "Tidelight contact research@tidelight.app", Accept: accept };
  const response = await fetch(url, { headers, redirect: "error", signal, next: { revalidate: 3600 } });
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
  if (!/^\d{10}$/.test(cik) || Number(cik) === 0 || !/\b(?:earnings|quarter(?:ly)?|sales|revenue|risks?|customers?|filings?|10-[QK]|guidance|outlook)\b/i.test(question)) return null;
  const signal = AbortSignal.timeout(7_000);
  try {
    const index = await boundedText(`https://data.sec.gov/submissions/CIK${cik}.json`, signal, 1_200_000, "application/json");
    if (!index) return null;
    const filing = selectResearchFiling(cik, JSON.parse(index), typeof asOf === "number" ? asOf : Date.parse(asOf), question);
    if (!filing) return null;
    const html = await boundedText(filing.url, signal, 2_750_000, "text/html");
    if (!html) return null;
    const excerpt = summarizeFilingExcerpt(html);
    return excerpt ? { title: `SEC ${filing.form} for the period ended ${filing.reportDate}`, url: filing.url, publisher: "SEC EDGAR", publishedAt: filing.publishedAt, via: "Official source", snippet: `Selected excerpts from the issuer's SEC filing, not the complete filing: ${excerpt}` } : null;
  } catch { return null; }
}
