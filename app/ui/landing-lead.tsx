"use client";

import { TidalPrint } from "./tidal-print";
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
      <h1 id="landing-title">{translate("Market research")} <em>{translate("you can verify.")}</em></h1>
      <p>{translate("Ask about a company. Trace the answer to filings and news, and see which risks could change it.")}</p>
      <Link className={styles.primary} href={researchHref}>{translate("Ask a market question")} <span aria-hidden="true">→</span></Link>
    </div>
    <div className={styles.print}><TidalPrint /></div>
    <section className={styles.example} aria-labelledby="landing-preview-title">
      <div>
        <h2 id="landing-preview-title">{translate("What could change the outlook for NVIDIA?")}</h2>
        <Link prefetch={false} href="/judge#research-title">{translate("Browse published replays")} <span aria-hidden="true">→</span></Link>
      </div>
      <div>
        <p>{translate("Compare NVIDIA’s announcements with its SEC filings. Browse past research in Judge Mode to see how other questions were investigated. Individual replay links expire.")}</p>
        <div className={styles.links}>
          {publicSources.map(({ label, url, kind }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {language === "zh-CN" ? kind === "Issuer" ? "英伟达新闻中心" : "美国证监会公司文件" : label} <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><path d="M3 13 13 3M4 3h9v9" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </a>
          ))}
        </div>
      </div>
    </section>
    <div className={styles.links}>
      <Link href="/guide">{translate("Getting started")}</Link>
      <Link href="/use-cases">{translate("See example questions")}</Link>
    </div>
  </section>;
}
