export const issuerDomains: Record<string, string> = {
  AAPL: "apple.com",
  AMZN: "aboutamazon.com",
  MSFT: "microsoft.com",
  NVDA: "nvidia.com",
  TSLA: "tesla.com",
};

const publisherHosts = new Set([
  "apnews.com", "www.apnews.com",
  "bbc.com", "www.bbc.com",
  "bloomberg.com", "www.bloomberg.com",
  "cnbc.com", "www.cnbc.com",
  "finance.yahoo.com",
  "nytimes.com", "www.nytimes.com",
  "reuters.com", "www.reuters.com",
  "wsj.com", "www.wsj.com",
]);

export const secHosts = new Set(["sec.gov", "www.sec.gov"]);
export const governmentHosts = new Set(["federalreserve.gov", "www.federalreserve.gov", "bls.gov", "www.bls.gov"]);

export function hostIsWithin(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

export function validatePublicSourceUrl(value: string, company: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return null;
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const ticker = company.toUpperCase();
  const issuerDomain = issuerDomains[ticker];
  const allowed = publisherHosts.has(hostname) || secHosts.has(hostname) || governmentHosts.has(hostname) || Boolean(issuerDomain && hostIsWithin(hostname, issuerDomain));
  if (!allowed) return null;
  url.hostname = hostname;
  url.hash = "";
  return url;
}
