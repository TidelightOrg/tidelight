import assert from "node:assert/strict";
import test from "node:test";
import { calculateOptionExpiry } from "../lib/private-options-expiry.ts";

const input = { option: "call", side: "long", strike: "100", premium: "4", fees: "1", prices: "110\n0\n100\n99" };
const run = patch => {
  const answer = calculateOptionExpiry({ ...input, ...patch });
  assert.equal(answer.status, "calculated");
  return answer;
};

test("call and put outcomes use only the supplied prices and include fees for both sides", () => {
  for (const [option, side, outputs, price, best, worst] of [
    ["call", "long", ["-5.00", "-5.00", "-5.00", "5.00"], "105.00", null, "-5.00"],
    ["call", "short", ["3.00", "3.00", "3.00", "-7.00"], "103.00", "3.00", null],
    ["put", "long", ["95.00", "-4.00", "-5.00", "-5.00"], "95.00", "95.00", "-5.00"],
    ["put", "short", ["-97.00", "2.00", "3.00", "3.00"], "97.00", "3.00", "-97.00"],
  ]) {
    const result = run({ option, side });
    assert.equal(result.firstPrice, "110.00");
    assert.deepEqual(result.scenarios.map(row => row.price), ["0.00", "99.00", "100.00", "110.00"]);
    assert.deepEqual(result.scenarios.map(row => row.net), outputs);
    assert.equal(result.scenarios[2].intrinsic, "0.00");
    assert.equal(result.bestNet, best);
    assert.equal(result.worstNet, worst);
    assert.deepEqual(result.breakEven, { kind: "exact", price });
    assert.equal(run({ option, side, prices: price }).scenarios[0].outcome, "flat");
  }
});

test("writers with net zero premium break even over a region; excess costs leave no break-even", () => {
  for (const option of ["call", "put"]) {
    const result = run({ option, side: "short", fees: "4" });
    assert.equal(result.bestNet, "0.00");
    assert.deepEqual(result.breakEven, { kind: option === "call" ? "atOrBelow" : "atOrAbove", price: "100.00" });
    const loss = run({ option, side: "short", fees: "5" });
    assert.deepEqual(loss.breakEven, { kind: "none" });
    assert.equal(loss.bestNet, "-1.00");
    assert.ok(loss.scenarios.every(row => row.outcome === "loss"));
  }
});

test("put boundaries include exactly zero; a negative threshold is not a valid price", () => {
  for (const [side, premium, excess] of [["long", "99", "100"], ["short", "101", "102"]]) {
    const atZero = run({ option: "put", side, premium });
    assert.deepEqual(atZero.breakEven, { kind: "exact", price: "0.00" });
    assert.equal(atZero.scenarios[0].net, "0.00");
    const beyond = run({ option: "put", side, premium: excess });
    assert.deepEqual(beyond.breakEven, { kind: "none" });
    assert.ok(beyond.scenarios.every(row => row.outcome === (side === "long" ? "loss" : "gain")));
    assert.equal(side === "long" ? beyond.bestNet : beyond.worstNet, side === "long" ? "-1.00" : "1.00");
  }
});

test("sub-cent changes are never rounded away or converted to floating point for the outcome", () => {
  const result = run({ strike: "999999999999.00000001", premium: ".00000001", fees: "0", prices: "999999999999.00000003\r\n999999999999.00000002" });
  assert.deepEqual(result.breakEven, { kind: "exact", price: "999999999999.00000002" });
  assert.deepEqual(result.scenarios.map(row => [row.net, row.relativeSize]), [["0.00", 0], ["0.00000001", 100]]);
  const flat = run({ prices: "105" });
  assert.deepEqual(flat.scenarios[0], { price: "105.00", intrinsic: "5.00", net: "0.00", outcome: "flat", relativeSize: 0 });
});

test("blank fees are not zero and malformed, repeated or oversized price lists cannot produce results", () => {
  assert.equal(calculateOptionExpiry(null).status, "invalid");
  for (const [field, values] of Object.entries({
    option: ["", "spread", undefined], side: ["", "covered", false],
    strike: ["0", "-1", "1e10", "1.123456789", 1],
    premium: ["0", " ", "-.5", "1,000", null],
    fees: ["", " ", "-1", "USD", "Infinity", 0],
    prices: ["", " ", "1,000", "99\n\n105", "0\n0.00", "NaN", "9".repeat(370), Array.from({ length: 13 }, (_, i) => i).join("\n"), ["1"]],
  })) {
    for (const value of values) {
      const result = calculateOptionExpiry({ ...input, [field]: value });
      assert.equal(result.status, "invalid");
      assert.equal(result.field, field);
      assert.equal("scenarios" in result, false);
    }
  }
});
