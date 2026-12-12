import { scopeResearchQuestion, type ResearchTicker } from "./research-entry.ts";

export function createFlowHandoff() {
  let pending: { question: string; expires: number } | null = null;
  return {
    prepare(question: string, company?: ResearchTicker) {
      const text = question.trim();
      const scoped = company ? scopeResearchQuestion(text, company) : text;
      pending = text && scoped && scoped.length <= 500 ? { question: scoped, expires: Date.now() + 30_000 } : null;
    },
    clear() {
      pending = null;
    },
    take() {
      const draft = pending;
      pending = null;
      return draft && draft.expires > Date.now() ? draft.question : "";
    },
  };
}
