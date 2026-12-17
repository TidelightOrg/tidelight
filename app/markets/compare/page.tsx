import type { Metadata } from "next";
import Link from "next/link";
import TokenPremium from "./token-premium";
import {
  DIA_COMPARISON_EVIDENCE,
  DIA_COMPARISON_VERIFICATION_DATE,
} from "@/lib/dia-cross-venue-evidence";
import styles from "./market-comparison.module.css";

export const metadata: Metadata = {
  title: "Token Premium & Market Comparisons · Tidelight",
  description: "Compare your token price with its share value, or inspect DIA ETF quote availability.",
};

export default function MarketComparisonPage() {
  return <main className={`content-wrap inner-page ${styles.page}`}>
    <nav aria-label="Comparison tools" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 16 }}>
      <Link className={styles.back} href="/markets">← Markets</Link>
      <Link className={styles.back} href="/markets/compare/daily-reset" prefetch={false}>Daily ETF reset →</Link>
      <Link className={styles.back} href="/markets/compare/options-at-expiry" prefetch={false}>Options at expiry →</Link>
      <Link className={styles.back} href="/markets/compare/workbench" prefetch={false}>Open private workbench →</Link>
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
  </main>;
}
