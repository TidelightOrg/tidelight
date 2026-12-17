import { DeveloperExamplePage, InstrumentExerciseLink } from "./packages/instrument-exercise-link";
import Link from "next/link";
import { CopyCodeButton } from "./packages/copyable-code";
import { IntegrationStudio } from "./integration-studio";
import type { Metadata } from "next";
import { TidelightSignatureFooter } from "@/app/ui/tidelight-signature-footer";
import { PlatformNav } from "./platform-nav";
import { IntelligenceUiPreview } from "./intelligence-ui-preview";
import "./tidelight-developers.css";
import "./platform-polish.css";
import "./cloud-landing.css";
import "./intelligence-ui-preview.css";

export const metadata: Metadata = {
  title: { absolute: "Tidelight Intelligence Cloud — Market intelligence infrastructure" },
  description: "Build with Tidelight's source-aware market and research services through a scoped API, remote MCP, and developer console.",
  alternates: { canonical: "https://tidelight.app/developers" },
};

const routeCards = [
  { number: "01", label: "REST API", host: "api.tidelight.app", path: "/v1", note: "Versioned, scoped requests", href: "https://api.tidelight.app/v1" },
  { number: "02", label: "REMOTE MCP", host: "mcp.tidelight.app", path: "/mcp", note: "Streamable HTTP · OAuth", href: "https://mcp.tidelight.app/mcp" },
  { number: "03", label: "DOCUMENTATION", host: "dev.tidelight.app", path: "/", note: "Guides and API reference", href: "https://dev.tidelight.app" },
  { number: "04", label: "INTEGRATION GUIDES", host: "tidelight.app", path: "/developers/integrations", note: "Choose between API, MCP, and packages", href: "https://tidelight.app/developers/integrations" },
];

const researchQuestion = { ticker: "NVDA", question: "What changed after earnings?" };
const researchRequest = String.raw`curl -X POST 'https://api.tidelight.app/v1/research/answers' \
  -H "Authorization: Bearer $TIDELIGHT_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: nvda-earnings-example-001' \
  -d '${JSON.stringify(researchQuestion)}'`;

function ResearchAnswerExample() {
  return <>
    <h3>Ask about one company</h3>
    <p>Use a project key with <code>research:run</code> access. A new request returns <code>202</code> and a <code>job_id</code>.</p>
    <div className="tic-capability-code-label"><code>POST /v1/research/answers</code></div>
    <pre><code>{JSON.stringify(researchQuestion, null, 2)}</code></pre>
    <details className="tic-research-request">
      <summary>View cURL request</summary>
      <p>Give each new question a new <code>Idempotency-Key</code> header. Reuse the same key only to retry the identical request.</p>
      <pre><code>{researchRequest}</code></pre>
      <CopyCodeButton code={researchRequest} />
    </details>
    <div className="tic-capability-code-label">CHECK THE JOB</div>
    <pre><code>{"GET /v1/research/jobs/{job_id}\n\nresult.answer.sections[]\n  text\n  sourceUrls"}</code></pre>
    <p className="tic-capability-example-limit">Poll until the job finishes. When available, <code>result.answer</code> pairs each section’s text with its sources. <span>An answer may be incomplete or unavailable.</span></p>
    <div className="tic-capability-example-actions">
      <Link href="https://dev.tidelight.app/#research-answers">Research answers API ↗</Link>
      <Link href="https://dev.tidelight.app/#research">Research job guide ↗</Link>
    </div>
  </>;
}

export default function DevelopersPage() {
  return <DeveloperExamplePage className="tic tic-landing tic-premium-landing">
    <PlatformNav active="platform" />

    <section className="tic-premium-hero">
      <div className="tic-hero-copy">
        <p className="tic-eyebrow"><span className="tic-status-dot"/> TIDELIGHT DEVELOPER PLATFORM</p>
        <h1>Build with Tidelight data</h1>
        <p className="tic-hero-description">Choose your integration, install the package and follow its quickstart. Keep API keys in trusted server code.</p>
        <div className="tic-actions"><Link className="tic-button tic-primary" href="https://tidelight.app/developers/console">Start building <span aria-hidden="true">→</span></Link><Link className="tic-button tic-secondary" href="https://dev.tidelight.app">Explore the docs <span aria-hidden="true">↗</span></Link></div>
        <div className="tic-hero-assurances"><span><i>01</i> Evidence stays attached</span><span><i>02</i> Access stays scoped</span><span><i>03</i> Your account stays in control</span></div>
      </div>
      <IntegrationStudio />
    </section>

    <section className="tic-platform-strip" aria-label="Platform services">
      <p>Service directory</p>
      <div>{routeCards.map(card => <Link href={card.href} key={card.number} className="tic-route-card"><div><strong>{card.label}</strong><small>{card.note}</small></div><code>{card.host}{card.path}</code><span className="tic-route-arrow" aria-hidden="true">↗</span></Link>)}</div>
    </section>

    <section className="tic-capability-examples" aria-labelledby="tic-capability-examples-title">
      <header className="tic-capability-examples-heading">
        <h2 id="tic-capability-examples-title">API and MCP examples</h2>
        <p>These examples don’t send requests. Keep your API key on the server.<br /><InstrumentExerciseLink portal /></p>
      </header>
      <div className="tic-capability-examples-grid">
        <article className="tic-capability-example">
          <div className="tic-capability-example-top"><span>01 / MARKET DATA</span><span className="tic-capability-example-method">REST · GET</span></div>
          <h3>Look up a tokenized equity.</h3>
          <p>List supported Reality tokenized-equity spot instruments, optionally filtered by the underlying US stock ticker.</p>
          <div className="tic-capability-code-label">REQUEST SHAPE</div>
          <pre><code>{"GET https://api.tidelight.app/v1/market/instruments?kind=rtoken&limit=20&underlying_ticker=NVDA\nAuthorization: Bearer $TIDELIGHT_API_KEY"}</code></pre>
          <div className="tic-capability-code-label">200 RESPONSE ENVELOPE</div>
          <pre><code>{"data: Instrument[]\nnext_cursor: string | null\ngenerated_at: Unix milliseconds\nrequest_id: UUID"}</code></pre>
          <p className="tic-capability-example-limit">These are tokenized spot products, not direct stock shares or stock perpetuals. Market data may return 503 when the provider is unavailable or redistribution terms are unconfirmed.</p>
          <div className="tic-capability-example-actions">
            <Link href="https://tidelight.app/developers/console">Open console → API explorer</Link>
            <Link href="https://dev.tidelight.app/#reference">API reference ↗</Link>
          </div>
        </article>

        <article className="tic-capability-example">
          <div className="tic-capability-example-top"><span>02 / COMPANY RESEARCH</span><span className="tic-capability-example-method">REST · POST</span></div>
          {process.env.TIC_RESEARCH_ANSWERS_ENABLED === "1" ? <ResearchAnswerExample /> : <>
            <h3>Queue an async research snapshot.</h3>
            <p>Start a durable job for a supported US stock, then read its status and completed, source-linked evidence snapshot.</p>
            <div className="tic-capability-code-label">REQUEST SHAPE</div>
            <pre><code>{"POST https://api.tidelight.app/v1/research/jobs\nAuthorization: Bearer $TIDELIGHT_API_KEY\nIdempotency-Key: research-example-001\n\n{\"ticker\":\"NVDA\"}\n\nGET /v1/research/jobs/{job_id}"}</code></pre>
            <div className="tic-capability-code-label">202 ACCEPTED RESPONSE</div>
            <pre><code>{"job_id: UUID\nstatus: queued | running | retry_wait | complete | failed | cancelled\nduplicate: boolean\nrequest_id: UUID"}</code></pre>
            <p className="tic-capability-example-limit">Requires the <code>research:run</code> scope and an 8–128 character idempotency key. Each project can start up to 10 jobs per rolling hour. The result can be null until completion; research is not a recommendation or valuation.</p>
            <div className="tic-capability-example-actions">
              <Link href="https://tidelight.app/developers/console">Open console → API explorer</Link>
              <Link href="https://dev.tidelight.app/#research">Research job guide ↗</Link>
            </div>
          </>}
        </article>

        <article className="tic-capability-example">
          <div className="tic-capability-example-top"><span>03 / AGENT INTEGRATION</span><span className="tic-capability-example-method">REMOTE MCP</span></div>
          <h3>Connect a client over Streamable HTTP.</h3>
          <p>Use the hosted MCP endpoint to discover and call supported market and research tools from a compatible client.</p>
          <div className="tic-capability-code-label">SERVER ENDPOINT</div>
          <pre><code>{"https://mcp.tidelight.app/mcp"}</code></pre>
          <div className="tic-capability-code-label">EXAMPLE TOOL INPUT</div>
          <pre><code>{"tidelight_search_tokenized_equities({\n  underlying_ticker: \"NVDA\",\n  limit: 5\n})"}</code></pre>
          <div className="tic-capability-code-label">TOOL RESULT SHAPE</div>
          <pre><code>{"structuredContent: { data: Instrument[], next_cursor: string | null, generated_at: number, request_id: string }\ncontent: [{ type: \"text\", text: JSON.stringify(structuredContent) }]"}</code></pre>
          <p className="tic-capability-example-limit">The server exposes tools allowed by the credential’s existing scopes: market lookup uses <code>market:read</code>; company research uses <code>research:run</code>. Client authorization and project limits still apply.</p>
          <div className="tic-capability-example-actions">
            <Link href="https://tidelight.app/developers/console">Open console → API explorer</Link>
            <Link href="https://dev.tidelight.app/#mcp">MCP connection guide ↗</Link>
          </div>
        </article>
      </div>
    </section>

    <section className="tic-cloud-workspace" aria-labelledby="tic-cloud-workspace-title">
      <div className="tic-cloud-workspace-copy">
        <p className="tic-eyebrow">THE DEVELOPER WORKSPACE</p>
        <h2 id="tic-cloud-workspace-title">From first key to every request, in view.</h2>
        <p>Projects, scoped credentials, research jobs, MCP access, and webhook delivery live in one considered workspace. Each area keeps its controls close to the evidence you need to review.</p>
        <Link href="https://tidelight.app/developers/console">Explore the Intelligence Cloud console <span aria-hidden="true">→</span></Link>
      </div>
      <figure className="tic-workspace-preview" aria-label="Illustrative preview of the Tidelight Intelligence Cloud developer console; no account data is shown">
        <figcaption><span>INTELLIGENCE CLOUD</span><span className="tic-workspace-demo">ILLUSTRATIVE PREVIEW</span></figcaption>
        <div className="tic-workspace-frame">
          <aside aria-hidden="true"><span className="tic-workspace-mark">t.</span><span className="is-current">Overview</span><span>Projects</span><span>Credentials</span><span>Research jobs</span><span>Request usage</span><span>Security</span></aside>
          <div className="tic-workspace-content">
            <div className="tic-workspace-heading"><div><small>WORKSPACE / OVERVIEW</small><strong>Your developer workspace</strong></div><span>PRIVATE</span></div>
            <div className="tic-workspace-summary"><div><small>PROJECTS</small><b>Organize integrations</b><i>Separate access by application</i></div><div><small>ACCESS</small><b>Scoped by project</b><i>Rotate or revoke credentials</i></div><div><small>OBSERVABILITY</small><b>Review actual activity</b><i>Requests, jobs, and delivery</i></div></div>
            <div className="tic-workspace-lower"><div><small>BUILD FLOW</small><b><span>01</span> Create a project</b><b><span>02</span> Select access scopes</b><b><span>03</span> Make an authorized request</b></div><div className="tic-workspace-orbit"><i/><i/><i/><span>ONE<br/>SHARED<br/>CORE</span></div></div>
          </div>
        </div>
      </figure>
    </section>

    <section className="tic-intelligence-showcase" aria-labelledby="tic-intelligence-showcase-title">
      <div className="tic-intelligence-showcase-copy"><p className="tic-eyebrow">INTELLIGENCE, MADE INTERACTIVE</p><h2 id="tic-intelligence-showcase-title">Make the evidence part of the interface.</h2><p>Give people a clear path from a question to its sources and structured response. The same scoped Tidelight services can power a calm, source-aware experience inside your own product.</p><Link href="https://package.tidelight.app/react">Explore the React package <span aria-hidden="true">→</span></Link></div>
      <IntelligenceUiPreview />
    </section>

    <section className="tic-cta-band"><div><p className="tic-eyebrow">BUILD WITH TIDELIGHT</p><h2>Start with the service that fits your workflow.</h2><p>Set up a project, grant only what you need, then explore the live API or connect an MCP client.</p></div><div><Link href="https://tidelight.app/developers/console" className="tic-button tic-primary">Open developer console <span aria-hidden="true">→</span></Link><Link href="https://dev.tidelight.app#quickstart" className="tic-cta-text">Read the quickstart ↗</Link></div></section>
    <TidelightSignatureFooter surface="intelligence" />
  </DeveloperExamplePage>;
}
