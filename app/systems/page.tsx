import Link from "next/link";
import SystemHealth from "@/app/ui/system-health";
import "./systems.css";

const stages = [
  {
    name: "Observation time",
    detail: "Check when the provider observed the quote.",
    drawing: <><circle cx="38" cy="32" r="24"/><path d="M38 12v4m0 32v4M18 32h4m32 0h4M38 20v12l12 7"/><circle cx="38" cy="32" r="3" fill="currentColor"/></>,
  },
  {
    name: "Evidence",
    detail: "Compare a claim with the source and its quoted passage.",
    drawing: <><path d="M20 6h29l10 10v41H20zM49 6v11h10M28 24h22M28 43h14"/><path d="M27 33h25" strokeWidth="6" stroke="#ffd18b"/></>,
  },
  {
    name: "Replay snapshot",
    detail: "Check completed candles, assumptions and the SHA-256 fingerprint.",
    drawing: <><path d="m10 21 28-14 28 14-28 14zM10 32l28 14 28-14M10 43l28 14 28-14"/><path d="m26 21 12-6 12 6-12 6z" fill="#ffd18b" stroke="none"/></>,
  },
  {
    name: "Limits",
    detail: "Separate a reproducible backtest from a forecast.",
    drawing: <><path d="M19 9h-7v46h7M57 9h7v46h-7M23 32h30" strokeDasharray="4 4"/><path d="M38 12v40" stroke="#ffd18b" strokeWidth="4"/></>,
  },
];

export default function SystemsPage() {
  return <div className="content-wrap inner-page systems-page">
    <header className="ops-heading">
      <div>
        <h1>Research systems</h1>
        <p>Paper research only. No exchange orders are sent by Tidelight.</p>
      </div>
      <nav aria-label="Research tools">
        <Link href="/research">Research Desk</Link>
        <Link href="/strategies">Strategy Lab</Link>
      </nav>
    </header>

    <ol className="ops-trace" aria-label="Research checks">
      {stages.map(stage => <li key={stage.name}>
        <svg viewBox="0 0 76 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">{stage.drawing}</svg>
        <div><h2>{stage.name}</h2><p>{stage.detail}</p></div>
      </li>)}
    </ol>

    <section className="ops-timing" aria-labelledby="timing-title">
      <h2 id="timing-title">Reading the timestamps</h2>
      <dl>
        <div><dt>Quote freshness</dt><dd>A quote is stale once its age exceeds the freshness window. A missing or invalid timestamp leaves the quote unverified.</dd></div>
        <div><dt>Retrieval time</dt><dd>Snapshot age measures time since collection. A new snapshot can contain old quotes. “Checked” marks the service check.</dd></div>
        <div><dt>Unavailable</dt><dd>There is no usable reading for that check. Missing prices are never replaced with sample prices.</dd></div>
      </dl>
      <Link href="/markets">Open Market Map</Link>
    </section>

    <SystemHealth />

    <section className="ops-records">
      <div><h2>Research records</h2><p>Saved research notes retain evidence and quotes. Nightwatch records decisions in the signed-in account’s private paper ledger.</p><Link href="/briefs">Review saved research</Link></div>
      <div><h2>What status cannot verify</h2><p>Database recovery, provider SLAs, independent security audits, and issuer-session alignment require separate verification before they can be reported as assured.</p><Link href="/demo">See the product evidence map</Link></div>
    </section>
  </div>;
}
