"use client";

import { useEffect, useRef, useState } from "react";
import { localizeAfterHydration } from "@/app/ui/language-provider";
import {
  MAX_DOCUMENT_BYTES, blankWorksheet, compareWorksheet, exampleWorksheet, exportWorksheet,
  fieldLimit, modes, readWorksheet, sessions,
  type Comparison, type Mode, type Values, type Worksheet,
} from "@/lib/private-market-workbench";
import styles from "./workbench.module.css";

const labels = { premium: "Premium", funding: "Funding", depth: "Depth" };
const notes = {
  premium: "Compare last prices from the same session, up to 60 seconds apart. Enter the same underlying share ID on both sides.",
  funding: "Compare ordinary funding for two linear perpetuals on the same underlying, up to 60 seconds apart. Exclude dividends and other adjustments.",
  depth: "Use the same token, network, session and base units. Take the two order books no more than 5 seconds apart.",
};
const captions: Record<string, string> = {
  source: "Venue or source", instrument: "Instrument symbol", currency: "Quote currency",
  observedAt: "Observed at · UTC", session: "Market session", price: "Last price",
  ratePct: "Rate per period (%)", positivePayer: "Who pays a positive rate?",
  intervalHours: "Interval (hours)", settlementAt: "Settlement · UTC", basis: "Contract and rate",
  bids: "Bids · high to low", asks: "Asks · low to high", ratio: "Shares per token",
  quantity: "Target quantity (tokens)", bandBps: "Band (basis points)",
};
const choices: Record<string, string[]> = {
  session: sessions, positivePayer: ["Long", "Short"], intervalHours: ["1", "2", "4", "8"], basis: ["Linear periodic"],
};

function Fields({ values, mode, edit }: { values: Values; mode: Mode; edit: (key: string, value: string) => void }) {
  return <div className={styles.fields}>{Object.entries(values).map(([key, value]) => {
    const title = key === "assetId" ? mode === "depth" ? "Asset ID (network:token)" : "Underlying ID (namespace:identifier)"
      : key === "currency" && mode === "funding" ? "Settlement currency" : captions[key];
    const book = key === "bids" || key === "asks";
    const date = key === "observedAt" || key === "settlementAt";
    const decimal = ["price", "quantity", "ratio"].includes(key);
    const full = ["ratio", "assetId", "observedAt", "settlementAt", "basis"].includes(key);
    const change = (next: string) => edit(key, key === "currency" ? next.toUpperCase() : next);
    return <label key={key} className={full ? styles.full : undefined}>
      <span>{title}</span>
      {choices[key] ? <select autoComplete="off" value={value} onChange={e => change(e.target.value)}>
        <option value="">Select</option>
        {choices[key].map(choice => <option key={choice} value={choice}>{choice}</option>)}
      </select> : book ? <textarea autoComplete="off" spellCheck={false} rows={4} maxLength={fieldLimit(key)} value={value}
        aria-describedby="book-help" onChange={e => change(e.target.value)} />
        : <input autoComplete="off" spellCheck={false} type={date ? "datetime-local" : "text"} step={date ? 1 : undefined}
          maxLength={fieldLimit(key)} inputMode={decimal ? "decimal" : key === "bandBps" ? "numeric" : undefined}
          value={value} onChange={e => change(e.target.value)} />}
    </label>;
  })}</div>;
}

function Result({ result, sheet }: { result: Extract<Comparison, { status: "calculated" }>; sheet: Worksheet }) {
  const funding = sheet.mode === "funding";
  const max = sheet.mode === "depth" ? 100 : Math.max(...result.readings.map(item => Math.abs(Number(item.value)))) || 1;
  return <section className={styles.result} aria-label="Comparison result">
    <div>
      <p>{result.title}</p>
      <h2>{result.summary}</h2>
      <p>{result.explanation}</p>
    </div>
    <div className={styles.readings}>
      {result.readings.map((item, index) => {
        const value = Number(item.value);
        const width = Math.abs(value) / max * (funding ? 50 : 100);
        const offset = funding ? 50 - (value < 0 ? width : 0) : 0;
        return <div key={index} className={styles.reading}>
          <div><span>{index ? "B" : "A"} · {item.label}</span><strong>{item.value} {item.unit}</strong></div>
          <div aria-hidden="true" className={styles.track} data-signed={funding}>
            <i style={{ width: width + "%", marginLeft: offset + "%" }} />
          </div>
          <p>{item.detail}</p>
        </div>;
      })}
    </div>
    <details className={styles.evidence}>
      <summary>Source details · {result.skewSeconds}s apart</summary>
      {[sheet.left, sheet.right].map((leg, index) => <p key={index}>
        {index ? "B" : "A"} · {leg.source} · {leg.instrument} · {leg.assetId} · {leg.currency}<br />
        {leg.observedAt.replace("T", " ")} UTC · {funding ? "Settlement " + leg.settlementAt.replace("T", " ") + " UTC" : leg.session}
        {funding && <><br />Entered rate: {leg.ratePct}% · Positive rate paid by {leg.positivePayer === "Long" ? "longs" : "shorts"} · Every {leg.intervalHours} {leg.intervalHours === "1" ? "hour" : "hours"}</>}
      </p>)}
    </details>
  </section>;
}

function hasInput(sheet: Worksheet) {
  return [sheet.left, sheet.right, sheet.parameters].some(group => Object.values(group).some(Boolean));
}

async function readLocalFile(file: File) {
  const next = readWorksheet(await file.text());
  return next ? { next, checked: compareWorksheet(next, Date.now()) } : null;
}

export default function PrivateWorkbench() {
  const [drafts, setDrafts] = useState(() => ({
    premium: blankWorksheet("premium"), funding: blankWorksheet("funding"), depth: blankWorksheet("depth"),
  }));
  const [mode, setMode] = useState<Mode>("premium");
  const [result, setResult] = useState<Comparison | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const sheet = drafts[mode];

  function resetResult() {
    request.current += 1;
    setResult(null);
  }

  function replace(next: Worksheet) {
    resetResult();
    setDrafts(previous => ({ ...previous, [next.mode]: next }));
    setMode(next.mode);
  }

  function edit(group: "left" | "right" | "parameters", key: string, value: string) {
    replace({ ...sheet, [group]: { ...sheet[group], [key]: value } });
  }

  useEffect(() => {
    if (!result) return;
    output.current?.focus({ preventScroll: true });
    output.current?.scrollIntoView?.({ block: "nearest" });
  }, [result]);

  function show(next: Comparison) {
    setResult(next);
  }

  async function importDocument(file: File) {
    resetResult();
    const id = request.current;
    const error = "Choose a Tidelight worksheet (.json) up to 24 KB. Download an example for the format.";
    if (file.size > MAX_DOCUMENT_BYTES) return show({ status: "incomplete", message: error });
    try {
      const contents = await readLocalFile(file);
      if (id !== request.current) return;
      if (!contents) return show({ status: "incomplete", message: error });
      const { next, checked } = contents;
      if (checked.status === "incomplete") return show({ status: "incomplete", message: "File not imported. " + checked.message });
      if (hasInput(drafts[next.mode])) return show({ status: "incomplete", message: "Clear your " + labels[next.mode] + " worksheet before importing its replacement." });
      replace(next);
      show(checked);
    } catch {
      if (id === request.current) show({ status: "incomplete", message: error });
    }
  }

  function save() {
    const json = exportWorksheet(sheet, Date.now());
    if (!json) return show({ status: "incomplete", message: "Check the inputs again before downloading." });
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tidelight-" + mode + ".json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className={styles.workbench} {...localizeAfterHydration}>
    <div role="group" aria-label="Comparison type" className={styles.switcher}>
      {modes.map(key => <button key={key} type="button" aria-pressed={key === mode} onClick={() => {
        if (key !== mode) { resetResult(); setMode(key); }
      }}>{labels[key]}</button>)}
    </div>
    <div className={styles.actions}>
      <button type="button" onClick={() => input.current?.click()}>Import JSON</button>
      <input ref={input} type="file" hidden aria-label="Choose worksheet" accept=".json,application/json" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void importDocument(file);
      }} />
      {hasInput(sheet) ? <button type="button" onClick={() => replace(blankWorksheet(mode))}>Clear {labels[mode]}</button>
        : <button type="button" onClick={() => {
          const next = exampleWorksheet(mode);
          replace(next);
          show(compareWorksheet(next, Date.now()));
        }}>Try example</button>}
    </div>
    <div className={styles.output} tabIndex={-1} ref={output} aria-live="polite" aria-atomic="true">
      <p className={styles.status}>{sheet.origin === "illustration" ? "Example worksheet · not market data" : "Your inputs · not independently verified"}
        {result?.status === "calculated" && <> · <time>{sheet.left.observedAt.slice(0, 10)} UTC</time></>}</p>
      {result?.status === "incomplete" ? <p role="alert" className={styles.error}>{result.message}</p>
        : result && <Result sheet={sheet} result={result} />}
      {result?.status === "calculated" && <button type="button" onClick={save}>Download JSON</button>}
    </div>
    <p className={styles.help}>{notes[mode]}</p>
    {mode === "depth" && <p id="book-help" className={styles.help}>Enter one price and quantity per line, separated by a space. Use up to 40 levels per side. Coverage uses the smaller of bid and ask size, capped at 100%.</p>}
    {mode === "funding" && <p className={styles.help}>Enter a signed percentage, not a decimal fraction. A rate of 0.01% is 1 basis point (bp).</p>}
    <div className={styles.pair}>
      {(["left", "right"] as const).map(side => <fieldset key={side}>
        <legend>{side === "left" ? mode === "premium" ? "A · Token" : "A · Venue" : mode === "premium" ? "B · Share" : "B · Venue"}</legend>
        <Fields mode={mode} values={sheet[side]} edit={(key, value) => edit(side, key, value)} />
      </fieldset>)}
    </div>
    {mode !== "funding" && <div className={styles.parameters}>
      <Fields mode={mode} values={sheet.parameters} edit={(key, value) => edit("parameters", key, value)} />
    </div>}
    <div className={styles.finish}>
      <button className={styles.primary} type="button" onClick={() => {
        resetResult();
        show(compareWorksheet(sheet, Date.now()));
      }}>Compare</button>
    </div>
    <p className={styles.help}>Only import worksheets from a trusted source. Download an example for the JSON format. Results are recalculated from the inputs. Do not include account details or keys.</p>
  </div>;
}
