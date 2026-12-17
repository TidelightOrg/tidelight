import { getBitgetCatalogObservation } from "../lib/bitget-instrument-catalog.ts";
import { applyBitgetCatalogObservation } from "../lib/bitget-listing-observations.ts";
import { compareBitgetLocalState } from "./lib/bitget-listing-local-state.mjs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--state" || !args[1]?.endsWith(".json"))) {
  console.error("Usage: node --experimental-strip-types scripts/check-bitget-listing-observations.mjs [--state path/to/private-state.json]");
  process.exitCode = 2;
} else {
  const observe = async previous => applyBitgetCatalogObservation(previous, await getBitgetCatalogObservation({ forceRefresh: true }), Date.now());
  try {
    const stateful = args.length ? await compareBitgetLocalState(args[1], observe) : null;
    const result = stateful?.result ?? await observe(null);
    const statusCounts = {};
    for (const event of result.events) {
      const key = event.category + ":" + event.status;
      statusCounts[key] = (statusCounts[key] ?? 0) + 1;
    }
    console.log(JSON.stringify({
      sources: result.sources,
      evidenceClocks: result.state.clocks,
      statusCounts,
      ...(stateful ? {
        saved: stateful.saved, baselineScopes: stateful.baselineScopes,
        changeCount: stateful.changes.length, changes: stateful.changes.slice(0, 100),
      } : {}),
      confirmedDelistings: 0,
      note: "First seen does not mean newly listed. Offline or absence does not confirm delisting.",
    }, null, 2));
    if (Object.values(result.sources).every(status => status !== "available")) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "The observation failed.");
    process.exitCode = 1;
  }
}
