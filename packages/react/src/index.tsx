import { createContext, createElement, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { InstrumentPage, ResearchJob, TidelightClient, TokenizedEquityInstrument } from "@tidelight/sdk";

export type TidelightReactClient = Pick<TidelightClient, "listTokenizedEquities" | "startCompanyResearch" | "getResearchJob" | "cancelResearchJob"> & {
  submitResearchAnswer?: (ticker: string, question: string, idempotencyKey: string, options?: { contextJobId?: string; signal?: AbortSignal }) =>
    Promise<{ job_id: string; status: string; duplicate: boolean; request_id: string }>;
};
export type TokenizedEquityQuery = { limit?: number; cursor?: string; underlyingTicker?: string };
export type AsyncValue<T> = { data: T | null; isLoading: boolean; error: Error | null; refresh: () => void };
type AsyncResult<T> = { request: object; refreshIndex: number; data: T | null; error: Error | null };

const TidelightContext = createContext<TidelightReactClient | null>(null);

export function TidelightProvider({ client, children }: { client: TidelightReactClient; children: ReactNode }) {
  return createElement(TidelightContext.Provider, { value: client }, children);
}

export function useTidelightClient(): TidelightReactClient {
  const client = useContext(TidelightContext);
  if (!client) throw new Error("useTidelightClient must be used inside TidelightProvider.");
  return client;
}

function asError(value: unknown) {
  return value instanceof Error ? value : new Error("Tidelight could not complete this request.");
}

export function useTokenizedEquities(query: TokenizedEquityQuery = {}): AsyncValue<InstrumentPage> {
  const client = useTidelightClient();
  const { limit, cursor, underlyingTicker } = query;
  const request = useMemo(() => ({ client, query: { limit, cursor, underlyingTicker } }), [client, limit, cursor, underlyingTicker]);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [result, setResult] = useState<AsyncResult<InstrumentPage> | null>(null);
  const refresh = useCallback(() => setRefreshIndex(index => index + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const read = async () => {
      try {
        const data = await request.client.listTokenizedEquities({ ...request.query, signal: controller.signal });
        if (!controller.signal.aborted) setResult({ request, refreshIndex, data, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => ({
          request, refreshIndex, data: previous?.request === request ? previous.data : null, error: asError(error),
        }));
      }
    };
    void read();
    return () => controller.abort();
  }, [request, refreshIndex]);

  const current = result?.request === request ? result : null;
  return { data: current?.data ?? null, isLoading: current?.refreshIndex !== refreshIndex, error: current?.refreshIndex === refreshIndex ? current.error : null, refresh };
}

export function useResearchJob(jobId: string | null, options: { pollIntervalMs?: number } = {}): AsyncValue<ResearchJob> {
  const client = useTidelightClient();
  const pollIntervalMs = options.pollIntervalMs ?? 0;
  const request = useMemo(() => ({ client, jobId, pollIntervalMs }), [client, jobId, pollIntervalMs]);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [result, setResult] = useState<AsyncResult<ResearchJob> | null>(null);
  const refresh = useCallback(() => setRefreshIndex(index => index + 1), []);
  const validPollInterval = Number.isInteger(pollIntervalMs) && pollIntervalMs >= 0 && pollIntervalMs <= 30000;

  useEffect(() => {
    const { client, jobId, pollIntervalMs } = request;
    if (!jobId || !validPollInterval) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      try {
        const data = await client.getResearchJob(jobId, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.job_id?.toLowerCase() !== jobId.toLowerCase()) throw new Error("Tidelight returned an unexpected research job.");
        setResult({ request, refreshIndex, data, error: null });
        if (pollIntervalMs > 0 && !["complete", "failed", "cancelled"].includes(data.status)) timer = setTimeout(read, pollIntervalMs);
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => ({
          request, refreshIndex, data: previous?.request === request ? previous.data : null, error: asError(error),
        }));
      }
    };
    void read();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [request, validPollInterval, refreshIndex]);
  const current = result?.request === request && result.refreshIndex === refreshIndex ? result : null;
  const error = !validPollInterval ? new RangeError("pollIntervalMs must be between 0 and 30000.") : current?.error ?? null;
  return { data: current?.data ?? null, isLoading: Boolean(jobId && validPollInterval && !current), error, refresh };
}

type AcceptedJob = { job_id: string; status: string; duplicate: boolean; request_id: string };
type MutationState = { owner: object; job: AcceptedJob | null; isLoading: boolean; error: Error | null };

const useClientLayoutEffect = typeof document === "undefined" ? useEffect : useLayoutEffect;

function useResearchMutation(client: TidelightReactClient) {
  const owner = useMemo(() => ({ client }), [client]);
  const activeOwner = useRef<object | null>(typeof document === "undefined" ? owner : null);
  const latest = useRef<MutationState | null>(null);
  const [state, setState] = useState<MutationState | null>(null);
  const current = state?.owner === owner ? state : null;

  useClientLayoutEffect(() => {
    activeOwner.current = owner;
    return () => { activeOwner.current = null; };
  }, [owner]);

  const canCancel = useCallback(() =>
    activeOwner.current === owner && current !== null && !current.isLoading && latest.current === current,
  [owner, current]);

  const run = useCallback(async <T,>(operation: () => Promise<T>, toJob: (value: T) => AcceptedJob, job: AcceptedJob | null = null) => {
    if (activeOwner.current !== owner) throw new Error("The Tidelight client is no longer active.");
    const pending = { owner, job, isLoading: true, error: null };
    latest.current = pending;
    setState(pending);
    const settle = (accepted: AcceptedJob | null, error: Error | null) => {
      if (activeOwner.current !== owner || latest.current !== pending) return;
      const next = { owner, job: accepted, isLoading: false, error };
      latest.current = next;
      setState(next);
    };
    try {
      const result = await operation();
      settle(toJob(result), null);
      return result;
    } catch (value) {
      const error = asError(value);
      settle(job, error);
      throw error;
    }
  }, [owner]);
  return { job: current?.job ?? null, isLoading: current?.isLoading ?? false, error: current?.error ?? null, run, canCancel };
}

export function useStartCompanyResearch() {
  const client = useTidelightClient();
  const { job, isLoading, error, run, canCancel } = useResearchMutation(client);
  const start = useCallback((ticker: string, idempotencyKey = globalThis.crypto.randomUUID()) =>
    run(() => client.startCompanyResearch(ticker, idempotencyKey), result => result), [client, run]);
  const cancel = useCallback(async () => {
    if (!job || !canCancel()) return null;
    return run(() => client.cancelResearchJob(job.job_id), result => {
      if (result.job_id?.toLowerCase() !== job.job_id.toLowerCase()) throw new Error("Tidelight returned an unexpected research job.");
      return { ...job, status: result.status };
    }, job);
  }, [client, job, run, canCancel]);
  return { job, isLoading, error, start, cancel };
}

export function useSubmitResearchAnswer() {
  const client = useTidelightClient();
  const { job, isLoading, error, run } = useResearchMutation(client);
  const submit = useCallback((ticker: string, question: string, options: { idempotencyKey?: string; contextJobId?: string; signal?: AbortSignal } = {}) =>
    run(() => {
      if (!client.submitResearchAnswer) throw new Error("This client does not support submitting research questions.");
      const { idempotencyKey = globalThis.crypto.randomUUID(), ...request } = options;
      return client.submitResearchAnswer(ticker, question, idempotencyKey, request);
    }, result => result), [client, run]);
  return { job, isLoading, error, submit };
}

export function TokenizedEquityGrid({ instruments, isLoading = false, error, onRetry }: {
  instruments: readonly TokenizedEquityInstrument[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  if (isLoading) return <div className="tidelight-react-grid" aria-busy="true" aria-label="Loading tokenized equity instruments">
    {Array.from({ length: 3 }, (_, index) => <div className="tidelight-react-card is-loading" aria-hidden="true" key={index}/>)}</div>;
  if (error) return <div className="tidelight-react-state" role="alert"><strong>Instruments could not be loaded.</strong><span>{error}</span>{onRetry && <button type="button" onClick={onRetry}>Try again</button>}</div>;
  if (instruments.length === 0) return <div className="tidelight-react-state" role="status"><strong>No matching instruments</strong><span>Tidelight returned no supported instruments for this query.</span></div>;
  return <div className="tidelight-react-grid" aria-label="Tidelight tokenized equity instruments">{instruments.map(item => <article className="tidelight-react-card" key={item.symbol}>
    <div className="tidelight-react-card-top"><span>{item.underlying_ticker}</span><span>{item.market_session_status}</span></div>
    <h3>{item.symbol}</h3><p>{item.issuer_name}</p><footer><span>{item.instrument_type.replaceAll("_", " ")}</span><span>{item.source}</span></footer>
  </article>)}</div>;
}

function plainResearchText(value: unknown) {
  if (typeof value !== "string") return "";
  const text = Array.from(value.replace(/\r\n?/g, "\n").replaceAll("\t", " ")).filter(char => {
    const code = char.charCodeAt(0);
    return char === "\n" || (code >= 32 && (code < 127 || code > 159));
  }).join("").trim();
  return /[^\s\p{Cf}]/u.test(text) ? text : "";
}

export function ResearchAnswerPanel({ answer, onViewResearch }: {
  answer: unknown;
  onViewResearch?: () => void;
}) {
  const record = answer && typeof answer === "object" ? answer as Record<string, unknown> : null;
  const status = record?.status;
  const canShowAnswer = status === "answered" || status === "partial";
  const parts = canShowAnswer && Array.isArray(record?.sections)
    ? record.sections.map(section => plainResearchText(section?.text)).filter(Boolean) : [];
  const limitation = canShowAnswer || status === "unavailable" ? plainResearchText(record?.limitation) : "";
  const note = limitation || (parts.length === 0 ? "No supported research answer was available."
    : status === "partial" ? "This answer covers only part of your question." : "");
  return <section aria-label="Research answer" className="tidelight-react-state tidelight-react-answer">
    {parts.map((part, index) => <p key={index}>{part}</p>)}
    {note && <p role={parts.length === 0 ? "status" : undefined}>{note}</p>}
    {onViewResearch && <button type="button" onClick={onViewResearch}>View research</button>}
  </section>;
}
