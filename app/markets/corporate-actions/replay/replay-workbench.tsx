"use client";

import { useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  buildCorporateActionReplayProof,
  CORPORATE_ACTION_REPLAY_INPUT_MAX_BYTES,
  EXAMPLE_CORPORATE_ACTION_REPLAY,
  runCorporateActionReplay,
  type CorporateActionReplayResult,
} from "@/lib/corporate-action-replay";
import styles from "./replay.module.css";

const displayNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
const utc = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
const exactUtc = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23", timeZone: "UTC" });
type Workspace = { input: unknown; result: CorporateActionReplayResult; example: boolean };

const reasonCopy: Record<string, string> = {
  split_adjusted_supplied_history_before_exact_effective_instant: "Prices and volume before the supplied split time were rescaled. Turnover was unchanged.",
  cash_dividend_is_not_a_split_adjustment_and_does_not_create_funding: "A cash dividend is not a split and was not applied to these prices or volume.",
  effective_instant_is_date_only_or_unknown: "No exact effective time was supplied.",
  candle_adjustment_basis_is_not_verified_unadjusted: "Source history was not declared unadjusted.",
  instrument_unit_basis_is_not_verified_share_equivalent: "Source rows were not confirmed by the input to be share-equivalent.",
  venue_effective_instant_falls_inside_a_candle_and_ohlc_cannot_be_safely_split: "The split time falls inside a candle. The available data doesn’t say how to divide that candle.",
  no_pre_effective_candles_in_history: "The file contains no complete candles before the split time.",
};

function saveJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function ReplayChart({ result }: { result: CorporateActionReplayResult }) {
  const titleId = useId();
  const chart = useMemo(() => {
    const series = result.originalCandles;
    const first = series[0].timestamp, last = series[series.length - 1].timestamp;
    const x = (stamp: number) => 64 + (stamp - first) * 582 / (last - first);
    const visible = new Set<number>([0, series.length - 1]);
    const stride = Math.max(1, Math.ceil(series.length / 240));
    for (let i = 0; i < series.length; i += stride) visible.add(i);
    const markers = result.events.flatMap(event => {
      if (event.effectiveAtMs === null || event.effectiveAtMs < first || event.effectiveAtMs > last || event.kind === "cash_dividend") return [];
      const after = series.findIndex(candle => candle.timestamp >= event.effectiveAtMs!);
      if (after > 0) visible.add(after - 1);
      if (after >= 0) visible.add(after);
      return [{ x: x(event.effectiveAtMs), id: event.actionId }];
    });
    let high = -Infinity, low = Infinity;
    for (const candle of [...series, ...result.candles]) {
      high = Math.max(high, candle.close);
      low = Math.min(low, candle.close);
    }
    const padding = Math.max((high - low) * 0.075, high * 0.005);
    const top = Math.min(Number.MAX_VALUE, high + padding), bottom = Math.max(0, low - padding);
    const y = (value: number) => 166 - ((value - bottom) / (top - bottom)) * 139;
    const indices = [...visible].sort((a, b) => a - b);
    const draw = (curve: typeof series) => indices.map(i => `${x(curve[i].timestamp).toFixed(2)},${y(curve[i].close).toFixed(2)}`).join(" ");
    return { first, last, top, bottom, markers, original: draw(series), replayed: draw(result.candles) };
  }, [result]);
  return <figure className={styles.figure}>
    <figcaption className={styles.chartHeading}><span>Closing price · {result.history.currency}</span><span>{result.instrument.ticker} · {result.instrument.venue}</span></figcaption>
    <svg className={styles.chart} viewBox="0 0 660 192" role="img" aria-labelledby={titleId}>
      <title id={titleId}>Original and replayed closing prices plotted on the same scale and UTC timeline</title>
      {[30, 76, 122, 167].map(y => <line key={y} x1="64" x2="646" y1={y} y2={y} className={styles.gridLine} />)}
      {chart.markers.map(marker => <line key={marker.id} x1={marker.x} x2={marker.x} y1="29" y2="167" className={styles.actionLine} />)}
      <polyline points={chart.original} className={styles.originalLine} />
      <polyline points={chart.replayed} className={styles.replayedLine} />
      <text x="60" y="23" textAnchor="end">{displayNumber.format(chart.top)}</text>
      <text x="60" y="167" textAnchor="end">{displayNumber.format(chart.bottom)}</text>
    </svg>
    <div className={styles.chartDates}><span>{utc.format(chart.first)} UTC</span><span>{utc.format(chart.last)} UTC</span></div>
    <ul className={styles.legend} aria-label="Chart key">
      <li><i className={styles.legendOriginal} aria-hidden="true" /> Original</li>
      <li><i className={styles.legendReplay} aria-hidden="true" /> Split-adjusted replay</li>
      {chart.markers.length > 0 && <li><i className={styles.legendMarker} aria-hidden="true" /> Supplied split time</li>}
    </ul>
  </figure>;
}

export default function ReplayWorkbench() {
  const fileInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const fileHelp = useId();

  function reset() {
    generation.current += 1;
    setWorkspace(null);
    setBusy(false);
    setError("");
    setStatus("");
    if (fileInput.current) fileInput.current.value = "";
  }

  function loadExample() {
    reset();
    setWorkspace({ input: EXAMPLE_CORPORATE_ACTION_REPLAY, result: runCorporateActionReplay(EXAMPLE_CORPORATE_ACTION_REPLAY), example: true });
    setStatus("Synthetic example loaded.");
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    reset();
    const revision = generation.current;
    setBusy(true);
    try {
      if (file.size > CORPORATE_ACTION_REPLAY_INPUT_MAX_BYTES) throw new Error("Use a JSON file smaller than 2 MB.");
      let input: unknown;
      try { input = JSON.parse(await file.text()); }
      catch { throw new Error("That file is not valid JSON. Download the template to see the required fields."); }
      const result = runCorporateActionReplay(input);
      if (generation.current !== revision) return;
      setWorkspace({ input, result, example: false });
      setStatus("Replay checked.");
    } catch (cause) {
      if (generation.current === revision) setError(cause instanceof Error ? cause.message : "Could not read that file.");
    } finally {
      if (generation.current === revision) setBusy(false);
    }
  }

  async function exportProof() {
    if (!workspace || busy) return;
    const revision = generation.current;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const proof = await buildCorporateActionReplayProof(workspace.input, workspace.result);
      if (generation.current !== revision) return;
      saveJson("tidelight-replay-proof.json", { ...proof, example: workspace.example });
      setStatus("Replay proof downloaded.");
    } catch {
      if (generation.current === revision) setError("Could not create the local proof. Try a browser that supports secure local hashing.");
    } finally {
      if (generation.current === revision) setBusy(false);
    }
  }

  const result = workspace?.result;
  const adjusted = result?.status === "adjusted" || result?.status === "partial";
  const firstChange = adjusted
    ? result.originalCandles.findIndex((candle, index) => candle.close !== result.candles[index]?.close)
    : -1;
  const localStatus = result?.status === "partial" ? "Partial replay"
    : adjusted ? "Replay ready" : result?.status === "not_applicable" ? "No split to replay" : "No adjustment applied";
  return <section className={styles.workbench} aria-label="Local replay workspace">
    <div className={styles.importPanel}>
      <div>
        <h2>Load price history and split terms</h2>
        <p id={fileHelp}>Use a Replay Lab JSON file with an exact cash instrument, the candle price basis and an exact sourced split time in UTC. Use public source links without tokens or query strings.</p>
      </div>
      <div className={styles.actions}>
        <input hidden ref={fileInput} type="file" accept="application/json,.json" aria-label="Replay Lab JSON file" onChange={loadFile} />
        <button className={styles.primary} type="button" aria-describedby={fileHelp} onClick={() => fileInput.current?.click()}>Open JSON file</button>
        <button className={styles.secondary} type="button" onClick={loadExample}>Try an example</button>
        <button className={styles.quiet} type="button" onClick={() => saveJson("tidelight-replay-input-template.json", EXAMPLE_CORPORATE_ACTION_REPLAY)}>Download template</button>
      </div>
      {busy && <p role="status" className={styles.feedback}>Checking locally…</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {status && <p role="status" className={styles.feedback}>{status}</p>}
    </div>

    {workspace && result ? <>
      <div className={styles.resultTop}>
        <div><h2>{localStatus}</h2><p>{workspace.example ? "Synthetic example. These are not market prices." : "Uses the sources and terms you supplied. Tidelight has not verified them independently."}</p></div>
        <div className={styles.actions}>
          <button className={styles.secondary} type="button" onClick={exportProof} disabled={busy}>Export replay proof</button>
          <button className={styles.quiet} type="button" onClick={reset}>Clear file</button>
        </div>
      </div>
      {adjusted && <>
        <dl className={styles.stats}>
          <div><dt>Changed candles</dt><dd>{displayNumber.format(result.affectedCandles)} of {displayNumber.format(result.candles.length)}</dd></div>
          {firstChange >= 0 && <div><dt>First changed close</dt><dd>{displayNumber.format(result.originalCandles[firstChange].close)} → {displayNumber.format(result.candles[firstChange].close)} <small>{result.history.currency}</small></dd></div>}
          <div><dt>Turnover</dt><dd>Unchanged</dd></div>
        </dl>
        <ReplayChart result={result} />
      </>}
      <section className={styles.evidence} aria-labelledby="replay-evidence-heading">
        <h3 id="replay-evidence-heading">Actions checked</h3>
        <p>Replay cutoff <time dateTime={result.asOf}>{utc.format(Date.parse(result.asOf))} UTC</time>
          {" · "}<a href={result.history.sourceUrl} target="_blank" rel="noreferrer">Supplied price-history source ↗</a>
        </p>
        <ul>
          {result.events.map(event => <li key={event.actionId}>
            <div><strong>{event.kind === "cash_dividend" ? "Cash dividend" : event.kind === "reverse_split" ? "Reverse split" : "Stock split"}{event.ratio ? ` · ${event.ratio.newShares}-for-${event.ratio.oldShares}` : ""}</strong>
              <span className={styles.flag} data-applied={event.outcome === "applied"}>{event.outcome === "applied" ? "Applied to replay" : "Not applied"}</span>
            </div>
            <p>{reasonCopy[event.reason] ?? "This action wasn’t applied."}</p>
            {event.effectiveAtMs !== null ? <time dateTime={new Date(event.effectiveAtMs).toISOString()}>{exactUtc.format(event.effectiveAtMs)} UTC</time>
              : event.date && <time dateTime={event.date}>{event.date} (date only)</time>}
            {(event.effectiveAtMs !== null || event.date) && " · "}
            <a href={event.source.url} target="_blank" rel="noreferrer">Supplied action source ↗</a>
          </li>)}
        </ul>
      </section>
    </> : <section className={styles.empty} aria-labelledby="replay-empty-heading">
      <div><h2 id="replay-empty-heading">Compare before and after a split</h2><p>The replay checks the cash instrument, the adjustment basis and the supplied split boundary before changing a price.</p></div>
      <ol><li>Keep the original history.</li><li>Adjust only candles before the split.</li><li>Export the result and its audit trail.</li></ol>
    </section>}
  </section>;
}
