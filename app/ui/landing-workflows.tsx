"use client";

import Link from "next/link";
import { useLanguage } from "./language-provider";
import { NavigationIcon, NavigationTrail } from "./navigation-icon";
import styles from "./landing-lead.module.css";

const workflows = [
  { title: "Company research", description: "Understand a company update and check its sources.", href: "/research", icon: "research" },
  { title: "Markets", description: "Browse available markets and their prices.", href: "/markets", icon: "markets" },
  { title: "Strategy Lab", description: "Test an idea against historical market data.", href: "/strategies", icon: "strategies" },
] as const;

export function LandingWorkflows() {
  const { translate } = useLanguage();

  return <nav className={styles.workflows} id="workflows" aria-label={translate("Explore Tidelight's main tools")}>
    {workflows.map(({ title, description, href, icon }) => (
      <Link key={href} href={href} prefetch={false}>
        <span className={styles.workflowIconFrame}><NavigationIcon name={icon} className={styles.workflowIcon} /></span>
        <span className={styles.workflowCopy}><strong>{translate(title)}</strong><small>{translate(description)}</small></span>
        <NavigationTrail className={styles.workflowArrow} />
      </Link>
    ))}
  </nav>;
}
