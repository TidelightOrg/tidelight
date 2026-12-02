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
      <p>{translate("Trace a company event from the first report to the evidence, market reaction, and risks that matter.")}</p>
      <div className={styles.actions}>
        <Link className={styles.primary} href="/research">{translate("Open research desk")} <span aria-hidden="true">→</span></Link>
        <Link href="/use-cases">{translate("Explore use cases")}</Link>
      </div>
    </div>
    <div className={styles.feature}>
      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.contours} />
        <Image src="/tide-hand.webp" alt="" width={430} height={645} sizes="(max-width: 700px) 220px, 300px" priority />
      </div>
      <Link className={styles.example} prefetch={false} href={`/flow?question=${encodeURIComponent(earningsQuestion[language])}`}>
        <span><small>{translate("Example question")}</small><strong>{translate("What changed after NVIDIA’s earnings?")}</strong></span>
        <NavigationTrail />
      </Link>
    </div>
  </section>;
}
