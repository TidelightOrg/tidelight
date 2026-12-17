import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lookupExample } from "../app/developers/packages/instrument-lookup.ts";
import { resolveServiceHostRoute } from "../lib/tic/service-host-routing.ts";
import { withLocalInstrumentClient } from "../scripts/lib/local-instrument-tools.mjs";

test("every venue and product choice in the package exercise agrees with the keyless MCP source example", async () => {
  await withLocalInstrumentClient(async client => {
    for (const venue of ["north", "south"]) {
      for (const product of ["SPOT", "SWAP"]) {
        const { query, match, related } = lookupExample(venue, product);
        assert.deepEqual(query, {
          providerId: "example", venueId: venue, venueProductId: product, nativeInstrumentId: "XYZ/USD",
        });
        const direct = await client.callTool({ name: "fixture_lookup_instrument", arguments: query });
        assert.equal(direct.structuredContent.source, "local-fixtures");
        assert.deepEqual(match, direct.structuredContent.data);
        if (!match?.underlying) {
          assert.deepEqual(related, []);
        } else {
          const siblings = await client.callTool({
            name: "fixture_list_related", arguments: { assetId: match.underlying.assetId },
          });
          assert.deepEqual(related, siblings.structuredContent.data.map(row => row.id));
        }
      }
    }
  });
});

test("a missing listing, an unverified underlying and related products are three distinct answers", () => {
  const spot = lookupExample("north", "SPOT");
  assert.deepEqual(spot.related, ["example:north:SPOT:XYZ%2FUSD", "example:south:SPOT:XYZ%2FUSD"]);
  assert.equal(spot.match.evidence[0].observedAt, "2026-12-14T12:00:00Z");
  assert.equal(spot.match.evidence[0].providerTimestamp, null);
  assert.equal(lookupExample("north", "SWAP").match, null);
  const swap = lookupExample("south", "SWAP");
  assert.equal(swap.match.id, "example:south:SWAP:XYZ%2FUSD");
  assert.equal(swap.match.underlying, null);
  assert.deepEqual(swap.related, []);
});

test("the directory leads to a local, keyboard-accessible exercise, not a fabricated research job", () => {
  const page = readFileSync("app/developers/packages/page.tsx", "utf8");
  const exercise = readFileSync("app/developers/packages/instrument-exercise.tsx", "utf8");
  assert.match(page, /<InstrumentExerciseLink \/>/);
  assert.match(page, /<InstrumentExercise \/>/);
  assert.doesNotMatch(page, /job_example_/);
  const portal = readFileSync("app/developers/page.tsx", "utf8");
  const jump = readFileSync("app/developers/packages/instrument-exercise-link.tsx", "utf8");
  assert.match(portal, /<InstrumentExerciseLink portal \/>/);
  assert.match(jump, /https:\/\/package\.tidelight\.app\/#instrument-lookup/);
  assert.match(jump, /: "#instrument-lookup"/);
  assert.deepEqual(resolveServiceHostRoute("package.tidelight.app", "/"), {
    kind: "rewrite", pathname: "/developers/packages",
  });
  assert.match(exercise, /id="instrument-lookup"/);
  assert.match(exercise, /window\.location\.hash !== "#instrument-lookup"/);
  assert.match(exercise, /name="example-venue" type="radio"/);
  assert.match(exercise, /name="example-product" type="radio"/);
  assert.match(exercise, /role="status" aria-atomic="true"/);
  assert.match(exercise, /git clone --filter=blob:none --no-checkout https:\/\/github\.com\/TidelightOrg\/tidelight\.git tidelight-mcp-demo/);
  assert.match(exercise, /git checkout --detach /);
  assert.match(exercise, /npm ci --ignore-scripts --omit=dev --omit=optional/);
  assert.match(exercise, /node scripts\/demo-instrument-mcp\.mjs/);
  assert.match(exercise, /\.join\(" &&\\n"\)/);
  assert.match(exercise, /#try-a-multi-venue-lookup-without-a-key/);
  assert.match(exercise, /https:\/\/dev\.tidelight\.app\/#research-answers/);
  assert.match(exercise, /Not part of the 0\.1\.3 release/);
  assert.doesNotMatch(exercise, /fetch\(|localStorage|sessionStorage|api_key|apiKey/);
});
