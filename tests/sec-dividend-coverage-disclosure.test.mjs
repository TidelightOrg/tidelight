import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [component, fundamentals, styles] = await Promise.all([
  readFile(new URL("../app/ui/asset-detail.tsx", import.meta.url), "utf8"),
  readFile(new URL("../lib/sec-fundamentals.ts", import.meta.url), "utf8"),
  readFile(new URL("../app/stock-market.css", import.meta.url), "utf8"),
]);

test("Dividend history explains its SEC XBRL coverage limits", () => {
  assert.match(component, /className="dividend-coverage-note" role="note"/);
  assert.match(component, /up to 12 compatible per-share facts from SEC XBRL 10-Q and 10-K filings/i);
  assert.match(component, /Coverage varies by issuer and may be incomplete/i);
  assert.match(component, /do not identify record, ex-dividend, or payment dates/i);
  assert.match(styles, /\.dividend-coverage-note\{[^}]*color:var\(--text\)[^}]*font-size:10px[^}]*line-height:1\.6/);

  assert.match(fundamentals, /\["CommonStockDividendsPerShareCashPaid", "CommonStockDividendsPerShareDeclared"\]/);
  assert.match(fundamentals, /\["10-Q", "10-K"\]/);
  assert.match(fundamentals, /\.slice\(0, 12\)/);
});
