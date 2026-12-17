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
  | { status: "scaled"; token: bigint; reference: bigint; difference: bigint } {
  const token = scaledAmount(input.tokenPrice);
  const share = scaledAmount(input.sharePrice);
  const ratio = scaledAmount(input.sharesPerToken);
  if (!token || !share || !ratio) return { status: "unavailable", reason: "invalid_amount" };
  if (typeof input.tokenCurrency !== "string" || !/^[A-Z]{3,8}$/.test(input.tokenCurrency)
    || input.tokenCurrency !== input.shareCurrency) {
    return { status: "unavailable", reason: "currency_mismatch" };
  }
  const reference = share * ratio;
  return { status: "scaled", token, reference, difference: token * SCALE - reference };
}

export function tokenPriceGapBand(input: TokenPriceInputs, thresholdBps: number) {
  if (!Number.isSafeInteger(thresholdBps) || thresholdBps < 1 || thresholdBps >= 10_000) return null;
  const result = scaledGap(input);
  if (result.status !== "scaled") return null;
  const numerator = result.difference * BigInt(10_000);
  const boundary = result.reference * BigInt(thresholdBps);
  return numerator >= boundary ? "premium" : numerator <= -boundary ? "discount" : "inside";
}

export function calculateTokenPriceGap(input: TokenPriceInputs): TokenPriceGap {
  const result = scaledGap(input);
  if (result.status === "unavailable") return result;
  const { token, reference, difference } = result;
  return {
    status: "calculated",
    direction: difference === BigInt(0) ? "parity" : difference > BigInt(0) ? "premium" : "discount",
    currency: input.tokenCurrency,
    tokenPrice: Number(token.toString() + "e-18"),
    referencePerToken: Number(reference.toString() + "e-36"),
    differencePerToken: Number(difference.toString() + "e-36"),
    differenceBps: Number(difference) / Number(reference) * 10_000,
  };
}
