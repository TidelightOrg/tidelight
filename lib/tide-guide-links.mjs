const APP_ORIGIN = "https://tidelight.app";
const APPROVED_EXTERNAL_LINKS = new Set([
  "https://docs.tidelight.app",
  "https://www.bitget.com/docs/uta/demo-trading/rest-api",
]);

export function normalizeGuideResources(value) {
  if (!Array.isArray(value)) return [];
  const normalized = [];
  const seen = new Set();

  for (const candidate of value.slice(0, 12)) {
    if (!candidate || typeof candidate !== "object") continue;
    const label = "label" in candidate && typeof candidate.label === "string" ? candidate.label.trim().slice(0, 100) : "";
    const inputHref = "href" in candidate && typeof candidate.href === "string" ? candidate.href.trim() : "";
    if (!label || !inputHref || inputHref.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(inputHref)) continue;

    let href = "";
    if (inputHref.startsWith("/") && !inputHref.startsWith("//")) {
      try {
        const parsed = new URL(inputHref, APP_ORIGIN);
        if (parsed.origin === APP_ORIGIN) href = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      } catch { }
    } else if (APPROVED_EXTERNAL_LINKS.has(inputHref)) {
      href = inputHref;
    }

    if (href && !seen.has(href)) {
      normalized.push({ label, href });
      seen.add(href);
    }
    if (normalized.length === 3) break;
  }
  return normalized;
}

export function normalizeGuideMessages(value) {
  if (!Array.isArray(value)) return [];
  const normalized = [];
  for (const candidate of value.slice(-24)) {
    if (!candidate || typeof candidate !== "object") continue;
    if (!("role" in candidate) || (candidate.role !== "user" && candidate.role !== "assistant")) continue;
    if (!("content" in candidate) || typeof candidate.content !== "string" || candidate.content.length > 1200) continue;
    normalized.push({
      role: candidate.role,
      content: candidate.content,
      links: normalizeGuideResources("links" in candidate ? candidate.links : []),
      ...("source" in candidate && (candidate.source === "knowledge" || candidate.source === "ai") ? { source: candidate.source } : {}),
    });
  }
  return normalized;
}
