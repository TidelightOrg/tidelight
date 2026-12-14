import { IntegrationStudio } from "../integration-studio";
import Link from "next/link";
import type { Metadata } from "next";
import { PlatformNav } from "../platform-nav";
import { packageCatalog } from "./catalog.generated";
import { TidelightSignatureFooter } from "@/app/ui/tidelight-signature-footer";
import { PackageRegistryCard } from "./registry-facts";
import { PackageLanguageMark } from "./package-language-mark";
import styles from "./package-directory.module.css";
import "../tidelight-developers.css";
import "../platform-polish.css";
import "./packages.css";
import "./registry-live.css";
import "./dashboard/dashboard.css";
import "./package-clarity.css";

export const metadata: Metadata = {
  title: { absolute: "Tidelight Packages — Official integrations" },
  description: "Explore Tidelight's official developer packages, their current release status, and source-backed installation guidance.",
  alternates: { canonical: "https://package.tidelight.app" },
};

const quickstarts = {
  sdk: "Build a TypeScript service",
  mcp: "Connect an MCP client",
  python: "Research with Python",
  react: "Build a React interface",
  cli: "Run commands in a terminal",
} as const;

const workflows = {
  sdk: "M3 12h8m2-4-4 4 4 4m6-10h8v12h-8zm8 6h10m0-6v12m0-12h10m-10 12h10m-10-6h10",
  mcp: "M2 5h9v6h5m-14 8h9v-6h5m3-6h10v10H19zM29 12h6m0-7v14m0-14h11m-11 14h11",
  python: "M3 3h11v6H3zm5 6v5h9m0-3h12v6H17zm12 3h6v4m0-3h10v6H35z",
  react: "M3 4h15v16H3zm0 5h15m-9 0v11m9-8h9m0-7v14m0-14h8m0-3h10v6H35zm-8 11h8m0-3h10v6H35z",
  cli: "M4 4h40v16H4zm4 5 4 3-4 3m7 0h7m5-6h13m-13 5h9",
} satisfies Record<keyof typeof quickstarts, string>;

export default function DeveloperPackagesPage() {
  return <main className="tic tic-landing tic-packages-page">
    <PlatformNav active="packages" packageHome />
    <header className={`tic-packages-hero ${styles.hero}`}>
      <div><p className="tic-eyebrow"><span className="tic-status-dot"/> OFFICIAL DEVELOPER PACKAGES</p><h1>Tidelight packages</h1><p>TypeScript, React, Python, MCP, and CLI packages. Versions are refreshed from npm and PyPI.</p>
        <div className="tic-package-hero-actions"><Link className="tic-button tic-primary" href="#package-directory-title">Browse packages <span aria-hidden="true">↓</span></Link><Link className="tic-button" href="https://package.tidelight.app/dashboard">Open package dashboard <span aria-hidden="true">→</span></Link></div>
        <IntegrationStudio />
      </div>
      <nav className={styles.quickstarts} aria-labelledby="package-quickstarts-title">
        <h2 id="package-quickstarts-title">Package quickstarts</h2>
        <ul>
          {packageCatalog.map(({ id, display }) => (
            <li key={id}>
              <a href={`https://package.tidelight.app${display.href}#quickstart`}>
                <span aria-hidden="true"><PackageLanguageMark packageId={id} /></span>
                <span><strong>{quickstarts[id]}</strong><code>{display.name}</code></span>
                <svg className={styles.workflow} viewBox="0 0 48 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  <path d={workflows[id]} />
                </svg>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
    <section className="tic-package-directory" aria-labelledby="package-directory-title">
      <div className="tic-package-section-head"><div><h2 className={styles.anchor} id="package-directory-title">Available packages</h2><p>Install commands, release history, and canonical source for each package.</p></div></div>
      <div className={styles.directory}>{packageCatalog.map((item, index) => <PackageRegistryCard key={item.id} packageId={item.id} name={item.display.name} summary={item.display.summary} href={item.display.href} ecosystem={item.display.ecosystem} index={index} />)}</div>
    </section>
    <section className="tic-package-proof" aria-labelledby="package-proof-title">
      <div className="tic-package-proof-copy">
        <p className="tic-eyebrow">A RESPONSE YOU CAN INSPECT</p>
        <h2 id="package-proof-title">Useful output, with its trail attached.</h2>
        <p>Every integration follows the same request contract: scoped access, a durable job, and a result that keeps evidence and limitations in view.</p>
        <Link href="https://dev.tidelight.app#research">Review the API contract <span aria-hidden="true">→</span></Link>
      </div>
      <article className="tic-package-receipt" aria-label="Illustrative Tidelight research response">
        <header><span className="tic-package-receipt-mark" aria-hidden="true">✓</span><div><small>RESEARCH RESPONSE</small><strong>Issuer snapshot</strong></div><span className="tic-package-receipt-status">COMPLETE</span></header>
        <div className="tic-package-receipt-meta"><span>POST <b>/v1/research/jobs</b></span><span>JOB <b>job_example_…</b></span></div>
        <div className="tic-package-receipt-rule" aria-hidden="true"><i/></div>
        <dl>
          <div><dt>Instrument</dt><dd>AAPL · common stock</dd></div>
          <div><dt>Evidence</dt><dd>Source links attached</dd></div>
          <div><dt>Market data</dt><dd>Provider timestamped</dd></div>
          <div><dt>Access</dt><dd>Project scoped</dd></div>
        </dl>
        <footer><span>ILLUSTRATIVE RESPONSE · NOT LIVE DATA</span><code>request_id&nbsp; req_example_…</code></footer>
      </article>
    </section>
    <TidelightSignatureFooter surface="packages" />
  </main>;
}
