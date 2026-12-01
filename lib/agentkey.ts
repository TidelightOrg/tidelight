import "server-only";

const ENDPOINT = "https://api.agentkey.app/v1/mcp";
const PROTOCOL_VERSION = "2025-06-18";
const MAX_RESPONSE_BYTES = 1_000_000;

type JsonRpcResponse = { jsonrpc?: string; id?: number; result?: unknown; error?: { code?: number; message?: string } };
type FetchLike = typeof fetch;
type AgentKeyToolOperation = "find_tools" | "describe_tool" | "execute_tool";
type AgentKeyOperation = "initialize" | "notifications/initialized" | AgentKeyToolOperation;
type ToolFailure = "unauthorized" | "insufficient_credits" | "rate_limit" | "category_disabled" | "invalid_parameters" | "provider_error";
type AgentKeyFailure = { operation: AgentKeyOperation; httpStatus?: number; rpcCode?: number; toolError?: true; toolFailure?: ToolFailure };

export class AgentKeyError extends Error {
  readonly code: "unavailable" | "unauthorized" | "upstream" | "protocol" | "timeout";
  readonly diagnostic?: AgentKeyFailure;
  constructor(code: AgentKeyError["code"], diagnostic?: AgentKeyFailure) {
    super(`agentkey-${code}`);
    this.code = code;
    this.diagnostic = diagnostic;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function classifyFailure(value: unknown, markedError: boolean): ToolFailure | undefined {
  const envelope = record(value);
  if (!envelope) return;
  if (envelope.disabled === true && typeof envelope.category === "string") return "category_disabled";
  if (!markedError && !(typeof envelope.error === "string" && envelope.error)) return;
  switch (envelope.error_type) {
    case "unauthorized":
    case "insufficient_credits":
    case "rate_limit":
      return envelope.error_type;
  }
  switch (envelope.code) {
    case 400: return "invalid_parameters";
    case 401: return "unauthorized";
    case 402: return "insufficient_credits";
    case 429: return "rate_limit";
  }
  if (typeof envelope.code === "number" && Number.isInteger(envelope.code) && envelope.code >= 500 && envelope.code < 600) return "provider_error";
}

function classifyToolResult(result: Record<string, unknown> | null): ToolFailure | undefined {
  if (!result) return;
  const markedError = result.isError === true;
  const structured = classifyFailure(result.structuredContent, markedError) ?? classifyFailure(result, markedError);
  if (structured) return structured;
  if (!Array.isArray(result.content)) return;
  for (const item of result.content) {
    const block = record(item);
    if (block?.type !== "text" || typeof block.text !== "string") continue;
    try {
      const failure = classifyFailure(JSON.parse(block.text), markedError);
      if (failure) return failure;
    } catch {
      continue;
    }
  }
}

function matchingResponse(raw: string, id: number): JsonRpcResponse | null {
  try {
    const message = JSON.parse(raw) as JsonRpcResponse | null;
    return message?.id === id ? message : null;
  } catch {
    return null;
  }
}

function eventResponse(event: string, id: number) {
  const data = event.split(/\r?\n/).filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).trimStart()).join("\n");
  return data && data !== "[DONE]" ? matchingResponse(data, id) : null;
}

async function readResponse(response: Response, id: number): Promise<JsonRpcResponse> {
  if (!response.body) throw new AgentKeyError("protocol");
  const streaming = response.headers.get("content-type")?.includes("text/event-stream");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new AgentKeyError("protocol");
      pending += decoder.decode(value, { stream: true });
      if (!streaming) continue;
      const events = pending.split(/\r?\n\r?\n/);
      pending = events.pop() ?? "";
      for (const event of events) {
        const match = eventResponse(event, id);
        if (match) return match;
      }
    }
    pending += decoder.decode();
    const match = streaming ? eventResponse(pending, id) : matchingResponse(pending, id);
    if (!match) throw new AgentKeyError("protocol");
    return match;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class AgentKeyClient {
  private nextId = 1;
  private sessionId: string | undefined;
  private initialized = false;
  private readonly key: string;
  private readonly transport: FetchLike;
  private readonly timeoutMs: number;
  private readonly deadlineAt: number | null;

  constructor(key: string, transport: FetchLike = fetch, timeoutMs = 12000, totalBudgetMs?: number) {
    if (!key.trim()) throw new AgentKeyError("unavailable");
    this.key = key;
    this.transport = transport;
    this.timeoutMs = timeoutMs;
    this.deadlineAt = totalBudgetMs ? Date.now() + totalBudgetMs : null;
  }

  private async request(operation: AgentKeyOperation, args?: Record<string, unknown>): Promise<unknown> {
    const direct = operation === "initialize" || operation === "notifications/initialized";
    const method = direct ? operation : "tools/call";
    const notification = operation === "notifications/initialized";
    const params = direct ? args : { name: operation, arguments: args };
    const remaining = this.deadlineAt === null ? this.timeoutMs : Math.min(this.timeoutMs, this.deadlineAt - Date.now());
    if (remaining <= 0) throw new AgentKeyError("timeout", { operation });
    const id = this.nextId++;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), remaining);
    try {
      const response = await this.transport(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.key}`,
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
          "MCP-Protocol-Version": PROTOCOL_VERSION,
          ...(this.sessionId ? { "Mcp-Session-Id": this.sessionId } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", ...(!notification ? { id } : {}), method, ...(params ? { params } : {}) }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        const code = response.status === 401 || response.status === 403 ? "unauthorized" : "upstream";
        throw new AgentKeyError(code, { operation, httpStatus: response.status });
      }
      if (method === "initialize") this.sessionId = response.headers.get("Mcp-Session-Id") || undefined;
      if (notification) return undefined;
      const payload = await readResponse(response, id);
      if (payload.error) throw new AgentKeyError("upstream", {
        operation, rpcCode: Number.isSafeInteger(payload.error.code) ? payload.error.code : undefined,
      });
      if (!Object.hasOwn(payload, "result")) throw new AgentKeyError("protocol");
      return payload.result;
    } catch (error) {
      if (error instanceof AgentKeyError) throw error.diagnostic ? error : new AgentKeyError(error.code, { operation });
      if (controller.signal.aborted) throw new AgentKeyError("timeout", { operation });
      throw new AgentKeyError("upstream", { operation });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "tidelight-server", version: "1.0.0" },
    });
    await this.request("notifications/initialized");
    this.initialized = true;
  }

  private async callTool(name: AgentKeyToolOperation, args: Record<string, unknown>): Promise<unknown> {
    await this.initialize();
    const result = await this.request(name, args);
    const envelope = record(result);
    const toolFailure = classifyToolResult(envelope);
    if (!result || envelope?.isError || toolFailure) {
      throw new AgentKeyError(toolFailure === "unauthorized" ? "unauthorized" : "upstream", {
        operation: name, toolError: true, ...(toolFailure ? { toolFailure } : {}),
      });
    }
    return result;
  }

  findTools(query: string, prefix?: string): Promise<unknown> {
    if (!query.trim() || query.length > 500 || (prefix && !/^(?:search\/serper|finance\/yfinance)$/.test(prefix))) throw new AgentKeyError("protocol");
    return this.callTool("find_tools", { q: query, ...(prefix ? { prefix } : {}) });
  }

  describeTool(name: string): Promise<unknown> {
    if (!name.trim() || name.length > 200) throw new AgentKeyError("protocol");
    return this.callTool("describe_tool", { name });
  }

  executeTool(name: string, params: Record<string, unknown>): Promise<unknown> {
    if (!name.trim() || name.length > 200) throw new AgentKeyError("protocol");
    return this.callTool("execute_tool", { name, params });
  }

  checkAccount(): Promise<unknown> {
    return this.callTool("execute_tool", { name: "agentkey_account", params: {} });
  }
}

export function configuredAgentKey(timeoutMs?: number, totalBudgetMs?: number): AgentKeyClient | null {
  const key = process.env.AGENTKEY_API_KEY?.trim();
  return key ? new AgentKeyClient(key, fetch, timeoutMs, totalBudgetMs) : null;
}
