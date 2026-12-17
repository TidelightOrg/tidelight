export const BITGET_CATALOG_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function bitgetCatalogEvidenceWindow(value: unknown): number {
  if (value === undefined) return BITGET_CATALOG_MAX_AGE_MS;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? Math.min(value, BITGET_CATALOG_MAX_AGE_MS) : 0;
}
