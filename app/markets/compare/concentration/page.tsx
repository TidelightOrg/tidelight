import type { Metadata } from "next";
import ConcentrationTool from "./concentration-tool";
import styles from "./concentration.module.css";

export const metadata: Metadata = {
  title: "Portfolio concentration · Tidelight",
  description: "See each holding’s share of a total you enter. Group related positions without importing an account.",
};

export default function ConcentrationPage() {
  return <article aria-labelledby="concentration-title" className={`content-wrap inner-page ${styles.page}`}>
    <ConcentrationTool />
  </article>;
}
