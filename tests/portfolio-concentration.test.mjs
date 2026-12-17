import test from "node:test";
import assert from "node:assert/strict";
import { calculateConcentration, CONCENTRATION_UNITS, MAX_HOLDINGS } from "../lib/portfolio-concentration.ts";

const holding = (label, value, unit = "USD", group = "") => ({ label, value, unit, group });
const a = Object.freeze(holding("A", "10"));
const b = Object.freeze(holding("B", "30"));
const invalid = (rows, issue, index) => {
  const result = calculateConcentration(rows);
  assert.equal(result.issue, issue);
  assert.equal(result.index, index);
  assert.equal(result.status, "invalid");
  assert.ok(!("total" in result || "positions" in result || "groups" in result));
};

test("uses every entered value exactly once, descending by value, no automatic grouping", () => {
  const rows = Object.freeze([a, b, holding("A token", "60.0000")]);
  const result = calculateConcentration(rows);
  assert.equal(result.status, "calculated");
  assert.equal(result.unit, "USD");
  assert.equal(result.total, "100");
  assert.equal(result.groups, null);
  assert.deepEqual(result.positions.map(p => [p.label, p.value, p.percentage, p.width]), [
    ["A token", "60", "60%", 60], ["B", "30", "30%", 30], ["A", "10", "10%", 10],
  ]);
  assert.equal(rows[0], a);
});

test("only matching explicit groups combine; ungrouped labels stay separate from group keys", () => {
  const result = calculateConcentration([
    { ...a, group: "Core " }, { ...b, group: "Core" }, holding("Core", "40"),
    holding("D", "15", "USD", "core"), holding("E", "5", "USD", "__proto__"),
  ]);
  assert.equal(result.total, "100");
  assert.deepEqual(result.groups.map(g => [g.label, g.members, g.percentage]), [
    ["Core", ["A", "B"], "40%"], ["Core", [], "40%"], ["core", ["D"], "15%"], ["__proto__", ["E"], "5%"],
  ]);
  assert.equal(result.positions.length, 5);
  assert.equal(result.positions[0].percentage, "40%");
  const allGrouped = calculateConcentration([{ ...a, group: "主题" }, { ...b, group: "主题" }]);
  assert.equal(allGrouped.groups[0].percentage, "100%");
});

test("pasted space variants do not hide identical groups or duplicate labels", () => {
  const rows = [{ ...a, group: "Core Tech" }, { ...b, group: "Core\u00a0Tech" }];
  assert.deepEqual(calculateConcentration(rows).groups.map(g => [g.label, g.percentage]), [["Core Tech", "100%"]]);
  invalid([holding("Core Tech", "10"), holding("Core\u2009Tech", "20")], "duplicate", 1);
});

test("each currency is exact, including separate stablecoins; no cross-unit fallback", () => {
  for (const unit of CONCENTRATION_UNITS) {
    const first = { ...a, unit };
    for (const other of CONCENTRATION_UNITS) {
      const rows = [first, { ...b, unit: other }];
      if (unit === other) assert.equal(calculateConcentration(rows).unit, unit);
      else invalid(rows, "mixed", 1);
    }
  }
  for (const unit of ["usd", " USDT", "BTC", "USD\n", "", null, "USD/USDC"]) invalid([a, { ...b, unit }], "unit", 1);
});

test("rejects incomplete, duplicated, hidden or malformed labels without partial results", () => {
  for (const rows of [[], [a], null, Array(MAX_HOLDINGS + 1)]) invalid(rows, "length", 0);
  for (const label of ["", " ", undefined, "\u202eX", "foo\nbar", "a".repeat(41), "🙂", null]) {
    invalid([a, { ...b, label }], "label", 1);
  }
  for (const group of [" \u200b", null, "a".repeat(41), "\u2066X"]) invalid([a, { ...b, group }], "group", 1);
  invalid([a, { ...b, label: " a " }], "duplicate", 1);
  invalid([holding("É  X", "1"), holding("E\u0301 x", "2")], "duplicate", 1);
  invalid([a, null], "label", 1);
});

test("requires positive plain decimal values within the supported precision", () => {
  for (const value of [0, "0", "000.00", "-2", "+2", "1.", ".4", " 3", "1e5", "3,000", "$12", "1\n", "NaN",
    "Infinity", "0.000000001", "1000000000000", 3, null, undefined]) invalid([a, { ...b, value }], "value", 1);
});

test("preserves the smallest fraction at the cap and never claims a false 0% or 100%", () => {
  const rows = Array.from({ length: MAX_HOLDINGS - 1 }, (_, i) => holding("Position " + i, "999999999999.99999999"));
  const full = calculateConcentration([...rows, holding("Last", "0.00000001")]);
  assert.equal(full.total, "10999999999999.9999999");
  const result = calculateConcentration([rows[0], holding("Small", "0.00000001")]);
  assert.equal(result.total, "1000000000000");
  assert.deepEqual(result.positions.map(p => p.percentage), [">99.99%", "<0.01%"]);
  const halfBp = calculateConcentration([holding("One", "1"), holding("Rest", "19999")]);
  assert.deepEqual(halfBp.positions.map(p => p.percentage), [">99.99%", "0.01%"]);
});

test("stable equal values and independently rounded percentages", () => {
  const rows = ["C", "B", "A"].map(label => holding(label, "000.100"));
  const result = calculateConcentration(rows);
  assert.equal(result.total, "0.3");
  assert.deepEqual(result.positions.map(p => [p.label, p.percentage]), [["C", "33.33%"], ["B", "33.33%"], ["A", "33.33%"]]);
});
