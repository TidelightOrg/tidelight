import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { indexMarketInstruments, marketInstrumentId } from "../../sdk/typescript/src/instruments.ts";

const nullableText = z.string().nullable();
const evidence = z.strictObject({
  kind: z.string(),
  sourceUrl: z.string(),
  observedAt: z.string(),
  providerTimestamp: nullableText,
  effectiveAt: nullableText,
  publisher: nullableText.optional(),
  recordId: nullableText.optional(),
  contentDigest: nullableText.optional(),
});
const instrument = z.strictObject({
  providerId: z.string(),
  venueId: nullableText,
  venueProductId: nullableText,
  nativeInstrumentId: z.string(),
  id: z.string(),
  instrumentType: z.string(),
  underlying: z.strictObject({ assetId: z.string(), symbol: z.string(), assetClass: z.string() }).nullable(),
  quoteCurrency: nullableText,
  settlementCurrency: nullableText,
  baseUnit: nullableText,
  priceUnit: nullableText,
  venueStatus: nullableText,
  riskFlags: z.array(z.string()),
  evidence: z.array(evidence).min(1),
});
const fixtureResult = data => z.strictObject({ source: z.literal("local-fixtures"), data });

function listing(venueId, venueProductId, mapped) {
  const identity = { providerId: "example", venueId, venueProductId, nativeInstrumentId: "XYZ/USD" };
  return {
    schemaVersion: "tidelight.market-instrument/v1", ...identity, id: marketInstrumentId(identity),
    instrumentType: mapped ? "stock_token" : "unknown",
    underlying: mapped ? { assetId: "example:issuer-42", symbol: "XYZ", assetClass: "equity" } : null,
    riskFlags: mapped ? ["tokenized", "eligibility_unverified"] : ["underlying_unverified", "eligibility_unverified"],
    contract: null, sector: null, quoteCurrency: "USD", settlementCurrency: null, venueStatus: null,
    evidence: [{
      kind: "catalog", sourceUrl: "https://" + venueId + ".example/listings",
      observedAt: "2026-12-14T12:00:00Z", providerTimestamp: null, effectiveAt: null,
    }],
  };
}

function response(data) {
  const structuredContent = { source: "local-fixtures", data };
  return { structuredContent, content: [{ type: "text", text: JSON.stringify(structuredContent) }] };
}

export async function withLocalInstrumentClient(run, descriptors) {
  const index = indexMarketInstruments(descriptors ?? [
    listing("north", "SPOT", true), listing("south", "SPOT", true), listing("south", "SWAP", false),
  ]);
  const server = new McpServer({ name: "instrument-fixtures", version: "1.0.0" });
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const segment = z.string().max(128).regex(/\S/);
  server.registerTool("fixture_lookup_instrument", {
    description: "Find one synthetic instrument by its full identity. A missing match returns null.",
    annotations,
    inputSchema: z.strictObject({
      providerId: segment, venueId: segment.nullable(), venueProductId: segment.nullable(), nativeInstrumentId: segment,
    }),
    outputSchema: fixtureResult(instrument.nullable()),
  }, identity => response(index.get(identity)));
  server.registerTool("fixture_list_related", {
    description: "Find synthetic listings mapped explicitly to one asset, not equivalent or tradable instruments.",
    annotations,
    inputSchema: z.strictObject({ assetId: segment }),
    outputSchema: fixtureResult(z.array(instrument)),
  }, ({ assetId }) => response(index.forUnderlying(assetId)));

  const client = new Client({ name: "local-instrument-example", version: "1.0.0" });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return await run(client);
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}
