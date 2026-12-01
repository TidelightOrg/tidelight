import { AgentKeyError, configuredAgentKey } from "@/lib/agentkey";
import { readAgentKeyAccountStatus } from "@/lib/agentkey-account";
import { inspectAgentKeySearchDescription } from "@/lib/agentkey-flow-sources";
import { agentKeyResearchCandidates } from "@/lib/agentkey-research";
import { isTidelightOperator } from "@/lib/auth/operator-access";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "Use this check from your workspace." }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in to check the data source." }, { status: 401 });
  const accountCheck = url.searchParams.get("mode") === "account";
  if (accountCheck && !isTidelightOperator(user)) return Response.json({ error: "Operator access is required." }, { status: 403 });
  const client = accountCheck ? configuredAgentKey(5_000, 14_000) : configuredAgentKey();
  if (!client) return Response.json({ state: "not_configured" }, { status: 503 });
  const { data: checkId, error } = await supabase.rpc("reserve_ai_provider_check");
  if (error) return Response.json({ error: "Could not reserve a diagnostic." }, { status: 503 });
  if (!checkId) return Response.json({ error: "Provider checks are limited to twice per hour." }, { status: 429 });
  const started = Date.now();
  if (accountCheck) {
    const account = await client.checkAccount().then(readAgentKeyAccountStatus).catch((cause: unknown) => {
      console.warn("agentkey-account-check-failed", cause instanceof AgentKeyError ? cause.code : "unexpected");
      return null;
    });
    const result = { provider: "agentkey", operation: "account health", state: account ? "available" : "unavailable", requestMs: Date.now() - started, account };
    await supabase.from("ai_provider_checks").update({ status: account ? "complete" : "failed", result }).eq("id", checkId);
    return Response.json(result, { status: account ? 200 : 503, headers: { "Cache-Control": "private, no-store" } });
  }
  let state = "available";
  let failure = "";
  try {
    const catalog = await client.findTools("Search dated public news and financial research for a US listed company");
    const candidate = agentKeyResearchCandidates(catalog, "Search dated public news and financial research for a US listed company")[0];
    if (!candidate) throw new Error("research-tool-unavailable");
    const description = await client.describeTool(candidate.name);
    if (!inspectAgentKeySearchDescription(description).withinBudget) throw new Error("research-search-cost-unverified");
  } catch (cause) {
    state = "unavailable";
    failure = cause instanceof Error ? cause.message : "agentkey-upstream";
  }
  const result = { provider: "agentkey", state, failure, requestMs: Date.now() - started, operation: "catalog discovery" };
  await supabase.from("ai_provider_checks").update({ status: "complete", result }).eq("id", checkId);
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
