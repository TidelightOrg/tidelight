const SEC_WEB = "https://www.sec.gov";
type Submissions = { cik?: number | string; name: string; sic?: string; sicDescription?: string; exchanges?: string[]; addresses?: { business?: Record<string, string> }; formerNames?: Array<{ name: string; from: string; to: string }> };
type TickerIndex = Record<string, { cik_str: number | string; ticker: string; title: string }>;
export function normalizeSecCik(value: unknown): number | null {
  const raw = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : typeof value === "string" ? value : "";
  if (!/^\d{1,10}$/.test(raw)) return null;
  const cik = Number(raw);
  return Number.isSafeInteger(cik) && cik > 0 ? cik : null;
}

export class SecIssuerNotFoundError extends Error {
  constructor(ticker: string) {
    super(`No SEC registrant was found for ${ticker}.`);
    this.name = "SecIssuerNotFoundError";
  }
}

export type SecCompanyIdentity = {
  ticker: string;
  cik: string;
  companyName: string;
  exchange: string | null;
  exchanges: string[];
  exchangeRecordCount: number;
  issuerRecordMatchCount: 1;
  issuerIdentityVerified: true;
  sourceUrl: string;
  retrievedAt: string;
};

export function secUniqueTickerCik(index: unknown, normalized: string): string {
  if (!index || typeof index !== "object" || Array.isArray(index)) throw new Error("Malformed SEC ticker index");
  const matches = Object.values(index as TickerIndex).filter((item) => typeof item?.ticker === "string" && item.ticker.toUpperCase() === normalized);
  if (!matches.length) throw new SecIssuerNotFoundError(normalized);
  if (matches.length !== 1) throw new Error(`SEC returned ${matches.length} registrant records for ${normalized}; issuer identity is ambiguous.`);
  const matchCik = normalizeSecCik(matches[0].cik_str);
  if (matchCik === null) throw new Error(`SEC returned an invalid registrant CIK for ${normalized}.`);
  return String(matchCik).padStart(10, "0");
}

export function secIdentityFromSubmissions(normalized: string, cik: string, data: unknown): SecCompanyIdentity {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Malformed SEC submissions");
  const submissions = data as Submissions;
  const matchCik = Number(cik);
  if (!/^\d{10}$/.test(cik) || normalizeSecCik(submissions.cik) !== matchCik || typeof submissions.name !== "string" || !submissions.name.trim()) {
    throw new Error(`SEC ticker and submissions records did not resolve to one issuer for ${normalized}.`);
  }
  const rawExchanges = submissions.exchanges ?? [];
  if (!Array.isArray(rawExchanges) || rawExchanges.some((item) => typeof item !== "string")) throw new Error(`SEC returned malformed exchange records for ${normalized}.`);
  const exchanges = rawExchanges;
  const distinctExchanges = [...new Set(exchanges)];
  return {
    ticker: normalized,
    cik,
    companyName: submissions.name,
    exchange: distinctExchanges.length === 1 ? distinctExchanges[0] : null,
    exchanges,
    exchangeRecordCount: exchanges.length,
    issuerRecordMatchCount: 1,
    issuerIdentityVerified: true,
    sourceUrl: `${SEC_WEB}/edgar/browse/?CIK=${matchCik}`,
    retrievedAt: new Date().toISOString(),
  };
}
