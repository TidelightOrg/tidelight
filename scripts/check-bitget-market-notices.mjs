import { scanBitgetMarketNotices } from "../lib/bitget-market-notices.ts";

const [scope, from, through, ...extra] = process.argv.slice(2);
const allowed = ["listing", "delisting", "stock_futures_updates"];
function parseUtc(value) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(value ?? "")) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19) ? time : null;
}
const startMs = parseUtc(from);
const endMs = parseUtc(through);
if (!allowed.includes(scope) || startMs === null || endMs === null || extra.length) {
  process.stderr.write("Usage: node scripts/check-bitget-market-notices.mjs <listing|delisting|stock_futures_updates> <UTC start> <UTC end>\n");
  process.exitCode = 2;
} else {
  const output = await scanBitgetMarketNotices({ scope, startMs, endMs });
  process.stdout.write(JSON.stringify(output, null, 2) + "\n");
  if (output.status === "partial" || output.status === "unavailable") process.exitCode = 1;
}
