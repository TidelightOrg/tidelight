import type { Metadata } from "next";
import Link from "next/link";
import ReplayWorkbench from "./replay-workbench";
import styles from "./replay.module.css";

export const metadata: Metadata = {
  title: "Corporate Action Replay Lab · Tidelight",
  description: "Compare original and split-adjusted cash-equity history using local input files. Nothing is uploaded or traded.",
};

export default function CorporateActionReplayPage() {
  return <div className={`content-wrap inner-page ${styles.page}`}>
    <Link className={styles.back} href="/markets/corporate-actions" prefetch={false}>← Corporate actions</Link>
    <header className={styles.heading}>
      <h1>Corporate Action Replay Lab</h1>
      <p>See how a stock split changes historical prices and volume. Your file stays in this browser.</p>
    </header>
    <ReplayWorkbench />
  </div>;
}
