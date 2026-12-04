import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { addResearchSourceStarter, getResearchSourceStarters, getSourceStarters } from "../lib/source-starters.ts";
import { validatePublicSourceUrl } from "../lib/public-source-policy.ts";

test("each Mini company has an issuer source and a valid SEC filing entry point", () => {
  for (const ticker of ["AAPL", "AMZN", "MSFT", "NVDA", "TSLA"]) {
    const starters = getSourceStarters(ticker);
    assert.equal(starters.length, 2);
    assert.equal(starters[1].kind, "Primary filing");
    assert.ok(validatePublicSourceUrl(starters[0].url, ticker));
    assert.ok(validatePublicSourceUrl(starters[1].url, ticker));
    assert.match(starters[1].url, /CIK=\d{6,10}/);
  }
});

test("source starters follow the active question instead of a prior ticker", () => {
  const fed = getResearchSourceStarters("What did the Federal Reserve say about the September policy decision?", "NVDA");
  assert.equal(fed.length, 1);
  assert.equal(fed[0].kind, "Central bank");
  assert.match(fed[0].url, /federalreserve\.gov/);

  const inflation = getResearchSourceStarters("Review the CPI inflation release", "NVDA");
  assert.equal(inflation[0].kind, "Official statistics");
  assert.match(inflation[0].url, /bls\.gov\/cpi/);
  assert.ok(validatePublicSourceUrl(inflation[0].url, "NVDA"));

  const employment = getResearchSourceStarters("Review the latest employment situation", "NVDA");
  assert.ok(validatePublicSourceUrl(employment[0].url, "NVDA"));

  assert.ok(validatePublicSourceUrl(fed[0].url, "NVDA"));

  const crossCompany = getResearchSourceStarters("What could Fed policy mean for NVIDIA?", "TSLA");
  const nvidiaIssuer = crossCompany.find((starter) => starter.url.includes("nvidianews"));
  assert.ok(nvidiaIssuer);
  assert.equal(validatePublicSourceUrl(nvidiaIssuer.url, "TSLA"), null);
  assert.ok(validatePublicSourceUrl(nvidiaIssuer.url, "NVDA"));

  const mixed = getResearchSourceStarters("What could Fed policy mean for NVIDIA?", "TSLA");
  assert.ok(mixed.some((source) => /nvidianews/.test(source.url)));
  assert.ok(mixed.some((source) => /federalreserve/.test(source.url)));
  assert.deepEqual(getResearchSourceStarters("What is the latest on Ethereum?", "NVDA"), []);
});

test("using a source starter fills an empty source slot without overwriting existing text", () => {
  const sources = [
    { title: "My notes", url: "", excerpt: "Keep this passage" },
    { title: "Existing", url: "https://example.com/old", excerpt: "Existing passage" },
  ];
  const starter = getSourceStarters("NVDA")[0];
  const result = addResearchSourceStarter(sources, starter, 3);

  assert.equal(result.status, "added");
  assert.deepEqual(result.sources[0], { title: "My notes", url: starter.url, excerpt: "Keep this passage" });
  assert.equal(result.sources[1], sources[1]);
});

test("using a source starter appends when needed and does not add duplicates or exceed the source limit", () => {
  const starter = getSourceStarters("NVDA")[0];
  const first = addResearchSourceStarter([{ title: "Existing", url: "https://example.com/old", excerpt: "" }], starter, 3);
  assert.equal(first.status, "added");
  assert.equal(first.sources[1].url, starter.url);

  const duplicate = addResearchSourceStarter(first.sources, starter, 3);
  assert.equal(duplicate.status, "already-added");
  assert.equal(duplicate.sources, first.sources);

  const full = [{ title: "One", url: "https://example.com/1", excerpt: "" }, { title: "Two", url: "https://example.com/2", excerpt: "" }, { title: "Three", url: "https://example.com/3", excerpt: "" }];
  const limited = addResearchSourceStarter(full, getSourceStarters("NVDA")[1], 3);
  assert.equal(limited.status, "limit");
  assert.equal(limited.sources, full);
});

test("Simple research offers one-click source use while keeping a separate source-opening link", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /addResearchSourceStarter\(sources, starter, 3\)/);
  assert.match(workspace, /if \(!validatePublicSourceUrl\(starter\.url, company\)\) return <a/);
  assert.match(workspace, /className="source-starter-use"/);
  assert.match(workspace, /className="source-starter-open" href=\{starter\.url\} target="_blank"/);
  assert.match(workspace, /scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
});
