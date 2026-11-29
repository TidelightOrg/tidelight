export class AgentKeyError extends Error {}
export const STOCK_PERP_UNIVERSE = ["NVDAUSDT"];
export const extractFlowTickers = query => /\b(?:TSLA|TESLA)\b/i.test(query) ? ["TSLA"] : /\b(?:GOOGL|GOOGLE)\b/i.test(query) ? ["GOOGL"] : /\b(?:NVDA|NVIDIA)\b/i.test(query) ? ["NVDA"] : [];
export const stripResearchProviderNames = query => query.replace(/\b(?:Google\s+News|Yahoo(?:\s+Finance)?)\b/gi, " ");
export const configuredAgentKey = () => globalThis.agentKeyRouteClient ?? null;
export const authorizeDeveloperRequest = async (_request, path, scope) => {
  globalThis.agentKeyRouteAuthCalls?.push({ path, scope });
  return { error: null, admin: {}, usageId: "usage-agentkey", requestId: "request-agentkey" };
};
export const finishUsage = async (_admin, usageId, status) => { globalThis.agentKeyRouteUsage?.push({ usageId, status }); };
export const RESEARCH_SCOPE = "research:run";
export const apiError = (status, code, message, requestId) => Response.json({ error: { code, message, request_id: requestId } }, { status });

export const sameOrigin = request => request.headers.get("origin") === new URL(request.url).origin;
export const requestIdFor = () => "explorer-request";
export const getServerAuthState = async () => ({ user: globalThis.agentKeyConsoleState.user, errorName: null, errorStatus: null });
export const listAccessibleProjects = async () => globalThis.agentKeyConsoleState.projects;
export const getProjectRole = async () => globalThis.agentKeyConsoleState.role;
export function createAdminClient() {
  const state = globalThis.agentKeyConsoleState;
  return {
    from() {
      let id;
      let projectIds;
      const query = {
        select() { return query; },
        eq(_column, value) { id = value; return query; },
        in(_column, value) { projectIds = value; return query; },
        async maybeSingle() {
          const key = state.key;
          return { data: key?.id === id && projectIds?.includes(key.project_id) ? key : null, error: null };
        },
      };
      return query;
    },
    async rpc(name, params) {
      if (name !== "reserve_developer_request") throw new Error("Unexpected RPC");
      state.calls.push(params);
      return { data: [{ reason: state.reason, request_id: "explorer-usage" }], error: null };
    },
  };
}
