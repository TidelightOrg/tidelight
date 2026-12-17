import { withLocalInstrumentClient } from "./lib/local-instrument-tools.mjs";

await withLocalInstrumentClient(async client => {
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError || result.structuredContent?.source !== "local-fixtures") throw new Error("Local instrument lookup failed.");
    return result.structuredContent.data;
  };
  const identity = { providerId: "example", venueId: "north", venueProductId: "SPOT", nativeInstrumentId: "XYZ/USD" };
  const exact = await call("fixture_lookup_instrument", identity);
  const related = await call("fixture_list_related", { assetId: "example:issuer-42" });
  const missing = await call("fixture_lookup_instrument", { ...identity, venueProductId: "SWAP" });
  console.log(JSON.stringify({
    source: "local-fixtures", tools, exact: exact.id, evidence: exact.evidence,
    related: related.map(row => row.id), missing,
  }, null, 2));
});
