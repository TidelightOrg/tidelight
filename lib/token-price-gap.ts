export type TokenPriceInputs = {
  tokenPrice: string;
  sharePrice: string;
  sharesPerToken: string;
  tokenCurrency: string;
  shareCurrency: string;
};

export type TokenPriceGap =
  | { status: "unavailable"; reason: "invalid_amount" | "currency_mismatch" }
  | {
      status: "calculated";
      direction: "premium" | "discount" | "parity";
      currency: string;
      tokenPrice: number;
      referencePerToken: number;
      differencePerToken: number;
      differenceBps: number;
    };

const SCALE = BigInt("1000000000000000000");

function scaledAmount(value: string): bigint | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const amount = value.trim();
  if (!/^(?:\d{1,18}(?:\.\d{0,18})?|\.\d{1,18})$/.test(amount)) return null;
  const [whole, fraction = ""] = amount.split(".");
  const scaled = BigInt((whole || "0") + fraction.padEnd(18, "0"));
  return scaled > BigInt(0) ? scaled : null;
}

export function isTokenPriceAmount(value: string) {
  return scaledAmount(value) !== null;
}

function scaledGap(input: TokenPriceInputs): Extract<TokenPriceGap, { status: "unavailable" }>
  | { status: "scaled"; token: bigint; share: bigint; ratio: bigint; reference: bigint; difference: bigint } {
  const token = scaledAmount(input.tokenPrice);
  const share = scaledAmount(input.sharePrice);
  const ratio = scaledAmount(input.sharesPerToken);
  if (!token || !share || !ratio) return { status: "unavailable", reason: "invalid_amount" };
  if (typeof input.tokenCurrency !== "string" || !/^[A-Z]{3,8}$/.test(input.tokenCurrency)
    || input.tokenCurrency !== input.shareCurrency) {
    return { status: "unavailable", reason: "currency_mismatch" };
  }
  const reference = share * ratio;
  return { status: "scaled", token, share, ratio, reference, difference: token * SCALE - reference };
}

export function tokenPriceGapBand(input: TokenPriceInputs, thresholdBps: number) {
  if (!Number.isSafeInteger(thresholdBps) || thresholdBps < 1 || thresholdBps >= 10_000) return null;
  const result = scaledGap(input);
  if (result.status !== "scaled") return null;
  const numerator = result.difference * BigInt(10_000);
  const boundary = result.reference * BigInt(thresholdBps);
  return numerator >= boundary ? "premium" : numerator <= -boundary ? "discount" : "inside";
}

function direction(difference: bigint) {
  return difference === BigInt(0) ? "parity" : difference > BigInt(0) ? "premium" : "discount";
}

function decimal(value: bigint, places: number, fixed = false) {
  const text = value.toString().padStart(places + 1, "0");
  const fraction = fixed ? text.slice(-places) : text.slice(-places).replace(/0+$/, "");
  return text.slice(0, -places) + (fraction ? "." + fraction : "");
}

export function tokenPriceGapReadout(input: TokenPriceInputs) {
  const result = scaledGap(input);
  if (result.status === "unavailable") return result;
  const { token, share, ratio, reference, difference } = result;
  const magnitude = difference < BigInt(0) ? -difference : difference;
  const numerator = magnitude * BigInt(10_000);
  const percentage = numerator > BigInt(0) && numerator < reference ? "<0.01"
    : difference < BigInt(0) && numerator > reference * BigInt(9_999) ? ">99.99"
    : decimal((numerator + reference / BigInt(2)) / reference, 2, true);
  return {
    status: "calculated" as const, direction: direction(difference), currency: input.tokenCurrency,
    tokenPrice: decimal(token, 18), sharePrice: decimal(share, 18), sharesPerToken: decimal(ratio, 18),
    referencePerToken: decimal(reference, 36), absoluteDifference: decimal(magnitude, 36), percentage,
  };
}

export function calculateTokenPriceGap(input: TokenPriceInputs): TokenPriceGap {
  const result = scaledGap(input);
  if (result.status === "unavailable") return result;
  const { token, reference, difference } = result;
  return {
    status: "calculated",
    direction: direction(difference),
    currency: input.tokenCurrency,
    tokenPrice: Number(token.toString() + "e-18"),
    referencePerToken: Number(reference.toString() + "e-36"),
    differencePerToken: Number(difference.toString() + "e-36"),
    differenceBps: Number(difference) / Number(reference) * 10_000,
  };
}
