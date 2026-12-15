import Link from "next/link";
import "./demo.css";

const steps = [
  { number: "01", track: "AI TRADING DESK", title: "Start with an event", body: "Frame a company or market question. In Simple view, choose a supported public source. In Full view, you can paste a passage. Then compare each claim with the quote shown beneath it.", href: "/research", action: "Open Research Desk" },
  { number: "02", track: "TOKENIZED EQUITIES", title: "Map the exposure", body: "Review the linked Bitget Reality instrument, public market mark, freshness, and upside, downside, and invalidation scenarios. Choose whether to replay or monitor it.", href: "/markets", action: "Explore Market Map" },
  { number: "03", track: "ALPHA FACTORY", title: "Challenge the rule", body: "Run deterministic SMA research on completed public candles. Inspect the fixed holdout, rolling windows, cost stress, trades, and exact input fingerprint. Negative results stay visible.", href: "/strategies", action: "Open Strategy Lab" },
  { number: "04", track: "AGENTIC TRADING", title: "Observe in a paper ledger", body: "Nightwatch supports manual checks and opt-in scheduler-driven checks on one Reality market. It records the decision and market snapshot, applies database-enforced limits before simulated fills, and remains pauseable by the account owner.", href: "/nightwatch", action: "Open Nightwatch" },
];

const rehearsalStages = [
  { label: "EVENT", title: "Identify the reporting period", body: "Start with the issuer’s release. Check the quarter and publication date before comparing it with an earlier report." },
  { label: "EVIDENCE", title: "Trace the claim to a passage", body: "Open the original filing. Read the lines around the quote and look for a qualification or a conflicting figure." },
  { label: "EXPOSURE", title: "Check the instrument", body: "Match the issuer to the specific Reality instrument. Check the quote timestamp before drawing a market conclusion." },
  { label: "SCENARIO", title: "Test a competing explanation", body: "Could a one-time item explain the change? Identify what would disprove your interpretation." },
  { label: "DECISION", title: "Decide what remains open", body: "Separate reported facts from assumptions. If the sources disagree, keep the question open and name the evidence you still need." },
];

function EvidenceFold() {
  return <svg className="demo-fold" viewBox="0 0 400 224" fill="none" aria-hidden="true">
    <g stroke="#89cdbc" opacity=".4" strokeDasharray="2 6">
      <path d="M12 56H388M12 112H388M12 168H388M100 12V212M200 12V212M300 12V212"/>
    </g>
    <g stroke="#092e32" strokeLinejoin="round">
      <path d="M48 72 154 36V172L48 208Z" fill="#f4f2db"/>
      <path d="M154 36 252 68V204L154 172Z" fill="#94cbbb"/>
      <path d="M252 68 352 32V168L252 204Z" fill="#deeee0"/>
    </g>
    <g stroke="#315c59" strokeWidth="4">
      <path d="M67 93l66-22M67 105l43-14M67 157l66-22M67 169l35-12"/>
      <path d="M173 78l60 20M173 90l39 13M173 137l60 20M173 149l29 10" opacity=".7"/>
      <path d="M270 103l60-22M270 115l35-13M270 159l61-22"/>
    </g>
    <path d="M63 131l75-25M267 139l69-25" stroke="#ffbf62" strokeWidth="16"/>
    <path d="M68 129l65-22M272 137l59-21" stroke="#634319" strokeWidth="3"/>
    <path d="M136 106C191 87 208 160 268 139" stroke="#123f40" strokeWidth="2" strokeDasharray="5 4"/>
    {[ [136,106], [268,139] ].map(([x,y]) => <circle key={x} cx={x} cy={y} r="6" fill="#ffbf62" stroke="#123f40" strokeWidth="3"/>)}
  </svg>;
}

export default function DemoPage() {
  return <div className="content-wrap inner-page demo-page">
    <header className="demo-opening">
      <div>
        <span>SIMULATED JUDGE REHEARSAL</span>
        <h1 id="judge-rehearsal-title">Follow a claim back to its source.</h1>
        <p>Sample question</p>
        <blockquote>What changed in the latest earnings report, and what remains uncertain?</blockquote>
      </div>
      <EvidenceFold />
    </header>
    <section className="demo-trace" aria-labelledby="judge-rehearsal-title">
      <p>This walkthrough uses no live market data, no live order, no fabricated performance result and no invented paper fill.</p>
      <ol>{rehearsalStages.map((stage, index) => <li key={stage.label}>
        <details open={index === 0}>
          <summary>
            <span aria-hidden="true">0{index + 1}</span>
            <strong>{stage.title}</strong>
          </summary>
          <p>{stage.body}</p>
        </details>
      </li>)}</ol>
    </section>
    <div className="demo-judge-banner"><span><b>PUBLIC JUDGE MODE</b><small>Five-minute, no-login product evaluation</small></span><Link className="primary-link" href="/judge">Open Judge Mode <span>↗</span></Link></div><section className="demo-flow" aria-label="Tidelight guided walkthrough">{steps.map((step) => <article key={step.number}><div className="demo-step-index">{step.number}<span/></div><div className="demo-step-copy"><span className="eyebrow small-eyebrow">{step.track}</span><h2>{step.title}</h2><p>{step.body}</p><Link href={step.href}>{step.action} <span>↗</span></Link></div></article>)}</section>
    <section className="demo-architecture"><div><span className="eyebrow small-eyebrow">WHAT RUNS WHERE</span><h2>Small, explicit trust boundaries.</h2><p>Public Bitget endpoints provide market data. Server-side Qwen synthesis receives bounded source text. Supabase stores signed-in user records under row-level policies. The browser never receives provider secrets. Nightwatch is paper-only; The scheduler evaluates due paper checks on its configured cadence and records each result.</p></div><div className="architecture-layers"><div><b>Researcher</b><small>Question · selected sources · explicit handoffs</small></div><i>↓</i><div><b>Tidelight application</b><small>Quote checks · deterministic backtests · paper guardrails</small></div><i>↓</i><div><b>Providers & private ledger</b><small>Bitget public feed · Qwen server key · Supabase owner-scoped data</small></div></div></section>
    <section className="demo-proof-grid"><article><span>01 / RESEARCH</span><b>What can be checked now</b><p>Captured excerpts, quote-matched claims, source URLs, retrieval timestamps, and counter-evidence found in submitted passages.</p></article><article><span>02 / VALIDATION</span><b>What can be reproduced</b><p>Completed candle arrays, deterministic SMA 20/50 logic, explicit fee and slippage assumptions, windows, and hashes.</p></article><article><span>03 / PAPER AGENT</span><b>What remains deliberately bounded</b><p>Manual or opt-in scheduled checks, private audit records, stale-feed rejection, position and daily limits, and no live exchange execution.</p></article></section>
    <div className="demo-caveat"><span>i</span><p>Research quality, provider availability, and simulated strategy outcomes depend on the captured inputs. This walkthrough does not claim audited alpha, a provider SLA, institutional certification, or investment advice.</p></div>
    <div className="demo-final-cta"><div><span className="eyebrow small-eyebrow">START THE JOURNEY</span><h2>Bring a question. Keep the evidence.</h2></div><div className="demo-final-actions"><Link className="primary-link" href="/flow?demo=1&amp;question=Compare%20NVDA%20and%20TSLA%20using%20recent%20evidence%20and%20show%20the%20risks">Run the real evaluator path <span>↗</span></Link><Link href="/research">Open Research Desk <span>→</span></Link><Link href="/guide">Read the usage guide <span>→</span></Link></div></div>
  </div>;
}
