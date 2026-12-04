export function simpleResearchEvidenceNote(answerUnknown: boolean) {
  return answerUnknown
    ? "Try a different source or make your question more specific."
    : "The quotes below appear in the source. Support and challenge labels are AI interpretations, not fact checks.";
}

export function simpleResearchClaimLabel(stance: string) {
  if (stance === "supports") return "Supports";
  if (stance === "contradicts") return "Challenges";
  if (stance === "context") return "Context";
  return "";
}
