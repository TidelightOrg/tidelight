"use client";

import { useEffect, useRef, useState } from "react";
import { localizeAfterHydration } from "@/app/ui/language-provider";
import { calculateOptionExpiry, type ExpiryInputs, type ExpiryResult } from "@/lib/private-options-expiry";
import styles from "./expiry.module.css";

type Calculation = Extract<ExpiryResult, { status: "calculated" }>;
const empty: ExpiryInputs = { option: "", side: "", strike: "", premium: "", fees: "", prices: "" };
const money = (value: string) => (value.startsWith("-") ? "−$" + value.slice(1) : "$" + value);
const signed = (value: string) => (value !== "0.00" && !value.startsWith("-") ? "+" : "") + money(value);
const fields = { strike: "Strike price", premium: "Assumed entry premium", fees: "Total fees per share" } as const;
const references = [
  ["Long call", "long-call"], ["Long put", "long-put"],
  ["Short call", "naked-call-uncovered-call-short-call"], ["Short put", "naked-put-uncovered-put-short-put"],
];

function boundary(point: Calculation["breakEven"]) {
  if (point.kind === "none") return "None at a nonnegative price";
  return (point.kind === "atOrBelow" ? "At or below " : point.kind === "atOrAbove" ? "At or above " : "") + money(point.price);
}

function Summary({ result }: { result: Calculation }) {
  const [selected, setSelected] = useState(result.firstPrice);
  const current = result.scenarios.find(row => row.price === selected) ?? result.scenarios[0];
  const holder = result.side === "long";
  return <>
    <div aria-live="polite">
      <p>{holder ? "Long" : "Short"} {result.option} · share price {money(current.price)}</p>
      <h2 data-outcome={current.outcome}>{signed(current.net)} <span>per share</span></h2>
      <p>{holder ? "Intrinsic value " + money(current.intrinsic) + " − premium " + money(result.premium)
        : "Premium " + money(result.premium) + " − intrinsic value " + money(current.intrinsic)} − fees {money(result.fees)}</p>
    </div>
    <dl className={styles.bounds}>
      <div><dt>Break-even price</dt><dd>{boundary(result.breakEven)}</dd></div>
      <div><dt>Best net result</dt><dd>{result.bestNet === null ? "No upper limit" : signed(result.bestNet)}</dd></div>
      <div><dt>Worst net result</dt><dd>{result.worstNet === null ? "Unlimited loss" : signed(result.worstNet)}</dd></div>
    </dl>
    <div className={styles.prices} role="group" aria-label="Explore expiry scenarios">
      <div><span>Expiry price</span><span>Net per share</span></div>
      {result.scenarios.map(row => <button key={row.price} type="button" data-outcome={row.outcome}
        aria-pressed={current.price === row.price} onClick={() => setSelected(row.price)}>
        <span>{money(row.price)}</span>
        <span aria-hidden="true" className={styles.bar}><i style={{
          width: row.relativeSize / 2 + "%", left: (row.outcome === "loss" ? 50 - row.relativeSize / 2 : 50) + "%",
        }} /></span>
        <strong>{signed(row.net)}</strong>
      </button>)}
    </div>
    <p>Bounds cover every nonnegative share price, not just the rows shown. Bars compare net amounts, not probabilities.</p>
  </>;
}

function Guide({ side, option }: ExpiryInputs) {
  return <div className={styles.guide}>
    <h2>How the payoff works</h2>
    <div className={styles.diagrams}>
      {(["call", "put"] as const).map(kind => <div key={kind} data-active={option === kind}>
        <svg viewBox="0 0 160 74" aria-hidden="true" fill="none" stroke="currentColor">
          <path d="M6 60H154M80 8V66" strokeDasharray="3 4" opacity=".45" />
          <path d={kind === "call" ? "M6 60 H80 L154 8" : "M6 8 L80 60 H154"} strokeWidth="3" strokeLinecap="round" />
          <circle cx="80" cy="60" r="4" fill="currentColor" />
        </svg>
        <h3>{kind === "call" ? "Call" : "Put"}</h3>
        <p>{kind === "call" ? "Value above the strike" : "Value below the strike"}</p>
      </div>)}
    </div>
    <p>These lines show intrinsic value before premium and fees. It never drops below zero.</p>
    <p>{side === "short" ? "The writer receives the premium, then subtracts intrinsic value and fees."
      : side === "long" ? "The holder receives intrinsic value, then subtracts the premium and fees."
      : "The holder pays the premium. The writer receives it and takes on the obligation. Both pay their own fees."}</p>
  </div>;
}

export default function ExpiryScenario() {
  const [input, setInput] = useState(empty);
  const [result, setResult] = useState<ExpiryResult | null>(null);
  const panel = useRef<HTMLElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const error = result?.status === "invalid" ? result : null;

  useEffect(() => {
    if (!result) return;
    const focus = result.status === "calculated" ? panel.current : message.current;
    focus?.focus({ preventScroll: true });
    focus?.scrollIntoView?.({ block: result.status === "calculated" ? "start" : "nearest" });
  }, [result]);

  function edit(next: Partial<ExpiryInputs>) {
    setInput(previous => ({ ...previous, ...next }));
    setResult(null);
  }

  return <>
    <div className={styles.split} {...localizeAfterHydration}>
      <section className={styles.inputs} aria-label="Hypothetical option terms">
        <fieldset>
          <legend>Option</legend>
          <div>{(["call", "put"] as const).map(option => <button type="button" key={option}
            aria-pressed={input.option === option} onClick={() => edit({ option })}>{option === "call" ? "Call" : "Put"}</button>)}</div>
        </fieldset>
        <fieldset>
          <legend>Side</legend>
          <div>{(["long", "short"] as const).map(side => <button type="button" key={side}
            aria-pressed={input.side === side} onClick={() => edit({ side })}>{side === "long" ? "Holder · long" : "Writer · short"}</button>)}</div>
        </fieldset>
        {input.side === "short" && input.option === "call" &&
          <p className={styles.warning}>A short call on its own can lose an unlimited amount as the share price rises.</p>}
        <p>Use USD per share. Assume entry at the stated premium and the same total fees at every expiry price.</p>
        {(Object.keys(fields) as (keyof typeof fields)[]).map(key => <label key={key}>
          {fields[key]}
          <input inputMode="decimal" maxLength={24} autoComplete="off" spellCheck={false} value={input[key]}
            aria-invalid={error?.field === key} onChange={e => edit({ [key]: e.target.value })} />
        </label>)}
        <label>Share prices at expiry
          <textarea rows={3} maxLength={360} spellCheck={false} autoComplete="off" value={input.prices}
            aria-describedby="expiry-prices-hint" aria-invalid={error?.field === "prices"} onChange={e => edit({ prices: e.target.value })} />
          <small id="expiry-prices-hint">One to twelve prices, one per line. No commas.</small>
        </label>
        {error && <p className={styles.warning} tabIndex={-1} role="alert" ref={message}>{error.message}</p>}
        <div className={styles.actions}>
          <button type="button" onClick={() => setResult(calculateOptionExpiry(input))}>Calculate</button>
          <button type="button" onClick={() => edit(empty)}>Clear</button>
        </div>
      </section>
      <section className={styles.panel} tabIndex={-1} ref={panel} aria-label="Option payoff">
        {result?.status === "calculated" ? <Summary result={result} /> : <Guide {...input} />}
      </section>
    </div>
    <details className={styles.method} {...localizeAfterHydration}>
      <summary>Assumptions and sources</summary>
      <p>One plain option held to expiry, measured per underlying share. A call’s intrinsic value is the share price minus the strike, floored at zero. A put reverses that subtraction. Net amounts include the entered premium and fees.</p>
      <p>This is not a contract quote or a prediction. No multiplier, assignment, exercise, settlement, margin, taxes, financing, early exit or adjustments are modeled. It does not represent a venue’s contract or imply a fill.</p>
      <nav aria-label="Options Industry Council explanations">{references.map(([title, path]) =>
        <a key={path} href={"https://www.optionseducation.org/strategies/all-strategies/" + path} target="_blank" rel="noreferrer">{title} ↗</a>)}</nav>
    </details>
  </>;
}
