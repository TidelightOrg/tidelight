"use client";

import Image from "next/image";
import Link from "next/link";
import { earningsQuestion } from "./landing-earnings-question";
import { useLanguage } from "./language-provider";
import styles from "./landing-lead.module.css";

const publicSources = ["Company filings", "Earnings-call transcripts", "Financial news"];

export function LandingLead() {
  const { language, translate } = useLanguage();
  const researchHref = `/research?question=${encodeURIComponent(earningsQuestion[language])}`;

  return <section className={styles.lead} aria-labelledby="landing-title">
    <div className={styles.intro}>
      <h1 id="landing-title">{translate("Understand why")}<br /><span>{translate("the market moved.")}</span></h1>
      <p>{translate("Tidelight brings company news and market data together so you can see what changed, check the sources, and understand what is still uncertain.")}</p>
      <div className={styles.actions}>
        <Link className={styles.primary} href={researchHref}>{translate("Ask a market question")} <span aria-hidden="true">→</span></Link>
        <Link className={styles.secondary} href="/use-cases">{translate("See example questions")}</Link>
      </div>
    </div>

    <section className={styles.preview} aria-labelledby="landing-preview-title">
      <div className={styles.previewHead}>
        <span className={styles.disclosure}>{translate("Illustrative example · no live data")}</span>
        <h2 id="landing-preview-title">{translate("From question to evidence")}</h2>
      </div>
      <div className={styles.previewQuestion}>
        <span>{translate("Example question")}</span>
        <p>{earningsQuestion[language]}</p>
      </div>
      <div className={styles.previewDetails}>
        <div className={styles.sourceList}>
          <h3>{translate("Public sources")}</h3>
          <ul>{publicSources.map((source) => <li key={source}>{translate(source)}</li>)}</ul>
        </div>
        <figure className={styles.marketContext}>
          <figcaption><span>{translate("Market context")}</span><small>{translate("Illustrative")}</small></figcaption>
          <Image src="/landing-market-context.webp" alt="" width={1440} height={480} sizes="(max-width: 700px) calc(100vw - 72px), (max-width: 980px) calc(100vw - 100px), 38vw" priority />
          <p>{translate("No actual prices or dates shown.")}</p>
        </figure>
      </div>
    </section>
  </section>;
}
