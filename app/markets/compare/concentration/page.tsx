import type { Metadata } from "next";
import ComparisonArticle from "../comparison-article";
import ConcentrationTool from "./concentration-tool";
import styles from "./concentration.module.css";

export const metadata: Metadata = {
  title: "Portfolio concentration · Tidelight",
  description: "See each holding’s share of a total you enter. Group related positions without importing an account.",
};

export default function ConcentrationPage() {
  return <ComparisonArticle headingId="concentration-title" className={`content-wrap inner-page ${styles.page}`}>
    <ConcentrationTool />
  </ComparisonArticle>;
}
