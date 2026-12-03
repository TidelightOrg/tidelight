import Link from "next/link";
import type { ReactNode } from "react";
import { decisionRecordClaimAnchor, decisionRecordClaimSourceHref, decisionRecordPageHref, decisionRecordHref, type DecisionRecord, type DecisionRecordAnalysis, type DecisionRecordAnalysisPoint, type DecisionRecordList, type DecisionRecordSource, type DecisionRecordWindow } from "@/lib/decision-record";

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

function Entry({ href, title, meta, external = false }: { href: string | null; title: string; meta: ReactNode; external?: boolean }) {
  const body = <><span className="decision-record-title">{title}</span>{meta ? <span className="decision-record-meta">{meta}</span> : null}</>;
  if (!href) return <li><div>{body}</div></li>;
  return <li><a href={href} {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}>{body}</a></li>;
}

const analysisSection = { id: "decision-record-analysis", title: "Saved analysis" };

const recordSections = {
  strategiesBefore: { collection: "strategyBacktests", id: "decision-record-strategies", title: "Strategy backtests", label: "strategy backtests" },
  schedulesBefore: { collection: "nightwatchSchedules", id: "decision-record-schedules", title: "Nightwatch schedules", label: "Nightwatch schedules" },
  decisionsBefore: { collection: "paperDecisions", id: "decision-record-paper", title: "Paper decisions", label: "paper decisions" },
  sourcesBefore: { collection: "sources", id: "decision-record-sources", title: "Research sources", label: "sources" },
  evidenceBefore: { collection: "evidence", id: "decision-record-evidence", title: "Evidence claims", label: "claims" },
  publicReplaysBefore: { collection: "publicReplays", id: "decision-record-public-replays", title: "Public research replays", label: "public replay links" },
} as const;

function hasRecordSection(list: DecisionRecordList<unknown>, cursor: string | null | undefined) {
  return Boolean(list.items.length || cursor || list.earlier);
}

function RecordIndex({ record, cursors }: { record: DecisionRecord; cursors: DecisionRecordWindow }) {
  const sections: { id: string; title: string }[] = record.savedAnalysis ? [analysisSection] : [];
  for (const name of Object.keys(recordSections) as (keyof DecisionRecordWindow)[]) {
    const section = recordSections[name];
    if (hasRecordSection(record[section.collection], cursors[name])) sections.push(section);
  }
  if (sections.length < 2) return null;

  return <nav className="decision-record-index" aria-label="Decision record sections">
    {sections.map(({ id, title }) => <a key={id} href={`#${id}`}>{title}</a>)}
  </nav>;
}

function RecordSection({ record, cursors, name, children }: {
  record: DecisionRecord;
  cursors: DecisionRecordWindow;
  name: keyof DecisionRecordWindow;
  children: ReactNode;
}) {
  const { collection, id, title, label } = recordSections[name];
  const list = record[collection];
  const cursor = cursors[name];
  if (!hasRecordSection(list, cursor)) return null;

  return <section aria-labelledby={id}>
    <h2 id={id} tabIndex={-1}>{title}</h2>
    {list.items.length ? <ol aria-labelledby={id}>{children}</ol> : <p className="decision-record-meta">No entries on this page.</p>}
    {cursor || list.earlier ? <nav className="decision-record-pagination" aria-label={`${title} pages`}>
      {cursor ? <a href={`${decisionRecordPageHref(record.id, cursors, name, null)}#${id}`}>Latest {label}</a> : null}
      {list.earlier ? <a href={`${decisionRecordPageHref(record.id, cursors, name, list.earlier)}#${id}`} rel="next">Earlier {label} <span aria-hidden="true">→</span></a> : null}
    </nav> : null}
  </section>;
}

function SavedPoints({ title, points, nested = false }: { title: string; points: string[]; nested?: boolean }) {
  if (!points.length) return null;
  return <div className="decision-analysis-points">
    {nested ? <h4>{title}</h4> : <h3>{title}</h3>}
    <ul>{points.map((point, index) => <li key={index}>{point}</li>)}</ul>
  </div>;
}

function SavedEvidence({ title, points }: { title: string; points: DecisionRecordAnalysisPoint[] }) {
  if (!points.length) return null;
  return <div className="decision-analysis-points">
    <h4>{title}</h4>
    <ul>{points.map(({ text, sources }, index) => <li key={index}>
      <span>{text}</span>
      <ul aria-label="Source links">{sources.map(({ href, title }, sourceIndex) => <li key={`${href}-${sourceIndex}`}>
        <a className="decision-record-source-link" href={href} target="_blank" rel="noreferrer noopener">{title} <span aria-hidden="true">↗</span></a>
      </li>)}</ul>
    </li>)}</ul>
  </div>;
}

function SavedAnalysis({ analysis }: { analysis: DecisionRecordAnalysis }) {
  return <section className="decision-analysis" aria-labelledby={analysisSection.id}>
    <h2 id={analysisSection.id} tabIndex={-1}>{analysisSection.title}</h2>
    {analysis.kind === "brief" ? <div className="decision-analysis-group">
      {analysis.insufficientEvidence ? <p className="decision-record-meta">Insufficient evidence</p> : null}
      <p>{analysis.summary}</p>
      {analysis.upside || analysis.downside || analysis.catalysts.length || analysis.conditions.length ? <details>
        <summary>Scenarios and follow-up</summary>
        {analysis.upside ? <div><h3>Upside</h3><p>{analysis.upside}</p></div> : null}
        {analysis.downside ? <div><h3>Downside</h3><p>{analysis.downside}</p></div> : null}
        <SavedPoints title="Catalysts" points={analysis.catalysts} />
        <SavedPoints title="What would change this view" points={analysis.conditions} />
      </details> : null}
    </div> : <>
      {analysis.sourceOnly ? <p className="decision-record-meta">Source-only result</p> : null}
      {analysis.items.map((item, index) => <article className="decision-analysis-group" key={`${item.ticker}-${index}`}>
        <h3>{item.issuer && item.issuer !== item.ticker && item.ticker !== "MACRO" ? `${item.issuer} · ${item.ticker}` : item.issuer ?? item.ticker}</h3>
        <p>{item.summary}</p>
        {item.evidence && <details>
          <summary>Supporting and counter-evidence</summary>
          <p className="decision-record-meta">The model assigned these links. Source support is unverified.</p>
          <SavedEvidence title="Supporting evidence" points={item.evidence.supporting} />
          <SavedEvidence title="Counter-evidence" points={item.evidence.counter} />
        </details>}
        {item.risks.length || item.nextCheck ? <details>
          <summary>Risks and follow-up</summary>
          <SavedPoints title="Risks" points={item.risks} nested />
          {item.nextCheck ? <div><h4>Next check</h4><p>{item.nextCheck}</p></div> : null}
        </details> : null}
      </article>)}
    </>}
  </section>;
}

function SourceCapture({ source, showExcerpt = false }: { source: DecisionRecordSource; showExcerpt?: boolean }) {
  const discoveryLabels = {
    AgentKey: "Found via AgentKey",
    "Public feeds": "Found via public feeds",
    "Issuer primary source": "Issuer primary source",
    "Official source": "Official source",
    "Independent reporting": "Independent reporting",
  };
  return <>
    <span className="decision-record-meta">
      {source.publisher ? <span>{source.publisher}</span> : null}
      <span>{{ web: "Web source", filing: "Filing", market_data: "Market data", user_note: "User note" }[source.sourceType]}</span>
      {source.discoveredVia?.map(method => <span key={method}>{discoveryLabels[method]}</span>)}
      {source.publishedAt ? <time dateTime={source.publishedAt}>Published {when(source.publishedAt)}</time> : <span>Publication date unavailable</span>}
      <time dateTime={source.retrievedAt}>Captured {when(source.retrievedAt)}</time>
    </span>
    {source.href ? <a className="decision-record-source-link" href={source.href} target="_blank" rel="noreferrer noopener" aria-label={`Open original source: ${source.title}`}>Open original source <span aria-hidden="true">↗</span></a> : <span className="decision-record-meta">Source link unavailable</span>}
    {source.excerpt
      ? showExcerpt ? <blockquote>{source.excerpt}</blockquote> : <details><summary>Captured excerpt</summary><blockquote>{source.excerpt}</blockquote></details>
      : <span className="decision-record-meta">No excerpt saved</span>}
  </>;
}

export function DecisionRecordView({ record, cursors }: { record: DecisionRecord; cursors: DecisionRecordWindow }) {
  const runId = record.researchRun?.id ?? null;
  return <main className="decision-record">
    <header className="decision-record-header">
      <Link prefetch={false} href="/briefs"><span aria-hidden="true">←</span> Saved briefs</Link>
      <h1>{record.researchRun?.question ?? "Decision record"}</h1>
    </header>
    <RecordIndex record={record} cursors={cursors} />
    {record.savedAnalysis ? <SavedAnalysis analysis={record.savedAnalysis} /> :
      record.researchRun?.status === "complete" ? <p className="decision-record-meta">No saved analysis available.</p> : null}
    <ol aria-label="Decision record">
      {record.researchRun ? <Entry href={null} title="Research run" meta={<><code>{record.researchRun.id}</code><span>{record.researchRun.status}</span><time dateTime={record.researchRun.createdAt}>{when(record.researchRun.createdAt)}</time></>} /> : null}
      {record.evidenceGraph ? <>
        <Entry href={null} title="Evidence graph event" meta={<><code>{record.evidenceGraph.eventId}</code><time dateTime={record.evidenceGraph.asOf}>Captured {when(record.evidenceGraph.asOf)}</time></>} />
        {record.evidenceGraph.subjects.map(subject => <Entry key={subject.id} href={null} title={`${subject.name} · ${subject.ticker}`} meta={<><span>{subject.subjectType === "macro_topic" ? "Macro topic" : "Issuer"}</span><code>{subject.id}</code></>} />)}
        {record.evidenceGraph.instruments.map(instrument => <Entry key={instrument.id} href={null} title={instrument.symbol} meta={<><span>{instrument.marketType === "reality_tokenized_spot" ? "Reality tokenized spot" : "US stock perpetual"}</span><code>{instrument.id}</code></>} />)}
      </> : null}
      {record.capsule ? <Entry href={decisionRecordHref.capsule(record.capsule.id)} title="Decision Capsule" meta={<><code>{record.capsule.id}</code><time dateTime={record.capsule.createdAt}>{when(record.capsule.createdAt)}</time></>} /> : null}
      {record.nightwatchPreferences ? <Entry href={runId && record.nightwatchPreferences.symbol ? decisionRecordHref.nightwatch(runId, record.nightwatchPreferences.symbol) : null} title="Nightwatch preferences" meta={<><span>Saved trigger preference · {record.nightwatchPreferences.triggerMode === "every_check" ? "every check" : "manual"}</span><span>{record.nightwatchPreferences.symbol ?? "No monitor symbol"} · {record.nightwatchPreferences.playbookKey}</span><span>Signal alerts {record.nightwatchPreferences.alertOnSignal ? "on" : "off"} · fill alerts {record.nightwatchPreferences.alertOnFill ? "on" : "off"}</span></>} /> : null}
    </ol>
    <RecordSection record={record} cursors={cursors} name="strategiesBefore">
      {record.strategyBacktests.items.map(item => <Entry key={item.id} href={decisionRecordHref.savedStrategyRun(item.id)} title={`${item.strategyKey} · ${item.assetName ?? item.symbol} · ${item.interval}`} meta={<>
        <code>{item.id}</code><time dateTime={item.createdAt}>{when(item.createdAt)}</time>
        <span>{item.assetKind ?? item.marketCategory} · {item.candleCount ?? "—"} candles · {when(item.dataStart)} – {when(item.dataEnd)}</span>
        {item.feeBpsPerSide === null || item.slippageBpsPerSide === null ? <span>Replay costs unavailable</span> : <span>Assumed costs: {item.feeBpsPerSide} bps fee + {item.slippageBpsPerSide} bps slippage per side</span>}
        {item.initialEquity === null ? null : <span>Starting equity ${item.initialEquity.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span>}
        {item.providerTimestamp === null ? null : <time dateTime={new Date(item.providerTimestamp).toISOString()}>Provider observation {when(new Date(item.providerTimestamp).toISOString())}</time>}
        {item.candleFingerprint ? <span>Dataset SHA-256 <code>{item.candleFingerprint}</code></span> : <span>Dataset fingerprint unavailable</span>}
        {item.manifestDigest ? <span>Experiment manifest SHA-256 <code>{item.manifestDigest}</code></span> : null}
        {item.funding === "excluded" ? <span>Funding excluded</span> : item.funding === "historical_settlements_included" ? <span>{item.engineVersion === "alpha-backtest-v3" ? "Historical Bitget funding included · sampled 4-hour mark-candle close" : item.engineVersion === "alpha-backtest-v2" ? "Historical Bitget funding included · 4-hour candle-close proxy" : "Historical Bitget funding included"}</span> : null}
      </>} />)}
    </RecordSection>
    <RecordSection record={record} cursors={cursors} name="schedulesBefore">
      {record.nightwatchSchedules.items.map(item => <Entry key={item.id} href={runId ? decisionRecordHref.nightwatch(runId, item.symbol) : null} title={`${item.label} · ${item.symbol}`} meta={<><code>{item.id}</code><span>{item.playbookKey}</span>{item.enabled ? null : <span>Disabled</span>}</>} />)}
    </RecordSection>
    <RecordSection record={record} cursors={cursors} name="decisionsBefore">
      {record.paperDecisions.items.map(item => <Entry key={item.id} href={runId ? decisionRecordHref.nightwatch(runId, item.symbol) : null} title={`${item.symbol} · ${item.signal} · ${item.outcome}`} meta={<><code>{item.id}</code><time dateTime={item.createdAt}>{when(item.createdAt)}</time></>} />)}
    </RecordSection>
    <RecordSection record={record} cursors={cursors} name="sourcesBefore">
      {record.sources.items.map(item => <li className="decision-record-source" key={item.id}>
        <div>
          <h3 className="decision-record-title">{item.title}</h3>
          <SourceCapture source={item} />
        </div>
      </li>)}
    </RecordSection>
    <RecordSection record={record} cursors={cursors} name="evidenceBefore">
      {record.evidence.items.map(item => <li className="decision-record-source" key={item.id}>
        <div>
          <h3 id={decisionRecordClaimAnchor(item.id)} tabIndex={-1} className="decision-record-title">{item.claim}</h3>
          <span className="decision-record-meta">
            <span>{{ supports: "Supports", contradicts: "Contradicts", context: "Context" }[item.stance]}</span>
            {item.confidence === null ? null : <span>{Math.round(item.confidence * 100)}% confidence</span>}
            <time dateTime={item.createdAt}>{when(item.createdAt)}</time>
          </span>
          {item.capturedSource ? <div className="decision-record-claim-capture">
            <div className="decision-record-capture-heading">
              <h4 id={decisionRecordClaimAnchor(item.id, true)} tabIndex={-1} className="decision-record-title">{item.capturedSource.title}</h4>
              <a className="decision-record-source-link" href={decisionRecordClaimSourceHref(record.id, cursors, item.id, false)}>Hide captured source</a>
            </div>
            <SourceCapture source={item.capturedSource} showExcerpt />
          </div> : <>
            {item.source?.href ? <a className="decision-record-source-link" href={item.source.href} target="_blank" rel="noreferrer noopener">{item.source.title}</a> : <span className="decision-record-meta">{item.source?.title ?? "Source not retained"}</span>}
            {item.source ? <a className="decision-record-source-link" href={decisionRecordClaimSourceHref(record.id, cursors, item.id, true)}>View captured source</a> : null}
          </>}
          {item.passage ? <details>
            <summary>Reproduced passage</summary>
            <blockquote>{item.passage}</blockquote>
            <span className="decision-record-meta">Claim support has not been independently verified.</span>
          </details> : <span className="decision-record-meta">{item.quoteMatch === "not_reproduced" ? "Recorded passage could not be reproduced." : "No quote match recorded."}</span>}
        </div>
      </li>)}
    </RecordSection>
    <RecordSection record={record} cursors={cursors} name="publicReplaysBefore">
      {record.publicReplays.items.map(item => <Entry key={item.id} href={item.status === "active" ? `/replay/${encodeURIComponent(item.id)}` : null} title={`${item.status === "active" ? "Active" : item.status === "revoked" ? "Revoked" : "Expired"} public link`} meta={<><code>{item.id}</code><time dateTime={item.createdAt}>Created {when(item.createdAt)}</time><time dateTime={item.expiresAt}>Expires {when(item.expiresAt)}</time></>} />)}
    </RecordSection>
  </main>;
}
