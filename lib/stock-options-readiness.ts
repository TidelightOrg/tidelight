export type StockOptionsEndpoint =
  | "option-expiry-date"
  | "option-chain-info"
  | "option-quote"
  | "option-volume";

export type StockOptionsResponseAssessment = {
  state: "authentication_required" | "provider_error" | "stale" | "empty" | "invalid_response" | "review_required";
  displayable: false;
  providerRequestTime: number | null;
};

type ProviderEnvelope = {
  code?: unknown;
  requestTime?: unknown;
  data?: unknown;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requestTime(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = typeof value === "number" ? value : /^\d{10,16}$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function hasDocumentedPayload(endpoint: StockOptionsEndpoint, data: unknown): "empty" | "present" | "invalid" {
  if (!record(data)) return "invalid";

  if (endpoint === "option-expiry-date" || endpoint === "option-chain-info" || endpoint === "option-quote") {
    const field = endpoint === "option-expiry-date"
      ? "expiryDate"
      : endpoint === "option-chain-info"
        ? "strikePriceInfo"
        : "secuQuote";
    const rows = data[field];
    if (!Array.isArray(rows)) return "invalid";
    return rows.length === 0 ? "empty" : "present";
  }

  const callVolume = data.c;
  const putVolume = data.p;
  if (typeof callVolume !== "string" || typeof putVolume !== "string") return "invalid";
  if (!/^\d+(?:\.\d+)?$/.test(callVolume) || !/^\d+(?:\.\d+)?$/.test(putVolume)) return "invalid";
  return "present";
}

/**
 * Classifies only whether a documented read-only Stock+ response is safe to
 * review. It never returns provider rows or enables display; product mapping,
 * entitlement, data rights, and live payload shape still require verification.
 */
export function assessStockOptionsResponse(
  endpoint: StockOptionsEndpoint,
  envelope: unknown,
  observedAt: number,
  staleAfterMs: number,
): StockOptionsResponseAssessment {
  const invalid: StockOptionsResponseAssessment = {
    state: "invalid_response",
    displayable: false,
    providerRequestTime: null,
  };
  if (!record(envelope) || !Number.isSafeInteger(observedAt) || observedAt <= 0 || !Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) return invalid;

  const body = envelope as ProviderEnvelope;
  const code = typeof body.code === "string" ? body.code : null;
  const providerRequestTime = requestTime(body.requestTime);
  if (code !== "00000") {
    return {
      state: code === "40006" ? "authentication_required" : "provider_error",
      displayable: false,
      providerRequestTime,
    };
  }

  if (providerRequestTime === null || providerRequestTime > observedAt) return invalid;
  if (observedAt - providerRequestTime > staleAfterMs) {
    return { state: "stale", displayable: false, providerRequestTime };
  }

  const payload = hasDocumentedPayload(endpoint, body.data);
  if (payload === "invalid") return { state: "invalid_response", displayable: false, providerRequestTime };
  return {
    state: payload === "empty" ? "empty" : "review_required",
    displayable: false,
    providerRequestTime,
  };
}
