import { researchCompanies, type ResearchTicker } from "./research-entry.ts";

export const RESEARCH_DRAFT_STORAGE_KEY = "tidelight:research-draft:v1";
export const RESEARCH_DRAFT_MAX_AGE_MS = 15 * 60 * 1000;

export type ResearchDraftSource = { title: string; url: string; excerpt: string };
export type ResearchDraft = {
  version: 1;
  savedAt: number;
  question: string;
  briefQuestion: string;
  company: ResearchTicker;
  sources: ResearchDraftSource[];
};

type ResearchDraftInput = Omit<ResearchDraft, "version" | "savedAt">;

export function createResearchDraft(input: ResearchDraftInput, savedAt = Date.now()): ResearchDraft {
  return { version: 1, savedAt, ...input, sources: input.sources.map((source) => ({ ...source })) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validSource(value: unknown): value is ResearchDraftSource {
  return isRecord(value)
    && typeof value.title === "string" && value.title.length <= 200
    && typeof value.url === "string" && value.url.length <= 4_096
    && typeof value.excerpt === "string" && value.excerpt.length <= 6_000;
}

export function parseResearchDraft(value: unknown, now = Date.now()): ResearchDraft | null {
  if (!isRecord(value)
    || value.version !== 1
    || typeof value.savedAt !== "number"
    || !Number.isFinite(value.savedAt)
    || value.savedAt > now + 60_000
    || now - value.savedAt > RESEARCH_DRAFT_MAX_AGE_MS
    || typeof value.question !== "string" || value.question.length > 500
    || typeof value.briefQuestion !== "string" || value.briefQuestion.length > 500
    || typeof value.company !== "string" || !Object.hasOwn(researchCompanies, value.company)
    || !Array.isArray(value.sources) || value.sources.length < 1 || value.sources.length > 5
    || !value.sources.every(validSource)) return null;

  return {
    version: 1,
    savedAt: value.savedAt,
    question: value.question,
    briefQuestion: value.briefQuestion,
    company: value.company as ResearchTicker,
    sources: value.sources.map((source) => ({ ...source })),
  };
}

export function researchResumePath(company: ResearchTicker): string {
  return `/research?resume=1&symbol=${encodeURIComponent(company)}`;
}
