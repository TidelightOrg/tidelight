import type { Metadata } from "next";
import Link from "next/link";
import ExpiryScenario from "./expiry-scenario";
import styles from "./expiry.module.css";

export const metadata: Metadata = {
  title: "Options at expiry · Tidelight",
  description: "Calculate hypothetical call or put results per share at your own expiry prices.",
};

export default function OptionsAtExpiryPage() {
  return <article aria-labelledby="options-expiry-title" className={"content-wrap inner-page " + styles.page}>
    <Link className={styles.back} href="/markets/compare" prefetch={false}>← Market comparisons</Link>
    <h1 id="options-expiry-title">Options at expiry</h1>
    <p className={styles.lead}>See how the same option ends at different share prices. Your figures stay in this tab. No market feed or orders.</p>
    <ExpiryScenario />
  </article>;
}
