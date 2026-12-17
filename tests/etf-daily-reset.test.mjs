import assert from "node:assert/strict";
import test from "node:test";
import { calculateDailyReset, MAX_RESET_DAYS } from "../lib/etf-daily-reset.ts";

test("a round trip for the asset is not a round trip for either daily fund", () => {
  const result = calculateDailyReset(["-20", "+25"], 2);
  assert.equal(result.status, "calculated");
  assert.deepEqual(result.path, [
    { asset: "100", long: "100", inverse: "100" },
    { asset: "80", long: "60", inverse: "140" },
    { asset: "100", long: "90", inverse: "70" },
  ]);
  assert.deepEqual(result.returns, { asset: "0", long: "-10", inverse: "-30" });
  assert.deepEqual(result.simple, { long: "0", inverse: "0" });
  assert.deepEqual(result.differencePoints, { long: "-10", inverse: "-30" });
  const flat = calculateDailyReset(["0", "0"], 2);
  assert.deepEqual(flat.returns, { asset: "0", long: "0", inverse: "0" });
});

test("the SEC's down 10%, up 10% example produces -1% on the benchmark and -4% at twice daily", () => {
  const result = calculateDailyReset(["-10", "10"], 2);
  assert.deepEqual(result.returns, { asset: "-1", long: "-4", inverse: "-4" });
  assert.deepEqual(result.simple, { long: "-2", inverse: "2" });
  assert.deepEqual(result.differencePoints, { long: "-2", inverse: "-6" });
});

test("trending returns may compound above the simple multiple; no baked-in loss assumption", () => {
  const doses = Object.freeze(["10", "10"]);
  const result = calculateDailyReset(doses, 3);
  assert.deepEqual(result.returns, { asset: "21", long: "69", inverse: "-51" });
  assert.deepEqual(result.simple, { long: "63", inverse: "-63" });
  assert.deepEqual(result.differencePoints, { long: "6", inverse: "12" });
  assert.deepEqual(calculateDailyReset(["10", "-20"], 3).returns, calculateDailyReset(["-20", "10"], 3).returns);
});

test("one day exactly matches the target; decimal strings never round during compounding", () => {
  assert.deepEqual(calculateDailyReset([" −.1250 "], 3).returns, { asset: "-0.125", long: "-0.375", inverse: "0.375" });
  assert.deepEqual(calculateDailyReset([".0001", "-0.0001"], 2).returns, {
    asset: "-0.0000000001", long: "-0.0000000004", inverse: "-0.0000000004",
  });
  assert.deepEqual(calculateDailyReset(["-0"], 3).returns, { asset: "0", long: "0", inverse: "0" });
  assert.equal(calculateDailyReset(Array(MAX_RESET_DAYS).fill("1"), 2).path.length, MAX_RESET_DAYS + 1);
});

test("the first wipeout on either side stops the comparison rather than displaying negative or resurrected NAV", () => {
  for (const [target, invalidValue] of [[2, "50"], [2, "-50"], [2, "-51"], [3, "-33.3334"], [3, "33.3334"], [3, "100"]]) {
    const result = calculateDailyReset(["5", invalidValue, "5"], target);
    assert.deepEqual(result, { status: "invalid", reason: "limit_reached", index: 1 });
    assert.ok(!("returns" in result));
  }
  assert.equal(calculateDailyReset(["33.3333"], 3).path[1].inverse, "0.0001");
  assert.equal(calculateDailyReset(["-49.9999"], 2).path[1].long, "0.0002");
});

test("bad data, hidden precision and invalid lengths never produce a partial result", () => {
  for (const entry of ["", "   ", ".","+", "0x10", "NaN", "Infinity", "1e2", "1,5", "3%", "1.00001", "1".repeat(100), null, 4, {}, undefined]) {
    assert.deepEqual(calculateDailyReset(["0", entry], 2), { status: "invalid", reason: "invalid_return", index: 1 });
  }
  for (const invalid of [[], Array(MAX_RESET_DAYS + 1).fill("1"), undefined, null, "1"]) {
    assert.equal(calculateDailyReset(invalid, 2).reason, "invalid_scenario");
  }
  for (const invalidTarget of [0, 1, -2, 4, "2", NaN]) {
    assert.equal(calculateDailyReset(["2"], invalidTarget).reason, "invalid_scenario");
  }
});
