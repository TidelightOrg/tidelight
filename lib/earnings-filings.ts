export const EARNINGS_COMPANIES = [
  { ticker: "NVDA", cik: "0001045810", name: "NVIDIA", focus: "Data Center demand and gross margin" },
  { ticker: "AAPL", cik: "0000320193", name: "Apple", focus: "iPhone and Services revenue" },
  { ticker: "MSFT", cik: "0000789019", name: "Microsoft", focus: "Azure growth and capital expenditure" },
  { ticker: "AMZN", cik: "0001018724", name: "Amazon", focus: "AWS growth and operating income" },
  { ticker: "TSLA", cik: "0001318605", name: "Tesla", focus: "Automotive margin and cash flow" },
] as const;

export type EarningsCompany = (typeof EARNINGS_COMPANIES)[number];
export type EarningsFiling = { accession: string; ticker: EarningsCompany["ticker"]; filed_at: string; accepted_at: string };
const accessionPattern = /^\d{10}-\d{2}-\d{6}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const acceptedPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export function earningsCompany(ticker: string) {
  return EARNINGS_COMPANIES.find(company => company.ticker === ticker);
}

export function earningsFilingLink(company: EarningsCompany, accession: string) {
  if (!accessionPattern.test(accession)) return null;
  return `https://www.sec.gov/Archives/edgar/data/${Number(company.cik)}/${accession.replaceAll("-", "")}/${accession}-index.htm`;
}

export function parseEarningsFilings(payload: unknown, company: EarningsCompany, now: Date): EarningsFiling[] {
  if (!payload || typeof payload !== "object") throw new Error("invalid_sec_submissions");
  const { cik, filings } = payload as { cik?: unknown; filings?: { recent?: unknown } };
  if ((typeof cik !== "number" && (typeof cik !== "string" || !/^\d{1,10}$/.test(cik))) || Number(cik) !== Number(company.cik)) throw new Error("unexpected_sec_issuer");
  const recent = filings?.recent;
  if (!recent || typeof recent !== "object") throw new Error("missing_sec_filings");
  const { accessionNumber, form, items, filingDate, acceptanceDateTime } = recent as Record<string, unknown>;
  if (!Array.isArray(accessionNumber) || !Array.isArray(form) || !Array.isArray(items) || !Array.isArray(filingDate) || !Array.isArray(acceptanceDateTime) ||
      [form, items, filingDate, acceptanceDateTime].some(column => column.length !== accessionNumber.length)) throw new Error("invalid_sec_filings");
  const results = new Map<string, EarningsFiling>();
  for (let i = 0; i < accessionNumber.length; i++) {
    const accession = accessionNumber[i], fileDate = filingDate[i], accepted = acceptanceDateTime[i], filingItems = items[i];
    if (form[i] !== "8-K" || typeof filingItems !== "string" || !filingItems.split(",").some(item => item.trim() === "2.02")) continue;
    if (typeof accession !== "string" || !accessionPattern.test(accession) || typeof fileDate !== "string" || !datePattern.test(fileDate) ||
        typeof accepted !== "string" || !acceptedPattern.test(accepted)) continue;
    const filedDate = new Date(fileDate + "T00:00:00Z"), acceptedMs = Date.parse(accepted);
    if (!Number.isFinite(filedDate.getTime()) || filedDate.toISOString().slice(0, 10) !== fileDate || !Number.isFinite(acceptedMs) || acceptedMs > now.getTime()) continue;
    results.set(accession, { accession, ticker: company.ticker, filed_at: fileDate, accepted_at: new Date(acceptedMs).toISOString() });
  }
  return [...results.values()].sort((a, b) => b.accepted_at.localeCompare(a.accepted_at)).slice(0, 3);
}

export async function fetchEarningsFilings(company: EarningsCompany, now = new Date(), fetcher = fetch) {
  const response = await fetcher(`https://data.sec.gov/submissions/CIK${company.cik}.json`, {
    headers: { "User-Agent": "Tidelight Research info@tidelight.app", Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("sec_submissions_unavailable");
  return parseEarningsFilings(await response.json(), company, now);
}
