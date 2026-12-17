import type { Metadata } from "next";
import ComparisonArticle from "../comparison-article";
import Link from "next/link";
import PrivateWorkbench from "./private-workbench";
import styles from "./workbench.module.css";

export const metadata: Metadata = {
  title: "Market Workbench · Tidelight",
  description: "Compare token premiums, funding rates and displayed order book depth in your browser.",
};

export default function MarketWorkbenchPage() {
  return <ComparisonArticle headingId="market-workbench-title" className={"content-wrap inner-page " + styles.page}>
    <Link className={styles.back} href="/markets/compare" prefetch={false}>← Market comparisons</Link>
    <header className={styles.heading}>
      <h1 id="market-workbench-title">Market workbench</h1>
      <p>Compare two records you have permission to use. Entries stay in this tab unless you download a worksheet.</p>
    </header>
    <PrivateWorkbench />
  </ComparisonArticle>;
}
