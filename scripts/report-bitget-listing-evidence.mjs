import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { buildBitgetListingEvidenceReport } from "../lib/bitget-listing-evidence-report.ts";

const byteLimits = { state: 16 * 1024 ** 2, notice: 1024 ** 2 };
const args = process.argv.slice(2);
function utc(value) {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value && ms <= Date.now() ? ms : null;
}
function unchanged(a, b) {
  return b.isFile() && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}
async function readLocalJson(path, label) {
  try {
    if (typeof path !== "string" || !path.endsWith(".json")) throw new Error();
    const start = await lstat(path);
    if (!start.isFile() || start.isSymbolicLink() || start.size > byteLimits[label]) throw new Error();
    const fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      if (!unchanged(start, await fd.stat())) throw new Error();
      const buffer = Buffer.allocUnsafe(start.size + 1);
      let count = 0;
      while (count < buffer.length) {
        const { bytesRead } = await fd.read(buffer, count, buffer.length - count, count);
        if (!bytesRead) break;
        count += bytesRead;
      }
      if (count !== start.size || !unchanged(start, await fd.stat())) throw new Error();
      return JSON.parse(buffer.subarray(0, count).toString("utf8"));
    } finally { await fd.close(); }
  } catch { throw new Error(`The ${label} file is not a stable, bounded local JSON file.`); }
}
const [receivedAsOf, asOf, receivedState, statePath, ...noticePaths] = args;
if (receivedAsOf !== "--as-of" || utc(asOf) === null || receivedState !== "--state"
    || !statePath?.endsWith(".json") || noticePaths.length < 1 || noticePaths.length > 6 || noticePaths.some(path => !path.endsWith(".json"))) {
  console.error("Usage: node scripts/report-bitget-listing-evidence.mjs --as-of <YYYY-MM-DDTHH:mm:ss.sssZ> --state <catalog-state.json> <notice-scan.json> [another-scan.json …]");
  process.exitCode = 2;
} else {
  try {
    const [state, ...scans] = await Promise.all([readLocalJson(statePath, "state"), ...noticePaths.map(path => readLocalJson(path, "notice"))]);
    if (state === null) throw new Error("Provide a populated Tidelight catalog state file.");
    const report = buildBitgetListingEvidenceReport({ scans, state, asOfMs: utc(asOf) });
    console.log(JSON.stringify(report, null, 2));
    if (report.omitted.invalidNotices || report.omitted.conflictingNoticeIds
      || report.coverage.some(scan => scan.status === "partial" || scan.status === "unavailable")) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "The local report could not be built.");
    process.exitCode = 1;
  }
}
