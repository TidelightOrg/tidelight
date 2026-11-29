export const AGENTKEY_EXAMPLE = "Use AgentKey to explain NVIDIA's stock reaction to its latest earnings using Yahoo Finance and Google News.";

export function agentKeyExample(language: "curl" | "typescript" | "python", query: string, ticker: string) {
  const question = JSON.stringify(query.trim() || AGENTKEY_EXAMPLE);
  const symbol = /^[A-Z][A-Z0-9.]{0,9}$/i.test(ticker) ? ticker.toUpperCase() : "";
  if (language === "typescript") return [
    'import { TidelightClient } from "@tidelight/sdk";',
    "",
    'const client = new TidelightClient({ apiKey: process.env.TIDELIGHT_API_KEY! });',
    `const result = await client.researchWithAgentKey(${question}${symbol ? `, { ticker: "${symbol}" }` : ""});`,
    "console.log(result.tools, result.sources);",
  ].join("\n");
  if (language === "python") return [
    "import os",
    "from tidelight import Client",
    "",
    'client = Client(os.environ["TIDELIGHT_API_KEY"])',
    `result = client.research_with_agentkey(${question}${symbol ? `, ticker="${symbol}"` : ""})`,
    'print(result["tools"], result["sources"])',
  ].join("\n");
  const body = JSON.stringify({ query: query.trim() || AGENTKEY_EXAMPLE, ...(symbol ? { ticker: symbol } : {}) });
  return [
    "curl 'https://api.tidelight.app/v1/research/agentkey'",
    "-H 'Authorization: Bearer YOUR_TIDELIGHT_KEY'",
    "-H 'Content-Type: application/json'",
    `--data '${body.replaceAll("'", "'\"'\"'")}'`,
  ].join(" \\\n  ");
}
