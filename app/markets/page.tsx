import SectionIndex from "@/app/ui/section-index";
import Link from "next/link";
import MarketUniverse from "@/app/ui/market-universe";
import BitgetInstrumentCatalog from "@/app/ui/bitget-instrument-catalog";
import TidelightAnimatedMark from "@/app/ui/tidelight-animated-mark";
import styles from "./map.module.css";

export default function MarketsPage() {
  return <div className={`content-wrap inner-page markets-page ${styles.map}`}>
    <header className={styles.masthead}>
      <div>
        <div className={styles.source}><span>BITGET PUBLIC SPOT API</span><b>READ ONLY</b></div>
        <h1>Market map</h1>
      </div>
      <div className={styles.actions}>
        <Link href="/research">Research an event</Link>
        <Link href="/watchlist">Build your company radar</Link>
        <Link href="/markets/compare" prefetch={false}>Compare markets</Link>
        <Link href="/markets/corporate-actions">Corporate actions</Link>
      </div>
    </header>

    <SectionIndex links={[["universe-title","Spot markets","现货市场"],["bitget-catalog-title-market-map","Instrument catalog","产品目录"],["market-sources","Data sources","数据来源"]]} />
    <MarketUniverse />
    <BitgetInstrumentCatalog surface="market-map" />

      <section id="market-sources" tabIndex={-1} className="markets-bottom-grid"><article className="market-note-card"><span className="eyebrow small-eyebrow">WHY THE QUIET HOURS MATTER</span><h2>Price can move.<br /><em>So can the story.</em></h2><p>Policy, earnings, and macro events don’t wait for the opening bell. Tidelight combines verified Bitget market context with evidence-led research so traders can inspect the case before making a decision.</p></article><article className="market-data-card"><div className="data-card-mark"><TidelightAnimatedMark /></div><span className="eyebrow small-eyebrow">DATA PROMISE</span><h3>Show where every number came from.</h3><p>Quotes and candle history use Bitget public market data. Reality flags, underlying tickers, and trading eligibility use Bitget reference data. Issuer labels and logos are presentation metadata; unsupported logos fall back to an underlying ticker mark. No sample prices are substituted when the feed is unavailable.</p><Link href="/settings">See workspace settings <span>↗</span></Link></article></section>
  </div>;
}
