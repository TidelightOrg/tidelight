import { getBitgetCatalogObservation } from "../lib/bitget-instrument-catalog.ts";
import { applyBitgetCatalogObservation } from "../lib/bitget-listing-observations.ts";

const catalog = await getBitgetCatalogObservation({ forceRefresh: true });
const result = applyBitgetCatalogObservation(null, catalog, Date.now());
const statusCounts = {};
for (const event of result.events) {
  const key = event.category + ":" + event.status;
  statusCounts[key] = (statusCounts[key] ?? 0) + 1;
}
console.log(JSON.stringify({
  sources: result.sources,
  evidenceClocks: result.state.clocks,
  statusCounts,
  confirmedDelistings: 0,
  note: "One catalog observation. First seen does not mean newly listed. Offline or absence does not confirm delisting.",
}, null, 2));
if (Object.values(result.sources).every(status => status !== "available")) process.exitCode = 1;
