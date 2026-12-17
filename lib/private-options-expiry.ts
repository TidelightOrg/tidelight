export type ExpiryInputs = {
  option: "" | "call" | "put";
  side: "" | "long" | "short";
  strike: string;
  premium: string;
  fees: string;
  prices: string;
};

type ExpiryBreakEven =
  | { kind: "none" }
  | { kind: "exact" | "atOrBelow" | "atOrAbove"; price: string };

type ExpiryRow = {
  price: string;
  intrinsic: string;
  net: string;
  outcome: "gain" | "loss" | "flat";
  relativeSize: number;
};

export type ExpiryResult =
  | { status: "invalid"; field: keyof ExpiryInputs; message: string }
  | {
      status: "calculated";
      side: "long" | "short";
      option: "call" | "put";
      strike: string;
      premium: string;
      fees: string;
      firstPrice: string;
      bestNet: string | null;
      worstNet: string | null;
      breakEven: ExpiryBreakEven;
      scenarios: ExpiryRow[];
    };

const zero = BigInt(0);
const magnitude = (n: bigint) => n < zero ? -n : n;
const positive = (n: bigint) => n > zero ? n : zero;

function usd(text: string): bigint | null {
  if (typeof text !== "string" || text.length > 24) return null;
  const value = text.trim();
  if (!/^(?:\d{1,12}(?:\.\d{1,8})?|\.\d{1,8})$/.test(value)) return null;
  const [whole, decimals = ""] = value.split(".");
  return BigInt((whole || "0") + decimals.padEnd(8, "0"));
}

function decimal(n: bigint) {
  const digits = magnitude(n).toString().padStart(9, "0");
  const fractional = digits.slice(-8).replace(/0+$/, "").padEnd(2, "0");
  return (n < zero ? "-" : "") + digits.slice(0, -8) + "." + fractional;
}

function breakEven(call: boolean, strike: bigint, required: bigint): ExpiryBreakEven {
  if (required < zero) return { kind: "none" };
  if (required === zero) return { kind: call ? "atOrBelow" : "atOrAbove", price: decimal(strike) };
  const price = call ? strike + required : strike - required;
  return price < zero ? { kind: "none" } : { kind: "exact", price: decimal(price) };
}

const invalid = (field: keyof ExpiryInputs, message: string): ExpiryResult => ({ status: "invalid", field, message });

export function calculateOptionExpiry(input: ExpiryInputs): ExpiryResult {
  if (!input || (input.option !== "call" && input.option !== "put")) return invalid("option", "Choose a call or a put.");
  if (input.side !== "long" && input.side !== "short") return invalid("side", "Choose the holder or writer side.");
  const strike = usd(input.strike);
  if (!strike) return invalid("strike", "Enter a positive strike price in USD.");
  const premium = usd(input.premium);
  if (!premium) return invalid("premium", "Enter the assumed positive premium per share in USD.");
  const fees = usd(input.fees);
  if (fees === null) return invalid("fees", "Enter total fees per share in USD. Enter 0 only if you assume no fees.");
  if (typeof input.prices !== "string" || input.prices.length > 360) return invalid("prices", "Use up to 12 prices, one per line.");
  const lines = input.prices.trim().split(/\r?\n/);
  const prices = lines.map(usd);
  const unique = new Set<bigint>();
  for (const price of prices) {
    if (price === null) return invalid("prices", "Enter a nonnegative USD price on each line. Use a decimal point and no commas.");
    if (unique.has(price)) return invalid("prices", "Use each price once.");
    if (unique.size === 12) return invalid("prices", "Use up to 12 prices, one per line.");
    unique.add(price);
  }
  const first = prices[0];
  if (first === null || first === undefined) return invalid("prices", "Enter an underlying price at expiry.");

  const call = input.option === "call";
  const long = input.side === "long";
  const required = long ? premium + fees : premium - fees;
  const netAt = (intrinsic: bigint) => long ? intrinsic - required : required - intrinsic;
  const outOfMoney = decimal(netAt(zero));
  const atZero = decimal(netAt(strike));
  const rows = [...unique].sort((a, b) => a === b ? 0 : a < b ? -1 : 1).map(price => {
    const intrinsic = positive(call ? price - strike : strike - price);
    return { price, intrinsic, net: netAt(intrinsic) };
  });
  const largest = rows.reduce((n, row) => magnitude(row.net) > n ? magnitude(row.net) : n, zero);
  return {
    status: "calculated",
    option: input.option,
    side: input.side,
    strike: decimal(strike),
    premium: decimal(premium),
    fees: decimal(fees),
    firstPrice: decimal(first),
    bestNet: long ? call ? null : atZero : outOfMoney,
    worstNet: long ? outOfMoney : call ? null : atZero,
    breakEven: breakEven(call, strike, required),
    scenarios: rows.map(({ price, intrinsic, net }) => ({
      price: decimal(price),
      intrinsic: decimal(intrinsic),
      net: decimal(net),
      outcome: net === zero ? "flat" : net < zero ? "loss" : "gain",
      relativeSize: largest === zero ? 0 : Number(magnitude(net) * BigInt(10000) / largest) / 100,
    })),
  };
}
