import Link from "next/link";
import type { Metadata } from "next";
import styles from "./report.module.css";

const title = "NVIDIA Q3 FY2027: what could change the outlook?";
const filing = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm";
const release = "https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027/";
const description = "What drove NVIDIA’s quarter and what to check next, based on its SEC filing and earnings release.";

export const metadata: Metadata = {
  title: `${title} · Tidelight`,
  description,
  alternates: { canonical: "/replay/nvidia-fy27-q3" },
  openGraph: { title, description, url: "/replay/nvidia-fy27-q3", type: "article", siteName: "Tidelight" },
};

function Source({ href, children }: { href: string; children: string }) {
  return <a href={href}>{children}</a>;
}

export default function NvidiaQuarterlyReport() {
  return (
    <main className={styles.report} lang="en">
      <article className={styles.measure}>
        <nav aria-label="Report navigation"><Link href="/">← Tidelight</Link></nav>
        <header className={styles.head}>
          <time dateTime="2026-12-15">December 15, 2026</time>
          <h1>{title}</h1>
          <p>NVIDIA more than doubled revenue year over year. The next test is whether the Rubin ramp can sustain that growth without more pressure on margins, while export exposure and financial-reporting controls remain unresolved.</p>
        </header>
        <dl className={styles.numbers} aria-label="Quarter ended October 25, 2026">
          <div><dt>Revenue</dt><dd>$115.8B</dd><dd>+103% year over year</dd></div>
          <div><dt>Data Center revenue</dt><dd>$107.6B</dd><dd>+110% year over year</dd></div>
          <div><dt>GAAP gross margin</dt><dd>74.8%</dd><dd>75.0% prior quarter</dd></div>
        </dl>
        <section className={styles.section} aria-labelledby="growth">
          <h2 id="growth">Where the growth came from</h2>
          <p>Data Center made up about 93% of quarterly revenue and about 95% of the increase from the prior quarter. Its hyperscale category brought in $60.1B, up 71% year over year. AI Clouds, Industrial &amp; Enterprise brought in $47.5B, up 195%. The growth was broad within Data Center, but not evenly spread across the business. <Source href={filing}>SEC filing: quarterly summary</Source></p>
          <p>NVIDIA attributed the quarter’s Data Center gains to Rubin, standalone Vera CPUs and continued Blackwell Ultra growth. It attributed the 0.2-point sequential dip in GAAP gross margin to the initial Rubin ramp. That is management’s explanation, not proof that the margin impact will reverse. <Source href={filing}>SEC filing: management discussion</Source></p>
        </section>
        <section className={styles.section} aria-labelledby="risks">
          <h2 id="risks">What could change the outlook</h2>
          <ul>
            <li><strong>Execution and demand.</strong> NVIDIA disclosed $390B of supply and capacity commitments as of October 25. Three direct customers accounted for roughly 36% of quarterly revenue in total. Those commitments support expansion, but customer delays or a slower buildout could make the committed capacity harder to absorb. Direct customers are not necessarily the ultimate users. <Source href={filing}>SEC filing: commitments and customer concentration</Source></li>
            <li><strong>Export restrictions.</strong> The quarter included $2.4B in China Data Center Hopper revenue. NVIDIA says it stopped H200 shipments to China in November. Its November outlook assumes no China Data Center compute revenue. The change matters, but the latest guidance already excludes that market for Data Center compute. <Source href={filing}>SEC filing: export controls</Source> · <Source href={release}>NVIDIA’s outlook</Source></li>
            <li><strong>Reporting controls.</strong> NVIDIA disclosed material weaknesses in internal control over financial reporting. The company said they did not cause a misstatement in the specified financial statements. It described remediation and an ongoing investigation; the timing and conclusions were not established in the filing. <Source href={filing}>SEC filing: Item 4, Controls and Procedures</Source></li>
          </ul>
        </section>
        <section className={styles.section} aria-labelledby="next-report">
          <h2 id="next-report">What to check in the next report</h2>
          <p>NVIDIA’s November 17 outlook put Q4 revenue at $130B ±3% ($126.1B–$133.9B), with GAAP gross margin of 71%–72%. Those are company forecasts, not reported results. Q4 includes an extra week, so the revenue totals are not a like-for-like comparison with Q3. Compare the actual results with both ranges, then look for changes in customer concentration, use of committed capacity and reporting-control remediation. An in-range revenue result alone would not resolve the margin or governance questions. <Source href={release}>NVIDIA’s earnings release</Source></p>
        </section>
        <footer className={styles.footer}>
          <p>Analysis of public filings, not a live quote or a trade recommendation. Calculations use the unrounded figures in the 10-Q: $107,610M ÷ $115,844M for Data Center’s share, and $18,587M ÷ $19,623M for its share of sequential growth.</p>
          <Link href="/research?symbol=NVDA">Ask your own NVIDIA question →</Link>
        </footer>
      </article>
    </main>
  );
}
