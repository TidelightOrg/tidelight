import { applyBitgetCatalogObservation, hasBitgetObservedVenueStatus } from "./bitget-listing-observations.ts";
import { isMarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";

const scopes = ["SPOT", "USDT-FUTURES"];
const schemaVersion = "tidelight.bitget-hosted-listing-state/v1";
const observationVersion = "tidelight.bitget-listing-observation/v1";
const maxStateBytes = 32 * 1024 * 1024;
const reportLimit = 100;

function validClock(clock) {
  const stamp = value => typeof value === "string" && Number.isFinite(Date.parse(value)) &&
    new Date(Date.parse(value)).toISOString() === value;
  return clock && stamp(clock.observedAt) && stamp(clock.providerTimestamp);
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validObservation(observation) {
  if (observation?.schemaVersion !== observationVersion || !record(observation.clocks) ||
      !record(observation.lastGoodEntries) || !Object.entries(observation.clocks).every(([scope, clock]) =>
        scopes.includes(scope) && validClock(clock))) return false;
  const entries = Object.entries(observation.lastGoodEntries);
  return entries.length <= 16_000 && entries.every(([id, entry]) => {
    const instrument = entry?.instrument;
    if (!isMarketInstrumentDescriptorV1(instrument) || !hasBitgetObservedVenueStatus(instrument) || instrument.id !== id ||
        instrument.providerId !== "bitget" || instrument.venueId !== "bitget" ||
        !scopes.includes(instrument.venueProductId) || entry.sourceId !== "bitget-catalog:" + instrument.venueProductId ||
        !validClock(entry)) return false;
    const clock = observation.clocks[instrument.venueProductId];
    return clock && entry.observedAt <= clock.observedAt && entry.providerTimestamp <= clock.providerTimestamp;
  });
}

function validEntry(entry) {
  const value = entry?.value;
  if (typeof entry?.revision !== "string" || !entry.revision.length || value?.schemaVersion !== schemaVersion ||
      !validObservation(value.observation) || !record(value.baselined) ||
      !Object.entries(value.baselined).every(([scope, flag]) => scopes.includes(scope) && flag === true)) return false;
  const backedScopes = new Set(Object.values(value.observation.lastGoodEntries).map(item => item.instrument.venueProductId));
  return scopes.every(scope => Object.hasOwn(value.baselined, scope) === backedScopes.has(scope));
}

export async function runBitgetHostedListingObservation({ enabled = false, store, loadCatalog, now = Date.now } = {}) {
  if (enabled !== true) return { status: "disabled" };
  let writing = false;
  try {
    const current = await store.read();
    if (current !== null && !validEntry(current)) return { status: "invalid_state" };
    const previous = current?.value.observation ?? null;
    const priorBaselines = current?.value.baselined ?? {};
    const catalog = await loadCatalog();
    const outcome = applyBitgetCatalogObservation(previous, catalog, now());
    if (!validObservation(outcome.state)) return { status: "invalid_observation" };
    const accepted = scopes.filter(scope => {
      const clock = outcome.state.clocks[scope];
      const before = previous?.clocks[scope];
      return outcome.sources[scope] === "available" && clock &&
        (!before || (clock.observedAt > before.observedAt && clock.providerTimestamp > before.providerTimestamp));
    });
    if (!accepted.length) return { status: "no_evidence", sources: outcome.sources };

    const baselined = { ...priorBaselines };
    const baselinedNow = accepted.filter(scope => !Object.hasOwn(priorBaselines, scope) &&
      outcome.events.some(event => event.category === scope));
    for (const scope of baselinedNow) baselined[scope] = true;
    const changes = outcome.events.filter(event => Object.hasOwn(priorBaselines, event.category));
    const report = {
      sources: outcome.sources,
      baselinedNow,
      changeCount: changes.length,
      changes: changes.slice(0, reportLimit),
      confirmedDelistings: 0,
    };
    const value = { schemaVersion, observation: outcome.state, baselined, report };
    if (new TextEncoder().encode(JSON.stringify(value)).byteLength > maxStateBytes) return { status: "state_too_large" };
    writing = true;
    const committed = await store.compareAndSwap(current?.revision ?? null, value);
    if (committed !== true) return { status: committed === false ? "not_committed" : "commit_unknown" };
    return { status: "committed", report };
  } catch {
    return { status: writing ? "commit_unknown" : "unavailable" };
  }
}
