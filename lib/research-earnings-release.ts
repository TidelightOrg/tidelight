export type EarningsComparison = { value: number; direction: "up" | "down" | "flat" };
type SourceAmount = { value: number; qoq?: EarningsComparison; yoy?: EarningsComparison };
type MoneyLiteral = { number: string; unit: string };
type RevenueCandidate = { amount: SourceAmount; literal?: MoneyLiteral };
type FiscalQuarter = { quarter: number; year: number };
type ReportingPeriod = { periodEnd: string; fiscal: FiscalQuarter | null };
type ForwardRevenueOutlook = {
  period: FiscalQuarter | null;
  approximate?: boolean;
  extraWeek: boolean;
  excludesChinaCompute: boolean;
  evidenceExcerpt: string;
} & ({ estimate: number; band?: number; amountBand?: number } | { low: number; high: number });
export type EarningsRelease = ReportingPeriod & {
  publishedAt: string; url: string; revenue: SourceAmount;
  segment?: { name: string; results: SourceAmount; url: string };
  outlook?: ForwardRevenueOutlook;
  concentration?: { values: number[]; url: string };
  financing?: { url: string };
};

const day = 86_400_000;
const maxFilingLag = 125 * day;
const dateLabel = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const ordinals = ["first", "second", "third", "fourth"];
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = "(" + months.join("|") + ")\\s+(\\d{1,2}),?\\s+(20\\d{2})";
const moneyPattern = "\\$\\s*([\\d,]+(?:\\.\\d+)?)\\s*(billion|million)";
const percentPattern = "(\\d{1,4}(?:\\.\\d+)?)(?:%|\\s+percent\\b)";
const fiscalPattern = /\b(first|second|third|fourth) quarter(?: of)?(?: fiscal(?: year)?)?\s+(20\d{2})\b/i;
const reverseFiscalPattern = /\bfiscal(?: year)?\s+(20\d{2})\s+(first|second|third|fourth) quarter\b/i;

export function publicFilingText(html: string, keepParagraphs = false) {
  const visible = html.replace(/<(script|style|ix:header|ix:hidden|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ").replace(/␞/g, " ");
  const paragraphs = keepParagraphs
    ? visible.replace(/<(?:(?:p|div)\b[^>]*|\/(?:p|div|h[1-6])\s*)>/gi, " ␞ ")
    : visible;
  return paragraphs.replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160|#xA0);/gi, " ")
    .replace(/&(?:amp|#38);/gi, "&")
    .replace(/&(?:#47|#x2f);/gi, "/")
    .replace(/&(?:bull|#8226|#x2022);/gi, " • ")
    .replace(/&(?:rsquo|#8217|apos|#39);/gi, "'")
    .replace(/&(?:ldquo|rdquo|quot|#8220|#8221);/gi, '"')
    .replace(/’/g, "'").replace(/(\d)\s+%/g, "$1%")
    .replace(/\s+/g, " ").trim();
}

function toDate(month: string, dayText: string, year: string) {
  const monthIndex = months.findIndex(value => value.toLowerCase() === month.toLowerCase());
  if (monthIndex < 0) return null;
  const expected = year + "-" + String(monthIndex + 1).padStart(2, "0") + "-" + dayText.padStart(2, "0");
  const value = Date.parse(expected);
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === expected ? expected : null;
}

function parsePeriod(text: string, allowStatements: boolean, releaseTime: number): ReportingPeriod | null {
  const first = text.slice(0, 8_000);
  const period = fiscalPattern.exec(first);
  const reverse = reverseFiscalPattern.exec(first);
  const fiscal = period && (!reverse || period.index <= reverse.index) ? { quarter: ordinals.indexOf(period[1].toLowerCase()) + 1, year: Number(period[2]) }
    : reverse ? { quarter: ordinals.indexOf(reverse[2].toLowerCase()) + 1, year: Number(reverse[1]) } : null;
  const ordinal = fiscal ? ordinals[fiscal.quarter - 1] : null;
  const explicit = [...first.matchAll(new RegExp("\\b(?:(first|second|third|fourth) (?:fiscal )?)?(?:quarter|three months)"
    + "(?: of fiscal(?: year)? (20\\d{2}))? ended\\s+" + longDate, "gi"))]
    .map(match => ({ ordinal: match[1]?.toLowerCase(), year: match[2] ? Number(match[2]) : null, end: toDate(match[3], match[4], match[5]) }));
  const linked = fiscal && allowStatements ? [...first.matchAll(new RegExp("\\b" + ordinal + " quarter of fiscal(?: year)? " + fiscal.year +
    ", which ended\\s+" + longDate, "gi"))] : [];
  const current = explicit.filter(date => date.year === null
    ? !date.end || Date.parse(date.end) >= releaseTime - maxFilingLag
    : date.year === fiscal?.year);
  const general = current.find(date => !ordinal || !date.ordinal);
  const namedCurrent = current.filter(date => ordinal && date.ordinal === ordinal);
  const currentDates = new Set([
    ...namedCurrent.map(date => date.end),
    ...linked.map(date => toDate(date[1], date[2], date[3])),
    ...(linked.length && !namedCurrent.length && general ? [general.end] : []),
  ]);
  if (currentDates.size > 1) return null;
  const statement = !currentDates.size && !general && allowStatements
    ? new RegExp("\\bthree months ended\\s+" + longDate, "i").exec(text.slice(0, 34_000)) : null;
  const periodEnd = currentDates.size ? [...currentDates][0]
    : general ? general.end : statement ? toDate(statement[1], statement[2], statement[3]) : null;
  return periodEnd ? { periodEnd, fiscal } : null;
}

function parseUsd(value: string, unit: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)) return NaN;
  const parsed = Number(value.replaceAll(",", "")) * (/^(?:billion|b)$/i.test(unit) ? 1e9 : 1e6);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1e13 ? parsed : NaN;
}

function literalDollars(literal: MoneyLiteral) {
  if (literal.number.length > 32) return null;
  const [integer, decimals = ""] = literal.number.replaceAll(",", "").split(".");
  return { coefficient: BigInt(integer + decimals), exponent: (/^(?:billion|b)$/i.test(literal.unit) ? 9 : 6) - decimals.length };
}

function compatibleReportedRevenue(table: RevenueCandidate, prose: RevenueCandidate) {
  if (!table.literal || !prose.literal) return table.amount.value === prose.amount.value;
  const exact = literalDollars(table.literal), summary = literalDollars(prose.literal);
  if (!exact || !summary) return false;
  const shift = exact.exponent - summary.exponent;
  const ten = BigInt(10);
  if (shift >= 0) return exact.coefficient * ten ** BigInt(shift) === summary.coefficient;
  const divisor = ten ** BigInt(-shift), two = BigInt(2);
  return (two * exact.coefficient + divisor) / (two * divisor) === summary.coefficient;
}

function change(delta: number): EarningsComparison | undefined {
  return Number.isFinite(delta) && Math.abs(delta) <= 2_000
    ? { value: Math.abs(delta), direction: delta > 0 ? "up" : delta < 0 ? "down" : "flat" }
    : undefined;
}

function directional(value: string, direction: string) {
  return change(Number(value) * (direction.toLowerCase() === "down" ? -1 : 1));
}

const adjustedRevenueQualifier = /\b(?:(?:in|at) constant[- ]currency|on (?:an? )?(?:constant[- ]currency|adjusted|normalized|non-GAAP) basis|excluding (?:the |all )?(?:effects?|impact) of)\b/i;

const percentageToken = /\d+(?:\.\d+)?\s*(?:%|percent\b)/i;
const nextComparison = new RegExp("(?:,\\s*|\\b(?:and|or|but)\\s+)(?=(?:" + adjustedRevenueQualifier.source
  + "[\\s,;:\\-]+)?(?:up|down|increased|decreased|flat)\\b)", "i");

function comparisonClauses(text: string) {
  return text.replace(/\(([^)]{0,150})\)/g, (_full, inner: string) => {
    const adjustment = adjustedRevenueQualifier.exec(inner), rate = percentageToken.exec(inner);
    if (adjustment && !rate) return " " + inner + " ";
    if (adjustment && rate && adjustment.index < rate.index) return "; " + inner.replaceAll(";", ",") + "; ";
    return "; " + inner + "; ";
  }).split(";").flatMap(group => {
    const clauses: string[] = [];
    let leadingAdjustment = "";
    for (const part of group.split(nextComparison)) {
      const adjustment = adjustedRevenueQualifier.exec(part), rate = percentageToken.exec(part);
      if (adjustment && (!rate || adjustment.index < rate.index)) leadingAdjustment = adjustment[0] + " ";
      if (adjustment && !rate) {
        clauses.push(part);
      } else {
        clauses.push(leadingAdjustment && !adjustment ? leadingAdjustment + part : part);
      }
    }
    return clauses;
  });
}

const comparisonConnector = "(?:from|over|versus|relative to|compared (?:with|to)) (?:the )?";
const qoqBasis = "(?:" + comparisonConnector + "(?:prior|previous|preceding|last) quarter|sequentially|quarter[- ](?:over|on)[- ]quarter)";
const yoyBasis = "(?:" + comparisonConnector + "(?:a year (?:ago|earlier)|same quarter (?:a year earlier|last year))|year[- ](?:over|on)[- ]year)";
const statedRate = "(up|down)\\s+" + percentPattern + "\\s+";
const singleQoq = new RegExp("^" + statedRate + qoqBasis + "$", "i");
const singleYoy = new RegExp("^" + statedRate + yoyBasis + "$", "i");

function proseComparisons(text: string) {
  const qoq = new RegExp("\\b" + statedRate + qoqBasis + "\\b", "gi");
  const yoy = new RegExp("\\b" + statedRate + yoyBasis + "\\b", "gi");
  const reported = comparisonClauses(text).filter(clause => !adjustedRevenueQualifier.test(clause));
  const find = (pattern: RegExp) => {
    const values = reported.flatMap(clause => [...clause.matchAll(pattern)].map(match => directional(match[2], match[1])));
    const first = values[0];
    return first && values.every(item => item?.value === first.value && item.direction === first.direction) ? first : undefined;
  };
  return { qoq: find(qoq), yoy: find(yoy) };
}

function amountIsAdjusted(tail: string) {
  const [unqualifiedAmount] = comparisonClauses(tail)[0].split(/\b(?:up|down|increased|decreased)\s+\d/i);
  return adjustedRevenueQualifier.test(unqualifiedAmount);
}

function revenueTail(tail: string) {
  const labels = "(?:(?:(?:adjusted|diluted|basic|net) )*(?:earnings(?: per share)?|EPS)|(?:adjusted |net |gross |operating )?(?:income|profit|margin|loss)|"
    + "(?:operating |free )?cash flow|adjusted EBITDA|EBITDA|(?:operating |capital )?(?:expenses|expenditures)|"
    + "(?:data center|cloud|services|gaming|hardware|licen[cs]ing|advertising|software|subscription) revenue)";
  const transition = new RegExp("(?:[,;]\\s*|\\b(?:and|but|alongside|while|with|whereas)\\s+)"
    + "(?:(?:the (?:company|group)(?:['’]s)?|our|its)\\s+)?" + labels + "\\b(?=\\s*(?:[(:$]|\\b(?:of|at|was|were|is|reached|increased|decreased|rose|fell|up|down)\\b))", "i").exec(tail);
  const nextAmount = /(?:[$€£]\s*|\b(?:USD|EUR|GBP)\s+)\d|\b\d+(?:\.\d+)?\s+(?:cents?|pence|dollars?)\s+per (?:diluted |basic )?share\b/i.exec(tail);
  let end = Math.min(transition?.index ?? tail.length, nextAmount?.index ?? tail.length);
  for (const boundary of tail.matchAll(/,\s+|\b(?:and|but|alongside|while|with|whereas)\s+/gi)) {
    if (boundary.index >= end) break;
    if (/^with\b/i.test(boundary[0]) && /\bcompared\s+$/i.test(tail.slice(0, boundary.index))) continue;
    const rest = tail.slice(boundary.index + boundary[0].length).trimStart();
    if (/^(?:up|down|increased|decreased|flat|from|over|versus|relative to|compared)\b/i.test(rest)
      || /^\d+(?:\.\d+)?\s*(?:%|percent\b)/i.test(rest)
      || adjustedRevenueQualifier.exec(rest)?.index === 0) continue;
    end = boundary.index;
    break;
  }
  return tail.slice(0, end);
}

function datedCompanyRevenue(cut: string, period: ReportingPeriod): RevenueCandidate | null {
  const datedQuarter = "\\bquarter ended\\s+" + longDate;
  const standalone = new RegExp(datedQuarter
    + "[\\s␞]*[.!][\\s␞]+(?:The Company|The Group|We)\\s+(?:posted|reported|recorded) quarterly revenue (?:of|was)\\s+"
    + moneyPattern + "((?:[^.?!␞]|\\.(?=\\d)){0,140})", "gi");
  const datedStandalone = [...cut.matchAll(standalone)].find(match => toDate(match[1], match[2], match[3]) === period.periodEnd);
  if (datedStandalone) {
    const value = parseUsd(datedStandalone[4], datedStandalone[5]);
    const tail = revenueTail(datedStandalone[6]);
    if (Number.isFinite(value) && !amountIsAdjusted(tail)) return {
      amount: { value, ...proseComparisons(tail) }, literal: { number: datedStandalone[4], unit: datedStandalone[5] },
    };
  }
  const annualComparison = new RegExp(datedQuarter
    + ",?\\s+as compared to (?:the )?corresponding period (?:of|in) (?:the )?(?:last|prior|previous) fiscal year"
    + "\\s*:[\\s•·␞]*Revenue was\\s+" + moneyPattern
    + "\\s+and (increased|decreased)\\s+" + percentPattern + "((?:[^.!?•·␞]|\\.(?=\\d)){0,145})", "gi");
  const sameQuarterPriorYear = [...cut.matchAll(annualComparison)].find(match => toDate(match[1], match[2], match[3]) === period.periodEnd);
  if (!sameQuarterPriorYear) return null;
  const value = parseUsd(sameQuarterPriorYear[4], sameQuarterPriorYear[5]);
  const direction = sameQuarterPriorYear[6].toLowerCase() === "decreased" ? "down" : "up";
  const tail = revenueTail(sameQuarterPriorYear[8]).replace(/\b(?:increased|decreased)\s+(?=\d)/gi, word =>
    word.trim().toLowerCase() === "decreased" ? "down " : "up ",
  ).replace(/\band\s+(?=\d+(?:\.\d+)?\s*(?:%|percent\b))/gi, "and " + direction + " ");
  const comparisonText = direction + " " + sameQuarterPriorYear[7] + "%" + tail;
  const explicit = proseComparisons(comparisonText);
  const clauses = comparisonClauses(comparisonText).map(clause => clause.trim()).filter(Boolean);
  const reported = clauses.filter(clause => !adjustedRevenueQualifier.test(clause));
  const isBare = new RegExp("^" + direction + "\\s+" + percentPattern + "$", "i");
  const assumedAnnual = clauses[0] === reported[0] && isBare.test(reported[0]) ? directional(sameQuarterPriorYear[7], direction) : undefined;
  let yoy = explicit.yoy;
  if (assumedAnnual) {
    const coherent = reported.slice(1).every(clause => {
      if (singleQoq.test(clause)) return true;
      const annual = singleYoy.exec(clause);
      const independentlyStated = annual ? directional(annual[2], annual[1]) : undefined;
      return independentlyStated?.value === assumedAnnual.value && independentlyStated.direction === assumedAnnual.direction;
    });
    yoy = coherent ? assumedAnnual : undefined;
  }
  return Number.isFinite(value) ? {
    amount: { value, ...(explicit.qoq ? { qoq: explicit.qoq } : {}), ...(yoy ? { yoy } : {}) },
    literal: { number: sameQuarterPriorYear[4], unit: sameQuarterPriorYear[5] },
  } : null;
}

function consolidatedRevenueTable(cut: string, period: ReportingPeriod): SourceAmount | null {
  const monthsPattern = months.join("|");
  const amount = "([\\d,]+(?:\\.\\d+)?)";
  const input = new RegExp("\\btable (?:summarizes|presents) (?:our )?consolidated financial results for the quarters ended\\s+"
    + "(" + monthsPattern + ")\\s+(\\d{1,2}),?\\s+(20\\d{2})\\s+and\\s+(20\\d{2})"
    + "\\s*\\((in millions(?:, [^)]{1,120})?)\\)\\.?\\s+Quarter Ended\\s+"
    + "(" + monthsPattern + ")\\s+(\\d{1,2}),?\\s+(20\\d{2})\\s+(20\\d{2})\\s+"
    + "(?:Total )?Revenues?\\s+\\$\\s*" + amount + "\\s+\\$\\s*" + amount
    + "\\s+Change in revenues year over year\\s+[+-]?\\d{1,4}(?:\\.\\d+)?%\\s+([+-]?\\d{1,4}(?:\\.\\d+)?)%", "i").exec(cut);
  if (!input) return null;
  const [, month, day, previous, latest, units, columnMonth, columnDay, previousColumn, latestColumn, previousAmount, currentAmount, reportedDelta] = input;
  const accounting = /\b(?:non[ -–]GAAP|adjusted|normalized|pro[ -]forma|constant[- ]currency|excluding)\b/i;
  const prefix = cut.slice(Math.max(0, input.index - 95), input.index).split(/[.!?•·␞]/).at(-1) ?? "";
  if (accounting.test(units ?? "") || accounting.test(prefix)) return null;
  const tableDate = toDate(month, day, latest);
  if (tableDate !== period.periodEnd || toDate(columnMonth, columnDay, latestColumn) !== tableDate
      || Number(latest) - Number(previous) !== 1 || latest !== latestColumn || previous !== previousColumn) return null;
  const value = parseUsd(currentAmount, "million");
  const prior = parseUsd(previousAmount, "million");
  const delta = Number(reportedDelta);
  if (!Number.isFinite(value) || !Number.isFinite(prior) || Math.abs(delta - 100 * (value - prior) / prior) > 1) return null;
  const yoy = change(delta);
  return yoy ? { value, yoy } : null;
}

function directRevenueCandidates(period: ReportingPeriod, paragraphs: string): RevenueCandidate[] {
  const direct = new RegExp("(?:^|[.!?•·␞]\\s+|\\btoday (?:reported|posted)\\s+)(?:(?:the company|the group|we)\\s+(?:today\\s+)?(?:reported|posted|recorded)\\s+)?(?:total(?: company)?\\s+)?revenue for the (first|second|third|fourth) quarter"
    + "(?: of fiscal(?: year)? (20\\d{2}))? ended " + longDate + ",?\\s+(?:was|of)\\s+" + moneyPattern + "((?:[^.?!␞]|\\.(?=\\d)){0,175})", "gi");
  const releases = [...paragraphs.slice(0, 8_500).matchAll(direct)].filter(match =>
    toDate(match[3], match[4], match[5]) === period.periodEnd && (!period.fiscal ||
      (match[1].toLowerCase() === ordinals[period.fiscal.quarter - 1] && (!match[2] || Number(match[2]) === period.fiscal.year))));
  return releases.flatMap(release => {
    const value = parseUsd(release[6], release[7]);
    const tail = revenueTail(release[8]);
    return Number.isFinite(value) && !amountIsAdjusted(tail) ? [{
      amount: { value, ...proseComparisons(tail) }, literal: { number: release[6], unit: release[7] },
    }] : [];
  });
}

function readOtherRevenue(text: string, period: ReportingPeriod, paragraphs: string): RevenueCandidate | null {
  const cut = text.slice(0, 8_500);
  const corroborated = datedCompanyRevenue(paragraphs.slice(0, 8_500), period);
  if (corroborated) return corroborated;
  const consolidated = consolidatedRevenueTable(cut, period);
  if (consolidated) return { amount: consolidated };
  const table = /\bGAAP Quarterly Financial Results\s+Q([1-4])\s*'\s*(\d{2})\s+Q([1-4])\s*'\s*(\d{2})\s+Y\/Y\s+Q([1-4])\s*'\s*(\d{2})\s+Q\/Q\s+Revenue\s+\(\s*\$([MB])\s*\)\s+\$\s*([\d,]+(?:\.\d+)?)\s+\$\s*([\d,]+(?:\.\d+)?)\s+(Up|Down|Flat)\s*(?:(\d{1,4}(?:\.\d+)?)%\s*)?\$\s*([\d,]+(?:\.\d+)?)\s+(Up|Down|Flat)\s*(?:(\d{1,4}(?:\.\d+)?)%)?/i.exec(cut);
  if (!table || !period.fiscal || Number(table[1]) !== period.fiscal.quarter || 2000 + Number(table[2]) !== period.fiscal.year
      || table[1] !== table[3] || Number(table[2]) - Number(table[4]) !== 1) return null;
  const priorQuarter = (period.fiscal.quarter + 2) % 4 + 1;
  if (Number(table[5]) !== priorQuarter || 2000 + Number(table[6]) !== period.fiscal.year - Number(period.fiscal.quarter === 1)) return null;
  const value = parseUsd(table[8], table[7]);
  if (!Number.isFinite(value)) return null;
  const priorYear = parseUsd(table[9], table[7]);
  const prior = parseUsd(table[12], table[7]);
  const qoq = change(Math.round(100 * (value - prior) / prior));
  const yoy = change(Math.round(100 * (value - priorYear) / priorYear));
  return { amount: { value, qoq, yoy } };
}

function readSegment(text: string, url: string): EarningsRelease["segment"] {
  const names = "(Data Center|Cloud Services|Gaming|Services|Enterprise Software)";
  const current = new RegExp("\\b" + names + "\\s+(?:segment\\s+)?(?:(?:first|second|third|fourth)[- ]quarter\\s+)?revenue (?:was|of)\\s+(?:a record\\s+)?" + moneyPattern + "((?:[^.?!]|\\.(?=\\d)){0,135})", "gi");
  let candidate: EarningsRelease["segment"] | undefined;
  for (const match of text.slice(0, 14_000).matchAll(current)) {
    const value = parseUsd(match[2], match[3]);
    const comparisons = proseComparisons(match[4]);
    if (!Number.isFinite(value) || amountIsAdjusted(match[4]) || !comparisons.qoq && !comparisons.yoy) continue;
    const source = { name: match[1], results: { value, ...comparisons }, url };
    if (comparisons.qoq && comparisons.yoy) return source;
    candidate ??= source;
  }
  const section = new RegExp("\\bHighlights\\s+" + names + "\\s*[•·]?\\s*(?:first|second|third|fourth)[- ]quarter revenue was\\s+" + moneyPattern + "((?:[^.?!]|\\.(?=\\d)){0,135})", "i").exec(text.slice(0, 14_000));
  if (!section) return candidate;
  const value = parseUsd(section[2], section[3]);
  return Number.isFinite(value) && !amountIsAdjusted(section[4]) ? { name: section[1], results: { value, ...proseComparisons(section[4]) }, url } : candidate;
}

const outlookSectionBreak = /\b(?:Highlights|About [A-Z]|Forward-Looking Statements)\b/;
const outlookRetraction = /\b(?:withdrawn|rescinded|suspended)\b/i;

function readOutlook(text: string, fiscal: FiscalQuarter | null): ForwardRevenueOutlook | undefined {
  const quarter = "(?:next|following|upcoming|first|second|third|fourth)[- ](?:fiscal )?quarter|Q[1-4]";
  const heading = new RegExp("\\b(?:Business Outlook|Outlook)\\b(?=.{0,310}\\b(?:" + quarter + ")\\b)").exec(text.slice(0, 18_000));
  if (!heading) return undefined;
  const outlook = text.slice(heading.index + heading[0].length, heading.index + 660)
    .split(outlookSectionBreak)[0].trim();
  if (outlookRetraction.test(outlook) || /\b(?:full[- ]year|year[- ]end|annual|for (?:the |this |next )?year|(?:this|current|previous|prior|past|last)[- ](?:fiscal )?quarter|consensus|analyst forecast|market expectations)\b/i.test(outlook)) return undefined;
  const next = fiscal ? { quarter: fiscal.quarter % 4 + 1, year: fiscal.year + Number(fiscal.quarter === 4) } : null;
  const quarterPattern = /\b(?:(next|following|upcoming|first|second|third|fourth)[- ](?:fiscal )?quarter|Q([1-4]))\b/gi;
  const markers = [...outlook.matchAll(quarterPattern)];
  if (!markers.length || markers.some(([, word, number]) => {
    const marker = number ? Number(number) : ordinals.indexOf(word.toLowerCase()) + 1;
    return marker !== 0 && (!next || marker !== next.quarter);
  })) return undefined;
  const fiscalYears = [...outlook.matchAll(/\b(?:fiscal(?: year)?\s+|FY\s*)'?(20\d{2}|\d{2})\b/gi)];
  if (fiscalYears.some(([, year]) => !next || (year.length === 2 ? 2000 + Number(year) : Number(year)) !== next.year)) return undefined;

  const qualifier = "(?:for (?:the )?(?:" + quarter + ")(?: of fiscal(?: year)? 20\\d{2})?[,;:]\\s+)?";
  const context = "(?:^|[.!?;•·:]\\s*)" + qualifier;
  const forward = "(?:(?:total(?: company)? )?revenue (?:is expected|is projected) to be|(?:(?:we|management|the company) )?expects? (?:total(?: company)? )?revenue (?:to be|of))\\s+";
  const amount = "(?:(?:in (?:the |a )?range of|between)\\s+)?(?:approximately\\s+)?" + moneyPattern;
  const range = "(?:\\s*(to|and|[-–—])\\s*" + moneyPattern + ")?";
  const band = "(?:,?\\s*(?:plus or minus|up or down|±)\\s*" + percentPattern + ")?";
  const pattern = new RegExp(context + forward + amount + range + band, "gi");
  const matches = [...outlook.matchAll(pattern)];
  if (matches.length !== 1) return undefined;
  const [statement, first, firstUnit, connector, second, secondUnit, spread] = matches[0];
  const after = outlook.slice(matches[0].index + statement.length);
  const terminal = "\\s*(?:[.!?;•·]|$)";
  const terminator = new RegExp("^" + terminal + "|^\\s+(?:for|in) (?:the )?(?:" + quarter + ")(?: of fiscal(?: year)? 20\\d{2})?" + terminal
    + "|^\\s*,?\\s+(?:including|reflecting) (?:an additional|an extra|one more) week" + terminal, "i").exec(after);
  if (!terminator) return undefined;
  const low = parseUsd(first, firstUnit);
  const high = second ? parseUsd(second, secondUnit) : undefined;
  const isRange = /\b(?:between|range of)\b/i.test(statement);
  if (!Number.isFinite(low) || isRange && high === undefined || connector?.toLowerCase() === "and" && !/\bbetween\b/i.test(statement)
      || high !== undefined && (!Number.isFinite(high) || high <= low || spread !== undefined)) return undefined;
  const tolerance = spread !== undefined ? Number(spread) : undefined;
  if (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 25)) return undefined;
  const extraWeek = /\b(?:includes?|reflects?|including|reflecting)\s+(?:an additional|an extra|one more) week\b|\b(?:next|first|second|third|fourth)[- ]quarter(?: of fiscal(?: year)? 20\d{2})? (?:is|will be) (?:a )?14[- ]week quarter\b/i.exec(outlook);
  const chinaCompute = /\b(?:not assuming|excludes?) (?:any )?Data Center compute revenue (?:from|in) China\b/i.exec(outlook);
  const exactForecast = (statement.replace(/^[.!?;•·:]\s*/, "") + terminator[0]).trim();
  const evidenceExcerpt = [exactForecast, ...[extraWeek?.[0], chinaCompute?.[0]].filter((part): part is string =>
    Boolean(part && !exactForecast.includes(part)))].join(" […] ");
  return {
    ...(high === undefined ? { estimate: low, band: tolerance } : { low, high }),
    period: next,
    approximate: /\bapproximately\b/i.test(statement),
    extraWeek: Boolean(extraWeek),
    excludesChinaCompute: Boolean(chinaCompute),
    evidenceExcerpt,
  };
}

function readQuarterlyFinancialResultsTable(html: string, fiscal: FiscalQuarter | null): RevenueCandidate | null | undefined {
  const visible = html.slice(0, 1_000_000)
    .replace(/<(script|style|ix:header|ix:hidden|head)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, " ");
  const tables = [...visible.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)].filter(table =>
    /^Quarterly Financial Results\b/i.test(publicFilingText(table[1])));
  if (!tables.length) return undefined;
  if (!fiscal || tables.length !== 1 || /<table\b/i.test(tables[0][1])) return null;
  const rows = [...tables[0][1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map(row =>
    [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map(cell => publicFilingText(cell[1])).filter(Boolean)
  ).filter(row => row.length);
  if (rows[0]?.length !== 1 || !/^Quarterly Financial Results$/i.test(rows[0][0]) || rows[1]?.length !== 3 ||
      !/^\(in millions, except per share amounts\)$/i.test(rows[1][0]) ||
      !/^GAAP(?:\s*\(1\))?$/i.test(rows[1][1]) || !/^Non-GAAP(?:\s*\(2\))?$/i.test(rows[1][2])) return null;
  const tag = (q: number, y: number) => "FQ" + q + "-" + String(y).slice(-2);
  const q = fiscal.quarter, y = fiscal.year;
  const expected = [tag(q,y),tag(q === 1 ? 4 : q - 1,y - Number(q === 1)),tag(q,y - 1)];
  if (rows[2]?.length !== 6 || [...expected,...expected].some((value,i) => rows[2][i] !== value)) return null;
  const revenues = rows.filter(row => /^Revenue$/i.test(row[0] ?? ""));
  if (revenues.length !== 1) return null;
  const columns = revenues[0].slice(1).join(" ");
  const values = [...columns.matchAll(/\$\s*([\d,.]+)/g)];
  if (values.length !== 6 || columns.replace(/\$\s*[\d,.]+/g, "").trim()) return null;
  const amounts = values.map(value => parseUsd(value[1], "million"));
  if (amounts.some(value => !Number.isFinite(value)) || amounts.slice(0,3).some((value,i) => amounts[i+3] !== value)) return null;
  const [value, previous, prior] = amounts;
  return {
    amount: { value, qoq: change(Math.round(1000 * (value - previous) / previous) / 10), yoy: change(Math.round(1000 * (value - prior) / prior) / 10) },
    literal: { number: values[0][1], unit: "million" },
  };
}

function readQuarterRevenueOutlookTable(html: string, fiscal: FiscalQuarter | null): ForwardRevenueOutlook | null | undefined {
  const next = fiscal ? { quarter: fiscal.quarter % 4 + 1, year: fiscal.year + Number(fiscal.quarter === 4) } : null;
  const visible = html.slice(0, 1_000_000)
    .replace(/<(script|style|ix:header|ix:hidden|head)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, " ");
  const tables = [...visible.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)];
  const intro = /\bBusiness Outlook\s+The following table presents [A-Za-z0-9 .&'()-]{1,120} guidance for the (first|second|third|fourth) quarter of (20\d{2}):$/i;
  const candidates = tables.map(table => ({table, lead: intro.exec(
    publicFilingText(visible.slice(Math.max(0, table.index - 12000), table.index)).replace(/&(?:#58|#x3a|colon);/gi, ":")
  )})).filter(candidate => candidate.lead);
  if (!candidates.length) return undefined;
  if (!next || candidates.length !== 1 || /<table\b/i.test(candidates[0].table[1])) return null;
  const {table, lead} = candidates[0];
  if (!lead || lead[1].toLowerCase() !== ordinals[next.quarter - 1] || Number(lead[2]) !== next.year) return null;
  const tableEnd = table.index + table[0].length;
  const following = publicFilingText(visible.slice(tableEnd, tableEnd + 12_000)).split(outlookSectionBreak)[0].slice(0, 1_200);
  if (outlookRetraction.test(publicFilingText(table[1])) || outlookRetraction.test(following)) return null;
  const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map(row =>
    [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map(cell =>
      publicFilingText(cell[1]).replace(/&(?:plusmn|#177|#x0*b1);/gi, "±")).filter(Boolean)).filter(row => row.length);
  const [period, gaap, adjusted] = rows[0] ?? [];
  if (rows[0]?.length !== 3 || period?.toUpperCase() !== "FQ" + next.quarter + "-" + String(next.year).slice(-2)
      || !/^GAAP(?:\s*\(1\))? Outlook$/i.test(gaap ?? "") ||
      !/^Non-GAAP(?:\s*\(2\))? Outlook$/i.test(adjusted ?? "")) return null;
  const revenue = rows.filter(row => /^Revenue$/i.test(row[0] ?? ""));
  if (revenue.length !== 1 || revenue[0].length !== 3) return null;
  const pair = new RegExp("^" + moneyPattern + "\\s*±\\s*" + moneyPattern + "$", "i");
  const [reported, alternative] = revenue[0].slice(1).map(cell => pair.exec(cell));
  if (!reported || !alternative) return null;
  const estimate = parseUsd(reported[1], reported[2]);
  const amountBand = parseUsd(reported[3], reported[4]);
  if (!Number.isFinite(estimate) || !Number.isFinite(amountBand) || amountBand >= estimate ||
      estimate !== parseUsd(alternative[1], alternative[2]) || amountBand !== parseUsd(alternative[3], alternative[4])) return null;
  return {period:next, estimate, amountBand, extraWeek:false, excludesChinaCompute:false,
    evidenceExcerpt: period + " GAAP Outlook Revenue: " + revenue[0][1]};
}

function readConcentration(text: string, period: ReportingPeriod, url: string, releaseTime: number): EarningsRelease["concentration"] {
  const reported = parsePeriod(text, false, releaseTime);
  if (!reported || reported.periodEnd !== period.periodEnd) return undefined;
  const date = dateLabel.format(Date.parse(period.periodEnd));
  const fiscal = period.fiscal ? ordinals[period.fiscal.quarter - 1] + " quarter of fiscal year " + period.fiscal.year : null;
  const range = "(?:three months|quarter) ended " + date + (fiscal ? "|" + fiscal : "");
  const found = new RegExp("\\b(?:for )?(?:the )?(?:" + range + "),?\\s+(one|two|three|four|five) direct customers? (?:represented|accounted for) ([\\d.% ,]+(?:(?:and\\s+)\\d+(?:\\.\\d+)?%)?)\\s+of (?:our )?(?:total )?revenue\\b", "i").exec(text.slice(0, 35_000));
  if (!found) return undefined;
  const count = ["one","two","three","four","five"].indexOf(found[1].toLowerCase()) + 1;
  const values = [...found[2].matchAll(/(\d+(?:\.\d+)?)%/g)].map(item => Number(item[1]));
  return values.length === count && values.every(value => value > 0 && value <= 100) && values.reduce((n, value) => n + value, 0) <= 100 ? { values, url } : undefined;
}

export function parseEarningsRelease(input: { html: string; url: string; accepted: string; asOf: number; comment?: { html: string; url: string }; supplement?: { html: string; url: string } }): EarningsRelease | null {
  const text = publicFilingText(input.html);
  const releaseTime = Date.parse(input.accepted);
  if (!Number.isFinite(input.asOf) || !Number.isFinite(releaseTime) || releaseTime > input.asOf) return null;
  const period = parsePeriod(text, true, releaseTime);
  if (!period || releaseTime < Date.parse(period.periodEnd) || releaseTime - Date.parse(period.periodEnd) > maxFilingLag) return null;
  const tableRevenue = readQuarterlyFinancialResultsTable(input.html, period.fiscal);
  if (tableRevenue === null) return null;
  const paragraphs = publicFilingText(input.html, true);
  const directRevenue = directRevenueCandidates(period, paragraphs);
  const otherRevenue = directRevenue.length ? null : readOtherRevenue(text, period, paragraphs);
  if (tableRevenue && (directRevenue.some(item => !compatibleReportedRevenue(tableRevenue, item)) ||
    otherRevenue && !compatibleReportedRevenue(tableRevenue, otherRevenue))) return null;
  const revenue = (tableRevenue ?? directRevenue[0] ?? otherRevenue)?.amount;
  if (!revenue) return null;

  const commentText = input.comment ? publicFilingText(input.comment.html) : "";
  const commentaryFiscal = fiscalPattern.exec(commentText.slice(0, 500));
  const sameQuarter = period.fiscal && commentaryFiscal &&
    period.fiscal.quarter === ordinals.indexOf(commentaryFiscal[1].toLowerCase()) + 1 && period.fiscal.year === Number(commentaryFiscal[2]);
  const segment = readSegment(text, input.url) ?? (sameQuarter && input.comment ? readSegment(commentText, input.comment.url) : undefined);
  const proseOutlook = readOutlook(text, period.fiscal);
  const tableOutlook = readQuarterRevenueOutlookTable(input.html, period.fiscal);
  const conflict = tableOutlook && proseOutlook && (
    !("estimate" in tableOutlook) || !("estimate" in proseOutlook) ||
    tableOutlook.estimate !== proseOutlook.estimate ||
    (proseOutlook.amountBand !== undefined && tableOutlook.amountBand !== proseOutlook.amountBand) ||
    (proseOutlook.band !== undefined && (tableOutlook.band ?? ((tableOutlook.amountBand ?? NaN) * 100 / tableOutlook.estimate)) !== proseOutlook.band)
  );
  const outlook = tableOutlook === null || conflict ? undefined
    : tableOutlook && proseOutlook && (proseOutlook.extraWeek || proseOutlook.excludesChinaCompute)
      ? { ...tableOutlook, extraWeek: proseOutlook.extraWeek, excludesChinaCompute: proseOutlook.excludesChinaCompute,
        evidenceExcerpt: tableOutlook.evidenceExcerpt + " […] " + proseOutlook.evidenceExcerpt }
      : tableOutlook ?? proseOutlook;
  const concentration = input.supplement ? readConcentration(publicFilingText(input.supplement.html), period, input.supplement.url, releaseTime) : undefined;
  const financing = sameQuarter && input.comment && /\bcommitments (?:take effect only if|are contingent upon)[^.]{0,200}\b(?:secure|obtain) financing\b[^.]{0,180}\b(?:deployed|deployment)\b/i.test(commentText.slice(0, 40_000))
    ? { url: input.comment.url } : undefined;
  return { ...period, publishedAt: input.accepted, url: input.url, revenue, segment, outlook, concentration, financing };
}

function comparisonText(results: SourceAmount) {
  const parts = [[results.qoq, "the previous quarter"], [results.yoy, "a year earlier"]] as const;
  const comparisons = parts.flatMap(([item, basis]) => item?.direction === "flat" ? ["flat from " + basis] : item ? [item.direction + " " + item.value + "% from " + basis] : []);
  return comparisons.length ? ", " + comparisons.join(" and ") : "";
}

function outlookAmount(outlook: ForwardRevenueOutlook) {
  return "estimate" in outlook
    ? (outlook.approximate ? "about " : "") + money.format(outlook.estimate) + (outlook.band ? " (±" + outlook.band + "%)" : outlook.amountBand ? " (±" + money.format(outlook.amountBand) + ")" : "")
    : money.format(outlook.low) + " to " + money.format(outlook.high);
}

export function renderForwardRevenueOutlook(earnings: EarningsRelease) {
  const outlook = earnings.outlook;
  if (!outlook) return null;
  const period = outlook.period ? "Q" + outlook.period.quarter + " FY" + outlook.period.year + " revenue" : "revenue for the following quarter";
  const reportDate = dateLabel.format(Date.parse(earnings.publishedAt));
  return {
    text: "Management expected " + period + " of " + outlookAmount(outlook) + (outlook.extraWeek ? ", including an extra week" : "") + "."
      + (outlook.excludesChinaCompute ? " The outlook assumes no Data Center compute sales from China." : "")
      + " This was guidance, not reported revenue, from the earnings release published " + reportDate + ".",
    sourceUrls: [earnings.url],
    status: "answered" as const,
  };
}

export function renderEarningsRelease(earnings: EarningsRelease, identity: boolean, risks: boolean, accessibleUrls: ReadonlySet<string>) {
  if (identity) {
    const disclosure = earnings.concentration;
    if (!disclosure || !accessibleUrls.has(disclosure.url)) return null;
    return {
      text: "The disclosure gives the direct customers’ shares of revenue (" + disclosure.values.map(value => value + "%").join(", ") + "), but does not name them in that passage. I couldn’t verify their identities from the evidence here.",
      sourceUrls: [disclosure.url],
    };
  }
  if (!accessibleUrls.has(earnings.url)) return null;
  const urls = new Set([earnings.url]);
  const lines = ["In the quarter ended " + dateLabel.format(Date.parse(earnings.periodEnd)) + ", revenue reached " + money.format(earnings.revenue.value) + comparisonText(earnings.revenue) + "."];
  const { segment, outlook, concentration, financing } = earnings;
  if (segment && accessibleUrls.has(segment.url)) {
    urls.add(segment.url);
    lines.push(segment.name + " revenue was " + money.format(segment.results.value) + comparisonText(segment.results) + ".");
    const increase = (amount: number, movement: EarningsComparison | undefined) => movement?.direction === "up" && movement.value > 0 ? amount * movement.value / (100 + movement.value) : NaN;
    const segmentIncrease = increase(segment.results.value, segment.results.yoy);
    const totalIncrease = increase(earnings.revenue.value, earnings.revenue.yoy);
    const proportion = segmentIncrease / totalIncrease;
    if (proportion >= 0.55 && proportion <= 1.1) lines.push(segment.name + " accounted for most of the year-over-year revenue increase.");

  }
  if (outlook) {
    lines.push("Management guided to " + outlookAmount(outlook) + " in next-quarter revenue" + (outlook.extraWeek ? ", including an extra week" : "") + ".");
    if (outlook.excludesChinaCompute) lines.push("That outlook assumes no Data Center compute sales from China.");
  }
  if (risks) {
    const verifiedConcentration = concentration && accessibleUrls.has(concentration.url);
    const verifiedFinancing = financing && accessibleUrls.has(financing.url);
    if (verifiedConcentration) {
      urls.add(concentration.url);
      const total = concentration.values.reduce((sum, value) => sum + value, 0);
      lines.push("If major buyers cut orders, growth could slow: " + concentration.values.length + " direct customers accounted for about " + Math.round(total * 10) / 10 + "% of sales.");
    }
    if (verifiedFinancing) {
      urls.add(financing.url);
      lines.push("Some commitments also depend on customer financing and the deployment of computing capacity.");
    }
    if (!verifiedConcentration && !verifiedFinancing && !outlook?.excludesChinaCompute) lines.push("The evidence I verified does not establish which risks could change the outlook.");
  }
  lines.push("The filing doesn’t establish how the stock reacted.");
  return { text: lines.join(" "), sourceUrls: [...urls] };
}

