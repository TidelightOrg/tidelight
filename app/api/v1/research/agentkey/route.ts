import { authorizeDeveloperRequest, RESEARCH_SCOPE } from "@/lib/tic/credentials";
import { AGENTKEY_RESEARCH_ENDPOINT, completeAgentKeyRequest, readAgentKeyJson } from "@/lib/tic/agentkey-request";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  const started = performance.now();
  const auth = await authorizeDeveloperRequest(request, AGENTKEY_RESEARCH_ENDPOINT, RESEARCH_SCOPE);
  if (auth.error) return auth.error;
  return completeAgentKeyRequest(auth, started, () => readAgentKeyJson(request));
}
