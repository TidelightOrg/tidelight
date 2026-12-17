import { calculateTokenPriceGap } from "./token-price-gap.ts";

export const MAX_DOCUMENT_BYTES = 24 * 1024;
export const modes = ["premium", "funding", "depth"] as const;
export type Mode = (typeof modes)[number];
export type Values = Record<string, string>;
export type Worksheet = {
  format: "tidelight.private-comparison.v1";
  mode: Mode;
  origin: "manual" | "illustration";
  left: Values;
  right: Values;
  parameters: Values;
};

export type Reading = { label: string; value: string; unit: string; detail: string };
export type Comparison =
  | { status: "incomplete"; message: string }
  | {
      status: "calculated"; title: string; summary: string; explanation: string;
      readings: [Reading, Reading]; skewSeconds: number;
    };

const common = ["source", "instrument", "assetId", "currency", "observedAt"];
const fields = {
  premium: [...common, "session", "price"],
  funding: [...common, "ratePct", "positivePayer", "basis", "intervalHours", "settlementAt"],
  depth: [...common, "session", "bids", "asks"],
};
const parameters = { premium: ["ratio"], funding: [], depth: ["quantity", "bandBps"] };
export const sessions = ["Regular", "Pre-market", "After-hours", "Overnight", "Continuous"];
const emptyFields = (keys: string[]): Values => Object.fromEntries(keys.map(key => [key, ""]));

export function blankWorksheet(mode: Mode): Worksheet {
  return {
    format: "tidelight.private-comparison.v1", mode, origin: "manual",
    left: emptyFields(fields[mode]), right: emptyFields(fields[mode]), parameters: emptyFields(parameters[mode]),
  };
}

export function exampleWorksheet(mode: Mode): Worksheet {
  const sheet = blankWorksheet(mode);
  sheet.origin = "illustration";
  const base = {
    assetId: mode === "depth" ? "EXAMPLE:TOKEN-1" : "EXAMPLE:SHARE-1",
    currency: mode === "funding" ? "USDT" : "USD",
    observedAt: "2025-05-05T15:00:00",
  };
  const a = { ...base, source: "Example A", instrument: "TOKEN-A" };
  const b = { ...base, source: "Example B", instrument: "TOKEN-B" };
  if (mode === "premium") {
    sheet.left = { ...a, price: "51.25", session: "Regular" };
    sheet.right = { ...b, price: "100", session: "Regular", instrument: "SHARE-B" };
    sheet.parameters = { ratio: "0.5" };
  } else if (mode === "funding") {
    const terms = { basis: "Linear periodic", intervalHours: "4", settlementAt: "2025-05-05T16:00:00", positivePayer: "Long" };
    sheet.left = { ...a, ...terms, instrument: "PERP-A", ratePct: "0.02" };
    sheet.right = { ...b, ...terms, instrument: "PERP-B", ratePct: "-0.01" };
  } else {
    sheet.left = { ...a, session: "Continuous", bids: "99.90 8\n99.70 4", asks: "100.10 6\n100.20 2" };
    sheet.right = { ...b, session: "Continuous", bids: "99.95 4\n99.40 16", asks: "100.05 5\n100.20 9" };
    sheet.parameters = { quantity: "10", bandBps: "50" };
  }
  return {
    ...sheet, left: { ...emptyFields(fields[mode]), ...sheet.left }, right: { ...emptyFields(fields[mode]), ...sheet.right },
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function fieldLimit(key: string) {
  if (key === "asks" || key === "bids") return 2500;
  if (key === "assetId") return 100;
  return 64;
}

function readGroup(value: unknown, keys: string[]) {
  if (!object(value) || Object.keys(value).length !== keys.length) return null;
  const result: Values = {};
  for (const key of keys) {
    const entry = value[key];
    if (!Object.hasOwn(value, key) || typeof entry !== "string" || entry.length > fieldLimit(key)) return null;
    result[key] = entry;
  }
  return result;
}

function worksheet(value: unknown): Worksheet | null {
  if (!object(value) || value.format !== "tidelight.private-comparison.v1"
    || (value.mode !== "premium" && value.mode !== "funding" && value.mode !== "depth")
    || (value.origin !== "manual" && value.origin !== "illustration")
    || Object.keys(value).some(key => !["format", "mode", "origin", "left", "right", "parameters"].includes(key))) return null;
  const left = readGroup(value.left, fields[value.mode]), right = readGroup(value.right, fields[value.mode]);
  const params = readGroup(value.parameters, parameters[value.mode]);
  if (!left || !right || !params) return null;
  return { format: value.format, mode: value.mode, origin: value.origin, left, right, parameters: params };
}

export function readWorksheet(text: string): Worksheet | null {
  if (typeof text !== "string" || text.length > MAX_DOCUMENT_BYTES || new TextEncoder().encode(text).length > MAX_DOCUMENT_BYTES) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!object(parsed) || Object.keys(parsed).some(key => !["worksheet", "result", "note"].includes(key))) return null;
    return worksheet(parsed.worksheet);
  } catch {
    return null;
  }
}

const zero = BigInt(0), scale = BigInt("1000000000000"), bp = BigInt(10_000);

function amount(text: string, signed = false) {
  if (signed && text.startsWith("+")) {
    if (text[1] === "-") return null;
    text = text.slice(1);
  }
  if (!/^-?(?:\d{1,18}(?:\.\d{1,12})?|\.\d{1,12})$/.test(text)) return null;
  const [whole, fraction = ""] = text.replace(/^-/, "").split(".");
  const value = BigInt((whole || "0") + fraction.padEnd(12, "0")) * BigInt(text.startsWith("-") ? -1 : 1);
  return signed || value > zero ? value : null;
}

function exact(value: bigint, places = 12) {
  const digits = (value < zero ? -value : value).toString().padStart(places + 1, "0");
  const fraction = digits.slice(-places).replace(/0+$/, "");
  return (value < zero ? "-" : "") + digits.slice(0, -places) + (fraction ? "." + fraction : "");
}

function utc(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null;
  const iso = value + (value.length === 16 ? ":00" : "") + ".000Z";
  const ms = Date.parse(iso);
  return Number.isSafeInteger(ms) && ms > 0 && new Date(ms).toISOString() === iso ? ms : null;
}

const blocked = (message: string): Comparison => ({ status: "incomplete", message });
const label = /^[\p{L}\p{N}][\p{L}\p{N} .:_/-]{0,63}$/u;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/;
const scopedId = /^[a-zA-Z0-9][a-zA-Z0-9._-]*:[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/;

function levels(text: string, bid: boolean) {
  const rows = text.trim().split(/\r?\n/);
  if (!rows.length || rows.length > 40) return null;
  const parsed: { price: bigint; quantity: bigint }[] = [];
  for (const row of rows) {
    const parts = row.trim().split(/[ \t]+/);
    if (parts.length !== 2) return null;
    const price = amount(parts[0]), quantity = amount(parts[1]);
    const previous = parsed.at(-1)?.price;
    if (!price || !quantity || (previous !== undefined && (bid ? price >= previous : price <= previous))) return null;
    parsed.push({ price, quantity });
  }
  return parsed;
}

function depthReading(leg: Values, target: bigint, band: bigint): Reading | null {
  const bids = levels(leg.bids, true), asks = levels(leg.asks, false);
  if (!bids || !asks || bids[0].price >= asks[0].price) return null;
  const twiceMid = bids[0].price + asks[0].price;
  const bidSize = bids.reduce((total, level) => total + (level.price * bp * BigInt(2) >= twiceMid * (bp - band) ? level.quantity : zero), zero);
  const askSize = asks.reduce((total, level) => total + (level.price * bp * BigInt(2) <= twiceMid * (bp + band) ? level.quantity : zero), zero);
  const smaller = bidSize < askSize ? bidSize : askSize;
  const value = smaller >= target ? 100 : Number(smaller * bp / target) / 100;
  return { label: leg.source, value: String(value), unit: "%", detail: exact(bidSize) + " bid · " + exact(askSize) + " ask units" };
}

function fundingReading(leg: Values) {
  const pct = amount(leg.ratePct, true);
  if (pct === null || pct <= -BigInt(100) * scale || pct >= BigInt(100) * scale || !["Long", "Short"].includes(leg.positivePayer)) return null;
  const bps = pct * BigInt(leg.positivePayer === "Long" ? 100 : -100);
  const reading = { label: leg.source, value: exact(bps), unit: "bp", detail: bps > zero ? "Longs pay" : bps < zero ? "Longs receive" : "No periodic payment" };
  return { bps, reading };
}

export function compareWorksheet(input: Worksheet, nowMs: number): Comparison {
  const sheet = worksheet(input);
  if (!sheet || !Number.isSafeInteger(nowMs) || nowMs <= 0) return blocked("Use a valid comparison worksheet.");
  const { left: a, right: b, parameters: p, mode } = sheet;
  if ([a, b].some(leg => !label.test(leg.source) || !identifier.test(leg.instrument) || !scopedId.test(leg.assetId)
    || leg.source !== leg.source.trim() || [leg.source, leg.assetId, leg.instrument].some(value => value.includes("://")))) {
    return blocked("Add a source label, instrument symbol and asset ID in namespace:identifier form for each side.");
  }
  if (a.assetId !== b.assetId) return blocked("The asset IDs differ. A related ticker is not the same instrument.");
  if (mode !== "premium" && a.source.toLowerCase().replace(/ +/g, " ") === b.source.toLowerCase().replace(/ +/g, " ")) return blocked("Use two distinct venue labels.");
  if (!/^[A-Z]{3,8}$/.test(a.currency) || a.currency !== b.currency) return blocked("Match the currencies on both sides. USD, USDT and USDC are different here.");
  const leftAt = utc(a.observedAt), rightAt = utc(b.observedAt);
  if (!leftAt || !rightAt || Math.max(leftAt, rightAt) > nowMs) return blocked("Use real UTC observation times that are not in the future.");
  const skewSeconds = Math.abs(leftAt - rightAt) / 1000;
  if (skewSeconds > (mode === "depth" ? 5 : 60)) return blocked("Use observations no more than " + (mode === "depth" ? "5" : "60") + " seconds apart.");
  if (mode !== "funding" && (!sessions.includes(a.session) || a.session !== b.session)) return blocked("Choose the same market session for both observations.");

  if (mode === "premium") {
    const result = calculateTokenPriceGap({ tokenPrice: a.price, sharePrice: b.price, sharesPerToken: p.ratio, tokenCurrency: a.currency, shareCurrency: b.currency });
    const token = amount(a.price), share = amount(b.price), ratio = amount(p.ratio);
    if (result.status !== "calculated" || !token || !share || !ratio) return blocked("Enter positive last prices and the documented shares per token. Do not assume a 1:1 ratio.");
    const reference = share * ratio;
    const gap = token * scale - reference;
    const numerator = (gap < zero ? -gap : gap) * bp;
    const rounded = (numerator + reference / BigInt(2)) / reference;
    const display = numerator < reference ? "<0.01" : result.direction === "discount" && numerator > reference * (bp - BigInt(1))
      ? ">99.99" : exact(rounded, 2);
    return {
      status: "calculated", title: "Token versus share value", skewSeconds,
      summary: result.direction === "parity" ? "At parity" : display + "% " + result.direction,
      explanation: "One token is compared with " + p.ratio + " shares. Fees, redemption rights and FX are excluded.",
      readings: [
        { label: "Token price", value: a.price.trim(), unit: a.currency, detail: a.source },
        { label: "Share value per token", value: exact(reference, 24), unit: a.currency, detail: b.source },
      ],
    };
  }
  if (mode === "funding") {
    if (a.basis !== "Linear periodic" || b.basis !== "Linear periodic") return blocked("Compare only ordinary periodic rates for linear contracts. Exclude inverse contracts and adjustment payments.");
    const settlement = utc(a.settlementAt);
    if (!/^(?:1|2|4|8)$/.test(a.intervalHours) || a.intervalHours !== b.intervalHours) return blocked("Use the same 1, 2, 4 or 8-hour funding interval.");
    if (!settlement || settlement !== utc(b.settlementAt) || settlement <= Math.max(leftAt, rightAt)
      || settlement - Math.min(leftAt, rightAt) > Number(a.intervalHours) * 3_600_000) return blocked("Choose the same settlement after both observations, within one interval of each.");
    const left = fundingReading(a), right = fundingReading(b);
    if (!left || !right) return blocked("Enter periodic rates as signed percentages below 100% in magnitude and select who pays a positive rate.");
    const delta = left.bps - right.bps;
    const direction = delta === zero ? "The long-side rates are equal" : "Longs pay more or receive less on " + (delta > zero ? "A" : "B");
    return {
      status: "calculated", title: "Long-side funding · A minus B", skewSeconds,
      summary: (delta > zero ? "+" : "") + exact(delta) + " bp",
      explanation: direction + " for this " + a.intervalHours + "-hour period at equal notional. This is not an annual rate or a forecast.",
      readings: [left.reading, right.reading],
    };
  }
  const target = amount(p.quantity);
  if (!target || !/^[1-9]\d{0,2}$|^1000$/.test(p.bandBps)) return blocked("Use a positive target quantity and a band of 1 to 1,000 whole basis points.");
  const left = depthReading(a, target, BigInt(p.bandBps)), right = depthReading(b, target, BigInt(p.bandBps));
  if (!left || !right) return blocked("Use positive price and quantity pairs. Bids must fall and asks must rise, with the best bid below the best ask.");
  return {
    status: "calculated", title: "Two-sided depth · A versus B", skewSeconds,
    summary: left.value + "% vs " + right.value + "%",
    explanation: "Coverage of " + p.quantity + " units within ±" + p.bandBps + " bp of each midpoint, rounded down to 0.01%. This is displayed size, not a fill estimate.",
    readings: [left, right],
  };
}

export function exportWorksheet(input: Worksheet, nowMs: number) {
  const clean = worksheet(input);
  if (!clean) return null;
  const result = compareWorksheet(clean, nowMs);
  if (result.status !== "calculated") return null;
  if (clean.mode === "depth") {
    for (const leg of [clean.left, clean.right]) {
      for (const key of ["bids", "asks"]) leg[key] = leg[key].trim().split(/\r?\n/).map(row => row.trim().replace(/[ \t]+/g, " ")).join("\n");
    }
  }
  return JSON.stringify({ worksheet: clean, note: "Local, user-supplied or illustrative data. Not verified for public use.", result }, null, 2);
}
