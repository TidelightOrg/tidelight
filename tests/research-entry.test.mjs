import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/research/route.ts";

test("the Research entry redirects before any page is streamed", () => {
  const response = GET(new Request("https://tidelight.app/research"));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("Location"), "/flow");
  assert.equal(response.body, null);
});

test("the Research entry forwards the symbol as one query value on the same host", () => {
  const origin = "https://tidelight.app";
  const symbol = "NVDA & AI/云";
  const response = GET(new Request(origin + "/research?" + new URLSearchParams({ symbol })));
  const location = response.headers.get("Location");
  assert.ok(location.startsWith("/flow?"));
  const destination = new URL(location, origin);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, "/flow");
  assert.deepEqual([...destination.searchParams], [["q", symbol]]);
});
