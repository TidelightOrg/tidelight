import type { Metadata } from "next";
import ResetLab from "./reset-lab";
import styles from "./reset-lab.module.css";

export const metadata: Metadata = {
  title: "Daily ETF resets · Tidelight",
  description: "Compare the same hypothetical daily moves for an underlying asset and leveraged and inverse ETFs.",
};

export default function DailyResetPage() {
  return <article aria-labelledby="daily-reset-title" className={`content-wrap inner-page ${styles.page}`}><ResetLab /></article>;
}
