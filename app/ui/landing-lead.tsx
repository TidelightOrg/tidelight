"use client";

import { TidalPrint } from "./tidal-print";
import { filing, release } from "@/app/replay/nvidia-fy27-q3/sources";
import { useExperience } from "./theme-provider";
import Link from "next/link";
import { earningsQuestion } from "./landing-earnings-question";
import { useLanguage } from "./language-provider";
import styles from "./landing-lead.module.css";

export function LandingLead() {
  const { language, translate } = useLanguage();
  const { mode } = useExperience();
  const destination = mode === "pro" ? "/flow" : "/research";
  const researchHref = `${destination}?question=${encodeURIComponent(earningsQuestion[language])}`;

  return <section className={styles.lead} aria-labelledby="landing-title">
    <div className={styles.intro}>
      <h1 id="landing-title">{translate("Market research")} <em>{translate("you can verify.")}</em></h1>
      <p>{translate("Ask about a company. Trace the answer to filings and news, and see which risks could change it.")}</p>
      <Link className={styles.primary} href={researchHref}>{translate("Ask a market question")} <span aria-hidden="true">→</span></Link>
    </div>
    <div className={styles.print}><TidalPrint /></div>
    <section className={styles.example} aria-labelledby="landing-preview-title">
      <h2 id="landing-preview-title">{translate("What could change the outlook for NVIDIA?")}</h2>
      <p>
        <strong>{translate("NVIDIA’s Q3 FY2027 revenue rose 103% year over year to $115.8B.")}</strong>{" "}
        {translate("Three direct customers accounted for about 36% of sales. If they delay orders, growth could slow.")}
      </p>
      <Link prefetch={false} href="/replay/nvidia-fy27-q3">{translate("Read the NVIDIA report")} <span aria-hidden="true">→</span></Link>
      <details>
        <summary>{translate("View sources")}</summary>
        <div className={styles.links}>
          <a href={filing} target="_blank" rel="noreferrer">{translate("SEC quarterly filing")} <span aria-hidden="true">↗</span></a>
          <a href={release} target="_blank" rel="noreferrer">{translate("NVIDIA earnings release")} <span aria-hidden="true">↗</span></a>
        </div>
      </details>
    </section>
    <div className={styles.links}>
      <Link href="/guide">{translate("Getting started")}</Link>
      <Link href="/use-cases">{translate("See example questions")}</Link>
    </div>
  </section>;
}
