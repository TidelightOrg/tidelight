#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stageNpmReleasePackage } from "./prepare-npm-package-release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const market = JSON.parse(await readFile(path.join(root, "tests/fixtures/tic-market-consumer.json"), "utf8"));
const instruments = JSON.parse(await readFile(path.join(root, "sdk/python/tests/instrument-cases.json"), "utf8"));
const listings = instruments.identities.slice(0, 3).map(identity => ({ ...instruments.common, ...identity }));
const marketCases = JSON.stringify([["list", 200], ["empty", 200], ["withheld", 503]].map(([name, status]) => ({ status, body: market[name] })));
const temporary = await mkdtemp(path.join(tmpdir(), "tidelight-package-consumer-"));
const env = { ...process.env, TIDELIGHT_API_KEY: "", TIDELIGHT_CONSUMER_MISSING_ANSWER: "", npm_config_cache: path.join(temporary, "npm-cache") };

function run(command, args, cwd, options = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", maxBuffer: 4 * 1024 * 1024, ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed (${result.status}):\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

async function releasePackage(name, source) {
  run("npm", ["ci", "--prefix", source], root);
  run("npm", ["run", "build", "--prefix", source], root);
  const stage = path.join(temporary, name + "-stage");
  const { manifest } = await stageNpmReleasePackage(path.join(root, source), stage, root);
  const output = run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", temporary], stage);
  const archive = JSON.parse(output)[0];
  assert.equal(archive.name, "@tidelight/" + name);
  assert.equal(archive.version, manifest.version);
  return { manifest, file: path.join(temporary, archive.filename) };
}

async function consumer(name, packages) {
  const directory = path.join(temporary, name);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "package.json"), JSON.stringify({ name: `tidelight-${name}-consumer`, private: true, type: "module" }));
  run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", ...packages], directory);
  return directory;
}

function probe(directory, code) {
  run(process.execPath, ["--input-type=module"], directory, { input: 'import assert from "node:assert/strict";\n' + code });
}

const context = "10000000-0000-4000-8000-000000000001";
const job = "10000000-0000-4000-8000-000000000002";
const question = "Which risks could change the outlook?";
const key = "consumer-check-01";
const answer = {
  status: "partial",
  sections: [{ ticker: "NVDA", text: "Revenue increased.", sourceUrls: ["https://example.org/filing"] }],
  limitation: "The filing does not name the customers.",
};
const request = { ticker: "NVDA", question, context_job_id: context };
const accepted = { job_id: job, status: "queued", duplicate: false, request_id: "request-1" };
const withoutAnswer = { job_id: job, ticker: "NVDA", status: "complete", result: {
  question, evidence: { items: [{ url: "https://example.org/discovery" }] },
} };
const transport = `
  const methods = [];
  globalThis.fetch = async (url, init) => {
    methods.push(init.method);
    if (init.method === "POST") {
      assert.equal(String(url), "https://api.tidelight.app/v1/research/answers");
      assert.equal(new Headers(init.headers).get("Idempotency-Key"), ${JSON.stringify(key)});
      assert.deepEqual(JSON.parse(init.body), ${JSON.stringify(request)});
      return Response.json(${JSON.stringify(accepted)}, { status: 202 });
    }
    assert.equal(init.method, "GET");
    assert.equal(String(url), "https://api.tidelight.app/v1/research/jobs/${job}");
    if (process.env.TIDELIGHT_CONSUMER_MISSING_ANSWER === "1") return Response.json(${JSON.stringify(withoutAnswer)});
    return Response.json({ job_id: "${job}", ticker: "NVDA", status: "complete", result: { answer: ${JSON.stringify(answer)} } });
  };
`;

try {
  const sdk = await releasePackage("sdk", "sdk/typescript");
  const sdkOnly = await consumer("sdk", [sdk.file]);
  probe(sdkOnly, `
    import { TidelightClient, TidelightApiError } from "@tidelight/sdk";
    import { indexMarketInstruments } from "@tidelight/sdk/instruments";
    const listings = ${JSON.stringify(listings)};
    const index = indexMarketInstruments(listings);
    assert.equal(index.size, 3);
    for (const listing of listings) {
      const ref = index.get(listing);
      assert.equal(ref.id, listing.id);
      assert.deepEqual(ref.evidence, listing.evidence);
      assert.equal(ref.evidence[0].providerTimestamp, null);
      assert.notEqual(ref.evidence[1].observedAt, ref.evidence[1].providerTimestamp);
    }
    assert.equal(index.get({ ...listings[0], venueProductId: "SWAP" }), null);
    for (const { status, body } of ${marketCases}) {
      let count = 0;
      const client = new TidelightClient({
        apiKey: "tl_test_" + "x".repeat(43), baseUrl: "http://127.0.0.1:19999/v1", maxRetries: 2,
        fetch: async (url, init) => {
          count++;
          assert.equal(init.method ?? "GET", "GET");
          assert.equal(String(url), "http://127.0.0.1:19999/v1/market/instruments?kind=rtoken&limit=2&underlying_ticker=XYZ");
          return Response.json(body, { status });
        },
      });
      const result = client.listTokenizedEquities({ limit: 2, underlyingTicker: "xyz" });
      if (status === 200) assert.deepEqual(await result, body);
      else await assert.rejects(result, error => error instanceof TidelightApiError && error.status === status
        && error.code === body.error.code && error.message === body.error.message && error.requestId === body.error.request_id);
      assert.equal(count, 1);
    }
    assert.equal(typeof TidelightClient.prototype.researchWithAgentKey, "function");
    assert.equal(typeof TidelightApiError, "function");
    ${transport}
    const client = new TidelightClient({ apiKey: "tl_test_" + "x".repeat(43), maxRetries: 0 });
    const queued = await client.submitResearchAnswer("NVDA", "${question}", "${key}", { contextJobId: "${context}" });
    assert.deepEqual(queued, ${JSON.stringify(accepted)});
    const complete = await client.getResearchJob(queued.job_id);
    assert.deepEqual(complete.result.answer, ${JSON.stringify(answer)});
    assert.deepEqual(methods, ["POST", "GET"]);
  `);

  const mcp = await releasePackage("mcp", "public/components/mcp/server");
  const mcpOnly = await consumer("mcp", [mcp.file, "@modelcontextprotocol/sdk@" + mcp.manifest.dependencies["@modelcontextprotocol/sdk"]]);
  probe(mcpOnly, `
    import { Client } from "@modelcontextprotocol/sdk/client/index.js";
    import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
    import { TIC_MCP_SERVER, createTidelightMcpServer } from "@tidelight/mcp";
    assert.equal(TIC_MCP_SERVER.name, "tidelight-intelligence-cloud");
    for (const { status, body } of ${marketCases}) {
      const calls = [];
      const server = createTidelightMcpServer(new Set(["market:read"]), async operation => {
        calls.push(operation);
        return Response.json(body, { status });
      });
      const client = new Client({ name: "installed-market-consumer", version: "1.0.0" });
      const [a, b] = InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([server.connect(a), client.connect(b)]);
        const result = await client.callTool({ name: "tidelight_search_tokenized_equities", arguments: { underlying_ticker: "xyz", limit: 2 } });
        assert.deepEqual(calls, [{ operation: "market.list", limit: 2, underlyingTicker: "XYZ" }]);
        assert.deepEqual(result.structuredContent, body);
        assert.deepEqual(JSON.parse(result.content[0].text), body);
        assert.equal(result.isError ?? false, status !== 200);
      } finally {
        await Promise.all([server.close(), client.close()]);
      }
    }
    const name = "tidelight_submit_research_answer";
    for (const [scope, enabled] of [["market:read", true], ["research:run", false], ["research:run", true]]) {
      const calls = [];
      const server = createTidelightMcpServer(new Set([scope]), async operation => {
        calls.push(operation);
        return Response.json(${JSON.stringify(accepted)}, { status: 202 });
      }, { answersEnabled: enabled });
      const client = new Client({ name: "installed-consumer", version: "1.0.0" });
      const [a, b] = InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([server.connect(a), client.connect(b)]);
        const allowed = enabled && scope === "research:run";
        assert.equal((await client.listTools()).tools.some(tool => tool.name === name), allowed);
        if (!allowed) continue;
        const result = await client.callTool({ name, arguments: ${JSON.stringify({ ...request, idempotency_key: key })} });
        assert.deepEqual(result.structuredContent, ${JSON.stringify(accepted)});
        assert.deepEqual(calls, [{ operation: "research.answer", ticker: "NVDA", question: "${question}", idempotencyKey: "${key}", contextJobId: "${context}" }]);
      } finally {
        await Promise.all([server.close(), client.close()]);
      }
    }
  `);

  const react = await releasePackage("react", "packages/react");
  const reactConsumer = await consumer("react", [sdk.file, react.file, "react@19.2.8", "react-dom@19.2.8"]);
  probe(reactConsumer, `
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { ResearchAnswerPanel, TidelightProvider, TokenizedEquityGrid, useSubmitResearchAnswer } from "@tidelight/react";
    import { access } from "node:fs/promises";
    const calls = [];
    const client = { submitResearchAnswer: async (...args) => { calls.push(args); return ${JSON.stringify(accepted)}; } };
    let send;
    function Form() {
      const { submit, job, isLoading } = useSubmitResearchAnswer();
      send = submit;
      assert.equal(job, null);
      assert.equal(isLoading, false);
      return React.createElement(TokenizedEquityGrid, { instruments: [] });
    }
    const markup = renderToStaticMarkup(React.createElement(TidelightProvider, { client }, React.createElement(Form)));
    assert.ok(markup.includes("No matching instruments"));
    const queued = await send("NVDA", "${question}", { idempotencyKey: "${key}", contextJobId: "${context}" });
    assert.deepEqual(queued, ${JSON.stringify(accepted)});
    assert.deepEqual(calls, [["NVDA", "${question}", "${key}", { contextJobId: "${context}" }]]);
    const missing = renderToStaticMarkup(React.createElement(ResearchAnswerPanel, { answer: null }));
    assert.ok(missing.includes("No supported research answer was available."));
    const presentation = renderToStaticMarkup(React.createElement(ResearchAnswerPanel, { answer: ${JSON.stringify(answer)} }));
    assert.ok(presentation.includes(${JSON.stringify(answer.limitation)}));
    assert.ok(!presentation.includes(${JSON.stringify(answer.sections[0].sourceUrls[0])}));
    await access(new URL(import.meta.resolve("@tidelight/react/styles.css")));
  `);

  const cli = await releasePackage("cli", "packages/cli");
  const cliConsumer = await consumer("cli", [sdk.file, cli.file]);
  const cliBin = path.join(cliConsumer, "node_modules/@tidelight/cli", cli.manifest.bin.tidelight);
  const help = run(process.execPath, [cliBin, "--help"], cliConsumer);
  for (const command of ["research agentkey", "research answer", "--context-job", "market"]) assert.ok(help.includes(command), command);
  for (const args of [["start", "NVDA"], ["answer", "NVDA", question]]) {
    const result = spawnSync(process.execPath, [cliBin, "research", ...args], { cwd: cliConsumer, env, encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /No API key is configured/i);
  }
  const mock = path.join(cliConsumer, "mock-fetch.mjs");
  await writeFile(mock, 'import assert from "node:assert/strict";\n' + transport);
  const args = ["--import", mock, cliBin, "research", "answer", "NVDA", question, "--context-job", context, "--idempotency-key", key, "--wait"];
  const mockOptions = { env: { ...env, TIDELIGHT_API_KEY: "tl_test_" + "x".repeat(43) } };
  const plain = run(process.execPath, args, cliConsumer, mockOptions);
  assert.ok(plain.includes(answer.sections[0].text) && plain.includes(answer.limitation));
  assert.ok(!plain.includes(answer.sections[0].sourceUrls[0]));
  const json = JSON.parse(run(process.execPath, [...args, "--json"], cliConsumer, mockOptions));
  assert.deepEqual(json.result.answer, answer);
  const noAnswerOptions = { env: { ...mockOptions.env, TIDELIGHT_CONSUMER_MISSING_ANSWER: "1" } };
  const noAnswer = run(process.execPath, args, cliConsumer, noAnswerOptions);
  assert.ok(noAnswer.includes("No supported research answer was available."));
  assert.ok(noAnswer.includes("Inspect sources: tidelight research get " + job + " --json"));
  assert.ok(!noAnswer.includes("https://example.org/discovery"));
  const raw = JSON.parse(run(process.execPath, [...args, "--json"], cliConsumer, noAnswerOptions));
  assert.deepEqual(raw, withoutAnswer);

  const versions = [sdk, mcp, react, cli].map(({ manifest }) => manifest.name + "@" + manifest.version);
  console.log("Verified staged consumer installs: " + versions.join(", ") + ". Research and market requests were simulated. No package was published.");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
