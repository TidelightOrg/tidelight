export const CONCENTRATION_UNITS = ["USD", "USDT", "USDC", "EUR", "GBP", "NGN", "CAD", "JPY", "CNY", "HKD", "INR"] as const;
export const MAX_HOLDINGS = 12;

export type Holding = { label: string; value: string; unit: string; group: string };
export type HoldingIssue = "length" | "label" | "duplicate" | "value" | "unit" | "mixed" | "group";
export type Allocation = {
  label: string;
  members: string[];
  value: string;
  percentage: string;
  width: number;
};
type Exposure = { label: string; members: string[]; amount: bigint };

function invalid(index: number, field: keyof Holding, issue: HoldingIssue) {
  return { status: "invalid" as const, index, field, issue };
}

const forbidden = new RegExp("[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}]", "u");
const spacing = new RegExp("\\p{Zs}", "gu");
const visible = new RegExp("[\\p{L}\\p{N}]", "u");

function cleanLabel(text: unknown) {
  if (typeof text !== "string" || text.length > 40 || forbidden.test(text)) return null;
  const name = text.trim().normalize("NFC").replace(spacing, " ");
  return !name || visible.test(name) ? name : null;
}

function formatAmount(amount: bigint) {
  const digits = amount.toString().padStart(9, "0");
  const fraction = digits.slice(-8).replace(/0+$/, "");
  return digits.slice(0, -8) + (fraction ? "." + fraction : "");
}

function allocate(rows: Exposure[], total: bigint): Allocation[] {
  return rows.sort((a, b) => a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1)
    .map(({ label, members, amount }) => {
      const bp = Number((amount * BigInt(10000) + total / BigInt(2)) / total);
      const percentage = bp === 0 ? "<0.01%" : bp === 10000 && amount < total ? ">99.99%" :
        String(bp / 100) + "%";
      return { label, members, value: formatAmount(amount), percentage, width: bp / 100 };
    });
}

export function calculateConcentration(holdings: readonly Holding[]) {
  if (!Array.isArray(holdings) || holdings.length < 2 || holdings.length > MAX_HOLDINGS) {
    return invalid(0, "label", "length");
  }
  const names = new Set<string>();
  const positions: Exposure[] = [];
  const groups = new Map<string, Exposure>();
  let total = BigInt(0);
  let unit = "";
  let hasGroups = false;
  for (let i = 0; i < holdings.length; i += 1) {
    const row = holdings[i];
    const label = cleanLabel(row?.label);
    if (!label) return invalid(i, "label", "label");
    const normalized = label.replace(/\s+/g, " ").toLowerCase();
    if (names.has(normalized)) return invalid(i, "label", "duplicate");
    names.add(normalized);
    const group = cleanLabel(row.group);
    if (group === null) return invalid(i, "group", "group");
    if (!CONCENTRATION_UNITS.some(code => code === row.unit)) return invalid(i, "unit", "unit");
    if (unit && row.unit !== unit) return invalid(i, "unit", "mixed");
    unit = row.unit;
    if (typeof row.value !== "string" || !/^[0-9]{1,12}(?:\.[0-9]{1,8})?$/.test(row.value)) {
      return invalid(i, "value", "value");
    }
    const [whole, fraction = ""] = row.value.split(".");
    const amount = BigInt(whole + fraction.padEnd(8, "0"));
    if (amount === BigInt(0)) return invalid(i, "value", "value");
    total += amount;
    positions.push({ label, members: [], amount });
    const key = group ? "group:" + group : "position:" + i;
    const exposure = groups.get(key) ?? { label: group || label, members: [], amount: BigInt(0) };
    exposure.amount += amount;
    if (group) {
      hasGroups = true;
      exposure.members.push(label);
    }
    groups.set(key, exposure);
  }
  return {
    status: "calculated" as const,
    unit,
    total: formatAmount(total),
    positions: allocate(positions, total),
    groups: hasGroups ? allocate(Array.from(groups.values()), total) : null,
  };
}
