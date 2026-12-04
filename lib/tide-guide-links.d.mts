export type GuideResource = { label: string; href: string };

export type GuideMessage = {
  role: "user" | "assistant";
  content: string;
  links: GuideResource[];
  source?: "knowledge" | "ai";
};

export function normalizeGuideResources(value: unknown): GuideResource[];
export function normalizeGuideMessages(value: unknown): GuideMessage[];
