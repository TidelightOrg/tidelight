type ResearchFact = {
  id: string;
  label: string;
  value: number;
  unit: string;
  periodEnd: string;
  filedAt: string;
  form: string;
  sourceUrl: string;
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

export function filingAnswer(question: string, facts: readonly ResearchFact[], asOf = Date.now()): { text: string; sourceUrls: string[] } | null {
  if (!Number.isFinite(asOf) || !/\b(?:latest|last|recent|most recent)\b/i.test(question) ||
      !/\b(?:earnings|quarterly results)\b/i.test(question) ||
      /\b(?:20\d{2}|Q[1-4]|annual|fiscal year|10-K|year[- ]over[- ]year|stock price|share price|price reaction|market reaction|EPS|guidance only)\b/i.test(question)) return null;
  const revenue = facts.filter(fact =>
    /^(?:10-Q|10-K)$/.test(fact.form) && fact.id === `${fact.form}:${fact.periodEnd}:revenue`
    && fact.unit === "USD" && Number.isFinite(fact.value) && fact.value > 0
    && isEdgarCompanyFacts(fact.sourceUrl) && utcDate(fact.periodEnd) <= utcDate(fact.filedAt)
    && utcDate(fact.filedAt) < Math.floor(asOf / day) * day
  ).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.filedAt.localeCompare(a.filedAt));
  const latest = revenue[0];
  if (!latest || latest.form !== "10-Q" || asOf - utcDate(latest.periodEnd) > 125 * day) return null;

  const line = `The most recent quarter I could verify ended ${dateLabel.format(utcDate(latest.periodEnd))}. The company reported ${money.format(latest.value)} in revenue.`;
  const prior = revenue.find(item => item.periodEnd < latest.periodEnd && item.form === "10-Q" && item.sourceUrl === latest.sourceUrl);
  const daysBetween = prior ? (utcDate(latest.periodEnd) - utcDate(prior.periodEnd)) / day : NaN;
  const delta = prior ? (latest.value - prior.value) / prior.value : NaN;
  const comparison = prior && daysBetween >= 75 && daysBetween <= 108 && Number.isFinite(delta)
    ? Math.abs(delta) < 0.0005 ? " Revenue was roughly flat from the prior quarter." : ` That was ${percent.format(Math.abs(delta))} ${delta > 0 ? "higher" : "lower"} than the prior quarter.`
    : "";
  const limitation = "I couldn’t verify what drove the result, how the share price reacted, or which risks could change the outlook from these figures alone.";
  return { text: line + comparison + " " + limitation, sourceUrls: [latest.sourceUrl] };
}
