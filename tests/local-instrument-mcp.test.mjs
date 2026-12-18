import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { withLocalInstrumentClient } from "../scripts/lib/local-instrument-tools.mjs";

const identity = { providerId: "example", venueId: "north", venueProductId: "SPOT", nativeInstrumentId: "XYZ/USD" };
const lookup = (client, args) => client.callTool({ name: "fixture_lookup_instrument", arguments: args });
const related = (client, assetId) => client.callTool({ name: "fixture_list_related", arguments: { assetId } });

test("MCP demo uses only two local read-only tools and returns named evidence without a fetch", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Fixture demo must not fetch."); });
  await withLocalInstrumentClient(async client => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["fixture_list_related", "fixture_lookup_instrument"]);
    for (const tool of tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.annotations.openWorldHint, false);
      assert.equal(tool.outputSchema.type, "object");
      assert.deepEqual(tool.outputSchema.required, ["source", "data"]);
      assert.equal(tool.outputSchema.properties.source.const, "local-fixtures");
      assert.equal(tool.outputSchema.additionalProperties, false);
      const data = tool.outputSchema.properties.data;
      const row = tool.name === "fixture_lookup_instrument"
        ? data.anyOf.find(variant => variant.type === "object")
        : data.items;
      assert.equal(row.additionalProperties, false);
      assert.ok(row.required.includes("venueProductId"));
      const clocks = row.properties.evidence.items;
      assert.ok(clocks.required.includes("observedAt"));
      assert.ok(clocks.required.includes("providerTimestamp"));
      assert.ok(clocks.required.includes("effectiveAt"));
      if (tool.name === "fixture_lookup_instrument") assert.ok(data.anyOf.some(variant => variant.type === "null"));
      else assert.equal(data.type, "array");
    }
    const result = await lookup(client, identity);
    assert.ok(!result.isError);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(result.structuredContent.source, "local-fixtures");
    const row = result.structuredContent.data;
    assert.equal(row.id, "example:north:SPOT:XYZ%2FUSD");
    assert.equal(row.evidence[0].sourceUrl, "https://north.example/listings");
    assert.equal(row.evidence[0].providerTimestamp, null);
    assert.equal(row.evidence[0].effectiveAt, null);
    assert.ok(!("price" in row) && !("lastPrice" in row) && !("rawProviderRecord" in row));
    assert.equal((await client.callTool({ name: "tidelight_start_company_research", arguments: {} })).isError, true);
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test("shared symbols never substitute for product identity or a confirmed asset mapping", async () => {
  await withLocalInstrumentClient(async client => {
    const result = await related(client, "example:issuer-42");
    assert.deepEqual(result.structuredContent.data.map(row => row.id), ["example:north:SPOT:XYZ%2FUSD", "example:south:SPOT:XYZ%2FUSD"]);
    const unknown = await lookup(client, { ...identity, venueId: "south", venueProductId: "SWAP" });
    assert.equal(unknown.structuredContent.data.underlying, null);
    assert.equal((await lookup(client, { ...identity, venueProductId: "SWAP" })).structuredContent.data, null);
    assert.equal((await lookup(client, { ...identity, nativeInstrumentId: "xyz/usd" })).structuredContent.data, null);
    assert.deepEqual((await related(client, "example:unknown")).structuredContent.data, []);
    assert.equal((await related(client, "XYZ")).isError, true);
    assert.equal((await lookup(client, { ticker: "XYZ" })).isError, true);
    assert.equal((await lookup(client, { ...identity, url: "https://other.example" })).isError, true);
  });
});

test("documented command prints the fixture comparison with no credentials", () => {
  const script = fileURLToPath(new URL("../scripts/demo-instrument-mcp.mjs", import.meta.url));
  const output = JSON.parse(execFileSync(process.execPath, [script], { env: {}, encoding: "utf8", timeout: 15000 }));
  assert.equal(output.source, "local-fixtures");
  assert.equal(output.exact, "example:north:SPOT:XYZ%2FUSD");
  assert.equal(output.related.length, 2);
  assert.equal(output.missing, null);
});
