import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const API_ROOT = "https://api.tidelight.app/v1";
const JOB_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TERMINAL = new Set(["complete", "failed", "cancelled"]);

async function request(apiKey, path, init = {}, fetchImpl = fetch) {
  const response = await fetchImpl(`${API_ROOT}${path}`, {
    ...init,
    redirect: "error",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body?.error ?? {};
    throw new Error(`Tidelight API ${response.status}: ${error.code ?? "request_failed"} (request ${error.request_id ?? response.headers.get("x-request-id") ?? "unavailable"})`);
  }
  return body;
}

function validate(apiKey, maxPolls) {
  if (!apiKey) throw new Error("Set TIDELIGHT_API_KEY in your environment.");
  if (!Number.isInteger(maxPolls) || maxPolls < 1 || maxPolls > 300) throw new RangeError("maxPolls must be an integer from 1 to 300.");
}

export async function readResearchJob(apiKey, jobId, { fetchImpl = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), maxPolls = 60 } = {}) {
  validate(apiKey, maxPolls);
  if (typeof jobId !== "string" || !JOB_ID.test(jobId)) throw new Error("Provide a valid research job ID.");
  for (let attempt = 0; attempt < maxPolls; attempt++) {
    let job;
    try {
      job = await request(apiKey, "/research/jobs/" + jobId, {}, fetchImpl);
    } catch (error) {
      throw new Error(error.message + " Check the same job with --job " + jobId + ".", { cause: error });
    }
    if (typeof job?.job_id !== "string" || job.job_id.toLowerCase() !== jobId.toLowerCase()) throw new Error("Tidelight returned an unexpected research job.");
    if (TERMINAL.has(job.status)) return job;
    if (attempt + 1 < maxPolls) await pause(2_000);
  }
  throw new Error("Research is still running after bounded polling. Resume with --job " + jobId + ".");
}

export async function runCompanyResearch(apiKey, ticker, options = {}) {
  const { question, contextJobId, maxPolls = 60, fetchImpl = fetch } = options;
  validate(apiKey, maxPolls);
  if (typeof ticker !== "string" || !/^[A-Za-z][A-Za-z0-9.]{0,9}$/.test(ticker)) throw new Error("Provide a supported stock ticker.");
  const body = { ticker: ticker.toUpperCase() };
  if (question !== undefined) {
    const clean = typeof question === "string" ? question.trim().replace(/\s+/g, " ") : "";
    const chars = Array.from(clean);
    if (chars.length < 5 || chars.length > 500 || chars.some(char => {
      const code = char.codePointAt(0);
      return code < 32 || (code >= 0xd800 && code <= 0xdfff);
    })) throw new Error("Provide a question in 5 to 500 characters.");
    body.question = clean;
  }
  if (contextJobId !== undefined) {
    if (!body.question || typeof contextJobId !== "string" || !JOB_ID.test(contextJobId)) throw new Error("Use --context-job with a question and a valid previous job ID.");
    body.context_job_id = contextJobId;
  }
  const started = await request(apiKey, body.question ? "/research/answers" : "/research/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "example-" + crypto.randomUUID() },
    body: JSON.stringify(body),
  }, fetchImpl);
  return readResearchJob(apiKey, started?.job_id, options);
}

function plain(value) {
  return typeof value === "string" ? value.replace(/\p{Cc}/gu, " ").trim() : "";
}

export function formatAnswer(job) {
  const answer = job.result?.answer;
  const paragraphs = [];
  if (job.status !== "complete") {
    paragraphs.push("Research " + job.status + ".");
  } else if (["answered", "partial", "unavailable"].includes(answer?.status)) {
    for (const section of Array.isArray(answer.sections) ? answer.sections : []) {
      const text = plain(section?.text);
      if (text) paragraphs.push(text);
    }
    if (plain(answer.limitation)) paragraphs.push(plain(answer.limitation));
    else if (answer.status === "unavailable") paragraphs.push("No supported research answer was available.");
    else if (answer.status === "partial") paragraphs.push("Only part of this question could be verified.");
  }
  if (!paragraphs.length) paragraphs.push("No supported research answer was available.");
  paragraphs.push("Inspect this job: node rest/research.mjs --job " + job.job_id + " --json");
  return paragraphs.join("\n\n");
}

export async function runExample(args, apiKey, options = {}) {
  const { values, positionals: [ticker, question, ...extra] } = parseArgs({
    args, allowPositionals: true,
    options: { "context-job": { type: "string" }, job: { type: "string" }, json: { type: "boolean" } },
  });
  const existing = values.job !== undefined;
  if (extra.length || (existing ? ticker !== undefined || values["context-job"] !== undefined : !ticker)) {
    throw new Error("Usage: node rest/research.mjs <TICKER> [\"QUESTION\"] [--context-job ID] [--json] or --job ID [--json]");
  }
  const job = existing
    ? await readResearchJob(apiKey, values.job, options)
    : await runCompanyResearch(apiKey, ticker, { ...options, question, contextJobId: values["context-job"] });
  if (values.json) return JSON.stringify(job, null, 2);
  if (existing || question !== undefined) return formatAnswer(job);
  return JSON.stringify({ job_id: job.job_id, ticker: job.ticker, status: job.status, request_id: job.request_id, result: job.result, error: job.error }, null, 2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runExample(process.argv.slice(2), process.env.TIDELIGHT_API_KEY)
    .then(output => console.log(output))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
