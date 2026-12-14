"use client";

import ResearchBeacon from "./research-beacon";
import { getSourceStarters } from "@/lib/source-starters";
import Link from "next/link";
import { earningsQuestion } from "./landing-earnings-question";
import { useLanguage } from "./language-provider";
import styles from "./landing-lead.module.css";

const publicSources = getSourceStarters("NVDA");

export function LandingLead() {
  const { language, translate } = useLanguage();
  const researchHref = `/research?question=${encodeURIComponent(earningsQuestion[language])}`;

  return <section className={styles.lead} aria-labelledby="landing-title">
    <div className={styles.intro}>
      <div className={styles.edition}>{language === "zh-CN" ? "市场研究" : "Market research"}</div>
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
          <ul>{publicSources.map(({ label, url, kind }) => <li key={url}>
            <a href={url} target="_blank" rel="noreferrer">
              {language === "zh-CN" ? kind === "Issuer" ? "英伟达新闻中心" : "美国证监会公司文件" : label}
              <span aria-hidden="true">↗</span>
            </a>
          </li>)}</ul>
        </div>
        <div className={styles.coast}><ResearchBeacon /></div>
      </div>
    </section>
  </section>;
}
