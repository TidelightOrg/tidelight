const UNIT = BigInt(1_000_000);
const START = BigInt(100);
export const MAX_RESET_DAYS = 10;
export type DailyTarget = 2 | 3;
export type ResetValues = { asset: string; long: string; inverse: string };

function dailyFraction(text: string) {
  if (typeof text !== "string" || text.length > 16) return null;
  const normalized = text.trim().replace(/^−/, "-");
  if (!/^[+-]?(?:\d{1,3}(?:\.\d{0,4})?|\.\d{1,4})$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.replace(/^[+-]/, "").split(".");
  const magnitude = BigInt((whole || "0") + fraction.padEnd(4, "0"));
  return normalized.startsWith("-") ? -magnitude : magnitude;
}

function decimal(value: bigint, places: number) {
  const digits = (value < BigInt(0) ? -value : value).toString().padStart(places + 1, "0");
  if (!places) return value.toString();
  const fraction = digits.slice(-places).replace(/0+$/, "");
  return (value < BigInt(0) ? "-" : "") + digits.slice(0, -places) + (fraction ? "." + fraction : "");
}

export function calculateDailyReset(days: readonly string[], target: DailyTarget) {
  if (!Array.isArray(days) || !days.length || days.length > MAX_RESET_DAYS || (target !== 2 && target !== 3)) {
    return { status: "invalid", reason: "invalid_scenario", index: null } as const;
  }
  const multiple = BigInt(target);
  const path: ResetValues[] = [{ asset: "100", long: "100", inverse: "100" }];
  let asset = START;
  let long = START;
  let inverse = START;
  let scale = BigInt(1);
  for (let index = 0; index < days.length; index++) {
    const change = dailyFraction(days[index]);
    if (change === null) return { status: "invalid", reason: "invalid_return", index } as const;
    const daily = change * multiple;
    if (daily >= UNIT || daily <= -UNIT) {
      return { status: "invalid", reason: "limit_reached", index } as const;
    }
    asset *= UNIT + change;
    long *= UNIT + daily;
    inverse *= UNIT - daily;
    scale *= UNIT;
    const places = 6 * (index + 1);
    path.push({ asset: decimal(asset, places), long: decimal(long, places), inverse: decimal(inverse, places) });
  }
  const places = 6 * days.length;
  const principal = START * scale;
  const underlyingChange = asset - principal;
  const simple = multiple * underlyingChange;
  return {
    status: "calculated",
    target,
    path,
    returns: {
      asset: decimal(underlyingChange, places),
      long: decimal(long - principal, places),
      inverse: decimal(inverse - principal, places),
    },
    simple: {
      long: decimal(simple, places),
      inverse: decimal(-simple, places),
    },
    differencePoints: {
      long: decimal(long - principal - simple, places),
      inverse: decimal(inverse - principal + simple, places),
    },
  } as const;
}
