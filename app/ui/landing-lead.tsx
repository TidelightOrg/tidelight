"use client";

import Image from "next/image";
import Link from "next/link";
import { earningsQuestion } from "./landing-earnings-question";
import { useLanguage } from "./language-provider";
import { NavigationTrail } from "./navigation-icon";
import styles from "./landing-lead.module.css";

export function LandingLead() {
  const { language, translate } = useLanguage();
  return <section className={styles.lead} aria-labelledby="landing-title">
    <div className={styles.intro}>
      <h1 id="landing-title">{translate("What moved")}<br /><span>{translate("the market?")}</span></h1>
      <p>{translate("Ask about a company announcement. Tidelight brings public reporting and market information together so you can see what changed—and what is still unclear.")}</p>
      <div className={styles.actions}>
        <Link className={styles.primary} href={`/research?question=${encodeURIComponent(earningsQuestion[language])}`}>{translate("Try an example question")} <span aria-hidden="true">→</span></Link>
        <Link href="#method">{translate("The method")}</Link>
      </div>
    </div>
    <Link className={styles.feature} prefetch={false} href={`/research?question=${encodeURIComponent(earningsQuestion[language])}`}>
      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.contours} />
        <Image src="/tide-hand.webp" alt="" width={430} height={645} sizes="(max-width: 700px) 220px, 300px" priority />
      </div>
      <div className={styles.example}>
        <span><small>{translate("Example question")}</small><strong>{translate("What changed after NVIDIA’s earnings?")}</strong></span>
        <NavigationTrail />
      </div>
    </Link>
  </section>;
}
