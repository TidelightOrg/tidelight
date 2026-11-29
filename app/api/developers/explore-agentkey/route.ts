import { AGENTKEY_RESEARCH_ENDPOINT, completeAgentKeyRequest, readAgentKeyJson } from "@/lib/tic/agentkey-request";
import { apiError, RESEARCH_SCOPE, requestIdFor, sameOrigin } from "@/lib/tic/credentials";
import { canWriteOrganization } from "@/lib/tic/organization-rbac";
import { getProjectRole, listAccessibleProjects } from "@/lib/tic/organizations";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerAuthState } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

const keyIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  const started = performance.now();
  if (!sameOrigin(request)) return apiError(403, "invalid_origin", "Invalid request origin.", requestId);

  try {
    const auth = await getServerAuthState();
    if (auth.errorStatus === 429 || (auth.errorStatus ?? 0) >= 500 || auth.errorName === "AuthRetryableFetchError") {
      return apiError(503, "service_unavailable", "Sign-in verification is temporarily unavailable.", requestId);
    }
    if (!auth.user) return apiError(401, "unauthorized", "Sign in to use the API explorer.", requestId);

    let body: unknown;
    try {
      body = await readAgentKeyJson(request);
    } catch (cause) {
      if (cause instanceof Error && cause.message === "body_too_large") return apiError(413, "request_too_large", "The request body must be 8 KB or smaller.", requestId);
      return apiError(400, "invalid_request", "Send a valid JSON object.", requestId);
    }
    const keyId = body && typeof body === "object" && "keyId" in body ? body.keyId : null;
    if (typeof keyId !== "string" || !keyIdPattern.test(keyId)) return apiError(400, "invalid_request", "Select a research key.", requestId);

    const admin = createAdminClient();
    const projects = await listAccessibleProjects(admin, auth.user.id);
    const unavailableKey = () => apiError(404, "key_not_found", "This credential is unavailable in your account.", requestId);
    if (!projects.length) return unavailableKey();
    const { data: key, error: keyError } = await admin.from("developer_api_keys").select("key_hash,project_id")
      .eq("id", keyId).in("project_id", projects.map(project => project.id)).maybeSingle();
    if (keyError) throw keyError;
    if (!key) return unavailableKey();
    const role = await getProjectRole(admin, key.project_id, auth.user.id);
    if (!role || !canWriteOrganization(role)) return apiError(403, "forbidden", "Your organization role cannot run API explorer requests.", requestId);

    const { data, error } = await admin.rpc("reserve_developer_request", { p_hash: key.key_hash, p_scope: RESEARCH_SCOPE, p_endpoint: AGENTKEY_RESEARCH_ENDPOINT });
    if (error) throw error;
    const record = Array.isArray(data) ? data[0] : null;
    if (!record || record.reason) {
      if (record?.reason === "quota_exceeded") return apiError(429, "quota_exceeded", "This key has reached its request limit.", requestId);
      if (record?.reason === "insufficient_scope") return apiError(403, "insufficient_scope", "This key lacks research:run access.", requestId);
      return apiError(401, "invalid_key", "This key is expired, revoked, or invalid.", requestId);
    }
    if (typeof record.request_id !== "string" || !record.request_id) throw new Error("Missing request reservation");
    return await completeAgentKeyRequest({ admin, usageId: record.request_id, requestId }, started, async () => body);
  } catch {
    return apiError(503, "service_unavailable", "The API explorer is temporarily unavailable.", requestId);
  }
}
