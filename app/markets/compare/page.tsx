import type { Metadata } from "next";
import ComparisonArticle from "./comparison-article";
import Link from "next/link";
import TokenPremium from "./token-premium";
import {
  DIA_COMPARISON_EVIDENCE,
  DIA_COMPARISON_VERIFICATION_DATE,
} from "@/lib/dia-cross-venue-evidence";
import styles from "./market-comparison.module.css";

export const metadata: Metadata = {
  title: "Market comparisons · Tidelight",
  description: "Compare token and share prices, funding and market depth. Explore daily ETF resets, options, portfolio concentration and DIA quote availability.",
};

export default function MarketComparisonPage() {
  return <ComparisonArticle headingId="comparison-title" className={`content-wrap inner-page ${styles.page}`}>
    <header className={styles.intro}>
      <Link className={styles.back} href="/markets"><span aria-hidden="true">←</span> Market map</Link>
      <h1 id="comparison-title">Market comparisons</h1>
    </header>
    <nav className={styles.tools} aria-label="Comparison tools">
      <Link href="/markets/compare/workbench" prefetch={false}>
        <svg aria-hidden="true" viewBox="0 0 40 40">
          <path d="M19 6v28M5 11h9M5 18h9M9 25h5M24 15h6M24 22h11M24 29h8" />
          <path fill="currentColor" opacity=".24" stroke="none" d="M5 11h9v6H5zm4 14h5v6H9zm15-3h11v6H24z" />
        </svg>
        <span>Prices, funding &amp; depth</span><span aria-hidden="true">→</span>
      </Link>
      <Link href="/markets/compare/daily-reset" prefetch={false}>
        <svg aria-hidden="true" viewBox="0 0 40 40">
          <path d="M6 20a14 14 0 0 1 24-10l3 3m0-7v7h-7M34 20A14 14 0 0 1 10 30l-3-3m0 7v-7h7" />
          <path d="M20 12v8l6 3" /><circle cx="20" cy="20" r="2" fill="currentColor" />
        </svg>
        <span>Daily ETF resets</span><span aria-hidden="true">→</span>
      </Link>
      <Link href="/markets/compare/options-at-expiry" prefetch={false}>
        <svg aria-hidden="true" viewBox="0 0 40 40">
          <path d="M4 27h14L35 10M5 10l13 13h17" />
          <path d="M18 5v30" strokeDasharray="2 4" opacity=".6" />
          <circle cx="18" cy="27" r="2" fill="currentColor" />
        </svg>
        <span>Options at expiry</span><span aria-hidden="true">→</span>
      </Link>
      <Link href="/markets/compare/concentration" prefetch={false}>
        <svg aria-hidden="true" viewBox="0 0 40 40">
          <path d="M17 5a15 15 0 1 0 18 18H17z" />
          <path d="M22 4v14h14A15 15 0 0 0 22 4z" fill="currentColor" fillOpacity=".24" />
          <path d="M17 23 8 31" />
        </svg>
        <span>Portfolio concentration</span><span aria-hidden="true">→</span>
      </Link>
    </nav>
    <TokenPremium />
    <details className={styles.dia}>
      <summary>DIA ETF quote comparison <span className={styles.status}><i aria-hidden="true" /> Unavailable</span></summary>
      <header className={styles.heading}>
        <div>
          <p>DIA is a Dow Jones Industrial Average ETF. A comparison needs a timestamped DIA ETF quote and an exact matching instrument from another venue.</p>
        </div>
      </header>

      <section className={styles.result} aria-labelledby="result-title">
        <span className={styles.resultMark} aria-hidden="true">—</span>
        <div>
          <h2 id="result-title">No comparable quote pair</h2>
          <p>No DIA prices are shown because a timestamped reference feed, exact product mapping, and permission to redistribute the quotes have not all been verified. A recent retrieval does not establish quote freshness; a provider timestamp is required.</p>
          <div className={styles.quality} aria-label="Current quote status">
            <span><b>Quote freshness</b>Unverified</span>
            <span><b>Market session</b>Unknown</span>
          </div>
        </div>
      </section>

      <section className={styles.sources} aria-labelledby="sources-title">
        <div className={styles.sectionHeading}>
          <div><span className="eyebrow">SOURCE CHECK</span><h2 id="sources-title">Why the comparison is unavailable</h2></div>
          <time dateTime={DIA_COMPARISON_VERIFICATION_DATE}>Verified {DIA_COMPARISON_VERIFICATION_DATE}</time>
        </div>

        <article className={styles.sourceCard}>
          <div className={styles.sourceTop}><h3>{DIA_COMPARISON_EVIDENCE.reference.label}</h3><span>Reference only</span></div>
          <p>{DIA_COMPARISON_EVIDENCE.reference.detail}</p>
          <a href={DIA_COMPARISON_EVIDENCE.reference.url} target="_blank" rel="noreferrer">Open official fund page <span aria-hidden="true">↗</span></a>
        </article>

        <article className={styles.sourceCard}>
          <div className={styles.sourceTop}><h3>{DIA_COMPARISON_EVIDENCE.quoteFeed.label}</h3><span>Permission pending</span></div>
          <p>{DIA_COMPARISON_EVIDENCE.quoteFeed.detail}</p>
        </article>
      </section>

      <section className={styles.venueGrid} aria-label="Venue route checks">
        <article className={styles.venueCard}>
          <div className={styles.sourceTop}><h3>{DIA_COMPARISON_EVIDENCE.stockPlus.label}</h3><span>Not verified</span></div>
          <p>{DIA_COMPARISON_EVIDENCE.stockPlus.detail}</p>
          <a href={DIA_COMPARISON_EVIDENCE.stockPlus.url} target="_blank" rel="noreferrer">Read Stock+ quote docs <span aria-hidden="true">↗</span></a>
        </article>
        <article className={styles.venueCard}>
          <div className={styles.sourceTop}><h3>{DIA_COMPARISON_EVIDENCE.kraken.label}</h3><span>Not comparable</span></div>
          <p>{DIA_COMPARISON_EVIDENCE.kraken.detail}</p>
          <a href={DIA_COMPARISON_EVIDENCE.kraken.url} target="_blank" rel="noreferrer">Read Kraken ticker docs <span aria-hidden="true">↗</span></a>
        </article>
      </section>

      <p className={styles.method}>Only quotes for the same verified instrument, quote basis, currency, session, and time window can be compared. A DIA ETF price is not treated as the price of a company share, token, or perpetual.</p>
    </details>
    <footer className={styles.footer}><Link href="/markets">Open supported market data <span aria-hidden="true">↗</span></Link></footer>
  </ComparisonArticle>;
}
