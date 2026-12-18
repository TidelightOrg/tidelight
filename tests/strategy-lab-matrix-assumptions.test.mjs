import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = readFileSync(new URL("../app/ui/strategy-lab.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
});

function EmptyPanel() { return null; }

function renderMatrix(market, versions) {
  const matrix = versions.map((schemaVersion, index) => ({
    id: index,
    symbol: market === "SPOT" ? "RNVDAUSDT" : "NVDAUSDT",
    assetName: "NVIDIA",
    interval: "4H",
    parameters: { experimentManifest: schemaVersion == null ? undefined : { schemaVersion } },
    test: { totalReturnPct: 2, maxDrawdownPct: 1, trades: 1, winRatePct: 100 },
  }));
  let arrayStateCount = 0;
  function load(id) {
    if (id === "react") return { useState(value) {
      return [Array.isArray(value) && arrayStateCount++ === 0 ? matrix : value, () => {}];
    } };
    if (id === "next/navigation") return { useRouter: () => ({}) };
    if (id === "@/lib/backtest") return { BACKTEST_STRATEGY: "rule", ALPHA_STRATEGIES: { rule: { label: "Rule", description: "Rule" } } };
    if (id === "@/lib/bitget-market") return { STOCK_PERP_UNIVERSE: ["NVDAUSDT"] };
    if (id === "@/lib/alpha-matrix") return { hasAlignedHoldout: () => false };
    if (id === "next/link" || id.startsWith("@/app/ui/")) return { default: EmptyPanel };
    return {};
  }
  const moduleRecord = { exports: {} };
  new Function("require", "module", "exports", "React", outputText)(load, moduleRecord, moduleRecord.exports, React);
  const html = renderToStaticMarkup(React.createElement(moduleRecord.exports.default, { signedIn: true, initialRuns: [], initialMarketCategory: market }));
  const note = html.match(/<p class="strategy-history-note matrix-note">([^<]*)<\/p>/)?.[1];
  assert.ok(note?.includes("not a rotation portfolio"));
  return note;
}

test("Strategy Lab matrix states which assumptions its displayed replay versions used", () => {
  assert.match(renderMatrix("USDT-FUTURES", [4, 4]), /contract terms.*modeled mark-low liquidation close.*not exact settlement ticks/);
  assert.match(renderMatrix("USDT-FUTURES", [4, 3]), /mix model versions/);
  assert.match(renderMatrix("USDT-FUTURES", [3, undefined]), /do not show the v4 contract, margin, and liquidation model/);
  assert.doesNotMatch(renderMatrix("SPOT", [undefined]), /funding|liquidation|perpetual/i);
});
