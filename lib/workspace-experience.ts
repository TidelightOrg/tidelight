export type ExperienceMode = "mini" | "pro";

export function resolveExperienceMode(savedPreference: string | null): ExperienceMode {
  return savedPreference === "pro" ? "pro" : "mini";
}
